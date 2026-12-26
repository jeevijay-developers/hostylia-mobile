/**
 * Staff refund reads (role-agnostic; RLS decides who sees what):
 * - `refunds_staff_read` (can_manage_refunds: admin, accountant / warden with
 *   the `refunds` finance permission) and `refunds_verifier_read`;
 * - the embedded student is limited to name + admission number (V2-PLAN S3:
 *   finance views never widen student reads), plus `profile_id` on the detail
 *   only, to tell "the student asked" apart from staff;
 * - `payments_staff_select` (can_view_payments) for the linked payment.
 *
 * Lists are paged in the database (range + exact count). Keys are
 * `staffKey(tenant, property, "refunds", …)`, so a property / workspace
 * switch never shows another scope's refunds, and REFUND_* notifications
 * refresh them (`refunds` is not in the realtime publication).
 */
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { staffKey } from "@/features/staff/keys";
import { supabase } from "@/lib/supabase";

import { fillStudentEmbeds, nameAndAdmissionEmbed } from "../student-labels";

import {
  REFUND_PAGE_SIZE,
  UNKNOWN_ACTOR,
  WAITING_REFUND_STATUSES,
  type RefundActor,
  type RefundListRow,
  type RefundQueueView,
} from "./model";

export interface RefundScope {
  tenantId: string | null;
  propertyId: string | null;
}

interface RefundPage {
  rows: RefundListRow[];
  total: number;
  nextOffset: number | null;
}

const LIST_COLUMNS =
  "id, refund_number, amount_paise, reason, mode, status, initiated_at, initiated_by, approved_at, decision_reason, student_id, students(full_name, admission_number)";

/** Pending queue (web order: newest request first) or the decided / in-flight history. */
export function useRefundQueue(scope: RefundScope, view: RefundQueueView, enabled = true) {
  const { tenantId, propertyId } = scope;
  return useInfiniteQuery({
    queryKey: staffKey(tenantId, propertyId, "refunds", "queue", view),
    enabled: enabled && !!tenantId && !!propertyId,
    initialPageParam: 0,
    staleTime: 30_000,
    getNextPageParam: (last: RefundPage) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<RefundPage> => {
      if (!tenantId || !propertyId) throw new Error("scope is required");
      const from = pageParam;
      let q = supabase
        .from("refunds")
        .select(LIST_COLUMNS, { count: "exact" })
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId);
      q = view === "pending" ? q.in("status", WAITING_REFUND_STATUSES) : q.not("status", "in", `(${WAITING_REFUND_STATUSES.join(",")})`);
      const { data, error, count } = await q
        .order("initiated_at", { ascending: false })
        .order("id")
        .range(from, from + REFUND_PAGE_SIZE - 1);
      if (error) throw new Error(error.message);
      // A finance-only Accountant reads no students rows (S3 / B25): names from the labels RPC.
      const withNames = await fillStudentEmbeds(data ?? [], nameAndAdmissionEmbed);
      const rows = withNames.map(
        (r): RefundListRow => ({
          id: r.id,
          refundNumber: r.refund_number,
          amountPaise: r.amount_paise,
          reason: r.reason,
          mode: r.mode,
          status: r.status,
          initiatedAt: r.initiated_at,
          initiatedBy: r.initiated_by,
          approvedAt: r.approved_at,
          decisionReason: r.decision_reason,
          studentId: r.student_id,
          studentName: r.students?.full_name ?? null,
          admissionNumber: r.students?.admission_number ?? null,
        }),
      );
      const total = count ?? 0;
      const next = from + rows.length;
      return { rows, total, nextOffset: rows.length === REFUND_PAGE_SIZE && next < total ? next : null };
    },
  });
}

/**
 * Refunds in the Pending list (clearance or approval): one head count,
 * refreshed every 2 minutes like web's sidebar badge.
 */
export function useRefundPendingCount(scope: RefundScope, enabled = true) {
  const { tenantId, propertyId } = scope;
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "refunds", "count"),
    enabled: enabled && !!tenantId && !!propertyId,
    staleTime: 30_000,
    refetchInterval: 120_000,
    queryFn: async (): Promise<number> => {
      if (!tenantId || !propertyId) return 0;
      const { count, error } = await supabase
        .from("refunds")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .in("status", WAITING_REFUND_STATUSES);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });
}

// ─── One refund ─────────────────────────────────────────────────────────────

export interface RefundDetailRecord {
  id: string;
  refundNumber: string;
  amountPaise: number;
  currency: string;
  reason: string;
  mode: string;
  status: string;
  paymentId: string;
  initiatedAt: string;
  initiatedBy: string;
  approvedAt: string | null;
  approvedBy: string | null;
  decisionReason: string | null;
  requiresDepositClearance: boolean;
  verifiedAt: string | null;
  verifiedBy: string | null;
  verificationNotes: string | null;
  processingStartedAt: string | null;
  processingStartedBy: string | null;
  completedAt: string | null;
  failureReason: string | null;
  lastError: string | null;
  provider: string | null;
  providerRefundRef: string | null;
  expectedCompletionAt: string | null;
}

export interface RefundDetailPayment {
  id: string;
  paymentNumber: string;
  amountPaise: number;
  mode: string;
  provider: string | null;
  status: string;
  paidAt: string | null;
  offlineReference: string | null;
}

export interface RefundSibling {
  id: string;
  refundNumber: string;
  amountPaise: number;
  status: string;
  initiatedAt: string;
}

export interface RefundDetail {
  refund: RefundDetailRecord;
  student: { id: string; fullName: string; admissionNumber: string | null } | null;
  /** null when the payment is not readable (RLS) or missing. */
  payment: RefundDetailPayment | null;
  /** Other refunds against the same payment (for the refundable balance). */
  paymentRefunds: RefundSibling[];
  /** The student's other refunds, newest first (at most 5). */
  studentRefunds: RefundSibling[];
  /** user id → who it is (initiator, decider, verifier, processor). */
  actors: Readonly<Record<string, RefundActor>>;
}

const DETAIL_COLUMNS =
  "id, refund_number, amount_paise, currency, reason, mode, status, payment_id, initiated_at, initiated_by, approved_at, approved_by, decision_reason, requires_deposit_clearance, verified_at, verified_by, verification_notes, processing_started_at, processing_started_by, completed_at, failure_reason, last_error, provider, provider_refund_ref, expected_completion_at, student_id, students(id, full_name, admission_number, profile_id), payments(id, payment_number, amount_paise, mode, provider, status, paid_at, offline_reference)";

const SIBLING_COLUMNS = "id, refund_number, amount_paise, status, initiated_at";

/** Staff roles that can act on a refund, most senior first. */
const STAFF_ROLE_ORDER: readonly string[] = ["HOSTEL_ADMIN", "ACCOUNTANT", "WARDEN", "SUPER_ADMIN"];

function toSibling(r: { id: string; refund_number: string; amount_paise: number; status: string; initiated_at: string }): RefundSibling {
  return { id: r.id, refundNumber: r.refund_number, amountPaise: r.amount_paise, status: r.status, initiatedAt: r.initiated_at };
}

/**
 * Names / roles for the people on a refund. Every read here is optional:
 * a reader that cannot see the roster / assignments / guardians (RLS) just
 * gets less detail, never an error.
 *
 * `resolveGuardianNames` = false skips the `guardians` read entirely: the
 * accountant portal never asks (S3). Before B25 `guardians_select_scoped`
 * let an ACCOUNTANT read guardians tenant-wide, so RLS would not have hidden
 * them; since B25 it returns none to a finance-only Accountant anyway. A
 * parent actor then stays a generic, unnamed actor.
 */
async function resolveActors(
  tenantId: string,
  propertyId: string,
  userIds: readonly string[],
  studentProfileId: string | null,
  selfId: string | null,
  resolveGuardianNames: boolean,
): Promise<Record<string, RefundActor>> {
  const out: Record<string, RefundActor> = {};
  const lookup = userIds.filter((id) => id !== selfId && id !== studentProfileId);
  for (const id of userIds) {
    if (id === selfId) out[id] = { ...UNKNOWN_ACTOR, kind: "you" };
    else if (studentProfileId && id === studentProfileId) out[id] = { ...UNKNOWN_ACTOR, kind: "student" };
    else out[id] = { ...UNKNOWN_ACTOR };
  }
  if (lookup.length === 0) return out;

  const [staff, roles, guardians] = await Promise.all([
    supabase
      .from("property_staff")
      .select("user_id, full_name, designation")
      .eq("tenant_id", tenantId)
      .eq("property_id", propertyId)
      .in("user_id", lookup),
    supabase
      .from("role_assignments")
      .select("user_id, role")
      .eq("tenant_id", tenantId)
      .in("user_id", lookup),
    resolveGuardianNames
      ? supabase.from("guardians").select("profile_id, full_name").eq("tenant_id", tenantId).in("profile_id", lookup)
      : null,
  ]);

  for (const g of !guardians || guardians.error ? [] : (guardians.data ?? [])) {
    if (g.profile_id && out[g.profile_id]) out[g.profile_id] = { ...UNKNOWN_ACTOR, kind: "guardian", name: g.full_name };
  }
  // Staff rows win over a guardian match (a staff member may also be a parent).
  // One label per person: the most senior staff role they hold (or held) here.
  const bestRole = new Map<string, string>();
  for (const r of roles.error ? [] : (roles.data ?? [])) {
    const rank = STAFF_ROLE_ORDER.indexOf(r.role);
    if (rank === -1) continue;
    const prev = bestRole.get(r.user_id);
    if (prev === undefined || rank < STAFF_ROLE_ORDER.indexOf(prev)) bestRole.set(r.user_id, r.role);
  }
  for (const [id, role] of bestRole) {
    const current = out[id];
    if (current) out[id] = { ...UNKNOWN_ACTOR, kind: "staff", role };
  }
  for (const s of staff.error ? [] : (staff.data ?? [])) {
    if (!s.user_id) continue;
    const current = out[s.user_id];
    if (!current) continue;
    out[s.user_id] = { ...current, kind: "staff", name: s.full_name, designation: s.designation ?? null };
  }
  return out;
}

/** One refund with its student, payment, sibling refunds and the people on it. */
export function useRefundDetail(
  scope: RefundScope,
  refundId: string | null,
  selfId: string | null,
  { resolveGuardianNames }: { resolveGuardianNames: boolean },
) {
  const { tenantId, propertyId } = scope;
  return useQuery({
    // The guardian flag is part of the key: admin and accountant never share an entry.
    queryKey: staffKey(tenantId, propertyId, "refunds", "detail", refundId, resolveGuardianNames ? "guardians" : "no-guardians"),
    enabled: !!tenantId && !!propertyId && !!refundId,
    staleTime: 15_000,
    queryFn: async (): Promise<RefundDetail | null> => {
      if (!tenantId || !propertyId || !refundId) return null;
      const { data: row, error } = await supabase
        .from("refunds")
        .select(DETAIL_COLUMNS)
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .eq("id", refundId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return null;
      // A finance-only Accountant reads no students rows (S3 / B25): name and admission number come
      // from the finance label, which has no login id, so a student actor then shows unnamed.
      const [r] = await fillStudentEmbeds([row], (l) => ({
        id: l.studentId,
        full_name: l.fullName,
        admission_number: l.admissionNumber,
        profile_id: null,
      }));
      if (!r) return null;

      const [paymentRefunds, studentRefunds] = await Promise.all([
        supabase
          .from("refunds")
          .select(SIBLING_COLUMNS)
          .eq("tenant_id", tenantId)
          .eq("payment_id", r.payment_id)
          .neq("id", r.id)
          .order("initiated_at", { ascending: false })
          .limit(50),
        supabase
          .from("refunds")
          .select(SIBLING_COLUMNS)
          .eq("tenant_id", tenantId)
          .eq("student_id", r.student_id)
          .neq("id", r.id)
          .order("initiated_at", { ascending: false })
          .limit(5),
      ]);
      if (paymentRefunds.error) throw new Error(paymentRefunds.error.message);
      if (studentRefunds.error) throw new Error(studentRefunds.error.message);

      const people = [r.initiated_by, r.approved_by, r.verified_by, r.processing_started_by].filter(
        (id): id is string => typeof id === "string" && id.length > 0,
      );
      const actors = await resolveActors(
        tenantId,
        propertyId,
        [...new Set(people)],
        r.students?.profile_id ?? null,
        selfId,
        resolveGuardianNames,
      );
      if (r.students?.full_name) {
        for (const id of Object.keys(actors)) {
          const a = actors[id];
          if (a && a.kind === "student") actors[id] = { ...a, name: r.students.full_name };
        }
      }

      const p = r.payments;
      return {
        refund: {
          id: r.id,
          refundNumber: r.refund_number,
          amountPaise: r.amount_paise,
          currency: r.currency,
          reason: r.reason,
          mode: r.mode,
          status: r.status,
          paymentId: r.payment_id,
          initiatedAt: r.initiated_at,
          initiatedBy: r.initiated_by,
          approvedAt: r.approved_at,
          approvedBy: r.approved_by,
          decisionReason: r.decision_reason,
          requiresDepositClearance: r.requires_deposit_clearance,
          verifiedAt: r.verified_at,
          verifiedBy: r.verified_by,
          verificationNotes: r.verification_notes,
          processingStartedAt: r.processing_started_at,
          processingStartedBy: r.processing_started_by,
          completedAt: r.completed_at,
          failureReason: r.failure_reason,
          lastError: r.last_error,
          provider: r.provider,
          providerRefundRef: r.provider_refund_ref,
          expectedCompletionAt: r.expected_completion_at,
        },
        student: r.students
          ? { id: r.students.id, fullName: r.students.full_name, admissionNumber: r.students.admission_number }
          : null,
        payment: p
          ? {
              id: p.id,
              paymentNumber: p.payment_number,
              amountPaise: p.amount_paise,
              mode: p.mode,
              provider: p.provider,
              status: p.status,
              paidAt: p.paid_at,
              offlineReference: p.offline_reference,
            }
          : null,
        paymentRefunds: (paymentRefunds.data ?? []).map(toSibling),
        studentRefunds: (studentRefunds.data ?? []).map(toSibling),
        actors,
      };
    },
  });
}
