/**
 * Staff Gate reads (web WardenGatePage + src/lib/ops.ts gate hooks), for the
 * property in scope. Web loads capped lists (100 passes / 100 visitors / 50
 * events) and filters them in the browser; mobile filters, searches and pages
 * in the database (FlashList + `range`), so nothing is cut off:
 *
 * | Read              | Web                                     | Mobile                                              |
 * |-------------------|-----------------------------------------|-----------------------------------------------------|
 * | Approvals         | `gate_passes` status in filter, newest  | same filter, paged 20, search name / adm. no / room / pass no |
 * | Pending count     | pending list length                     | Brief head count (shared key)                       |
 * | Currently out     | ACTIVE passes                           | `fn_students_on_out_pass(today)` (gate legs), overdue first |
 * | Visitors          | newest 100, views client-side           | views server-side (property day), paged 20          |
 * | Visitor KPIs      | counted client-side (UTC day)           | head counts (property day)                          |
 * | Live feed         | newest 50 events                        | paged 30, entry / exit / late / today / search server-side |
 *
 * Late (feed "alerts" filter) = the Brief "Late returns" definition: student IN
 * events flagged `is_late` (set only by the BEFORE INSERT trigger trg_ge_curfew,
 * fn_check_gatepass_curfew: IN after the pass's expected_in_at, or after the
 * property curfew on the property clock). "Today" = the property day's UTC
 * bounds (StaffToday), never a UTC date slice.
 * | Entries / exits   | counted client-side (UTC day)           | head counts (property day)                          |
 *
 * Event types follow their own permission (web isGateEventAuthorized): without
 * visitors_view the feed reads student events only, and vice versa.
 * Keys: `staffKey(tenantId, propertyId, domain, …)`; the shell's realtime
 * channel refreshes `gate-passes`, `gate-events`, `out-pass` and (on a gate
 * event) `visitors`. `visitors` itself is not in the realtime publication.
 */
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

import { staffKey } from "../keys";
import type { StaffToday } from "../shared/today";
import { sanitizeSearch } from "../students/model";
import {
  APPROVAL_FILTER_STATUSES,
  INVALID_VISITOR_STATUSES,
  type ApprovalFilter,
  type FeedFilter,
  type GateAccess,
  type VisitorView,
} from "./model";

export interface GateScope {
  tenantId: string | null;
  propertyId: string | null;
}

export const PASS_PAGE_SIZE = 20;
export const VISITOR_PAGE_SIZE = 20;
export const FEED_PAGE_SIZE = 30;
export const HOST_PAGE_SIZE = 15;
/** Ids resolved for a name / room search (kept small so the `in.(…)` filter stays short). */
const SEARCH_ID_LIMIT = 100;
const IN_CHUNK = 100;

/** A read failed; screens show a translated message (`key`), never the raw error. */
export class GateReadError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "GateReadError";
    this.key = key;
  }
}

export interface Page<T> {
  rows: T[];
  total: number;
  nextOffset: number | null;
}

type AllocationEmbed = {
  status: string;
  rooms: { room_number: string } | null;
};

/** The ACTIVE allocation's room (else the first), as web `roomOf`. */
function roomOf(allocations: readonly AllocationEmbed[] | null | undefined): string | null {
  if (!allocations || allocations.length === 0) return null;
  const alloc = allocations.find((a) => a.status === "ACTIVE") ?? allocations[0];
  return alloc?.rooms?.room_number ?? null;
}

function nextOffset(from: number, got: number, size: number, total: number): number | null {
  const next = from + got;
  return got === size && next < total ? next : null;
}

/**
 * The loaded pages as one list, each id once. Pages are offset-paged on a live
 * table: a row inserted (realtime gate scan, new pass / visitor) between two
 * page reads shifts the next page by one, so its first row repeats the last row
 * already shown. FlashList needs unique keys, and a repeat would read as two
 * scans.
 */
export function flattenPages<T extends { id: string }>(pages: readonly Page<T>[] | undefined): T[] {
  if (!pages) return [];
  const seen = new Set<string>();
  const rows: T[] = [];
  for (const page of pages) {
    for (const row of page.rows) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      rows.push(row);
    }
  }
  return rows;
}

// ─── Search helpers ─────────────────────────────────────────────────────────

/** Students of the property whose name / admission number matches, or whose ACTIVE room starts with `term`. */
async function matchingStudentIds(propertyId: string, term: string): Promise<string[]> {
  const [byName, byRoom] = await Promise.all([
    supabase
      .from("students")
      .select("id")
      .eq("property_id", propertyId)
      .or(`full_name.ilike.%${term}%,admission_number.ilike.%${term}%`)
      .limit(SEARCH_ID_LIMIT),
    supabase
      .from("allocations")
      .select("student_id, rooms!inner(room_number)")
      .eq("property_id", propertyId)
      .eq("status", "ACTIVE")
      .is("deleted_at", null)
      .ilike("rooms.room_number", `${term}%`)
      .limit(SEARCH_ID_LIMIT),
  ]);
  if (byName.error) throw new GateReadError("staffGate.errors.search", byName.error.message);
  if (byRoom.error) throw new GateReadError("staffGate.errors.search", byRoom.error.message);
  const ids = new Set<string>();
  for (const s of byName.data ?? []) ids.add(s.id);
  for (const a of byRoom.data ?? []) ids.add(a.student_id);
  return [...ids].slice(0, SEARCH_ID_LIMIT);
}

/** Visitors of the property whose name or phone matches. */
async function matchingVisitorIds(propertyId: string, term: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("visitors")
    .select("id")
    .eq("property_id", propertyId)
    .or(`name.ilike.%${term}%,phone.ilike.%${term}%`)
    .limit(SEARCH_ID_LIMIT);
  if (error) throw new GateReadError("staffGate.errors.search", error.message);
  return (data ?? []).map((v) => v.id);
}

function inList(ids: readonly string[]): string {
  return `(${ids.join(",")})`;
}

// ─── Approvals ──────────────────────────────────────────────────────────────

export interface GatePassRow {
  id: string;
  passNumber: string;
  status: string;
  reason: string;
  destination: string | null;
  outAt: string;
  expectedInAt: string;
  createdAt: string;
  studentId: string;
  studentName: string | null;
  admissionNumber: string | null;
  room: string | null;
}

const PASS_LIST_COLUMNS =
  "id, pass_number, status, reason, destination, out_at, expected_in_at, created_at, student_id, students(full_name, admission_number, allocations(status, rooms(room_number)))";

/** One Approvals filter, searched and paged in the database (web: newest first, 100 max). */
export function useGatePassList(scope: GateScope, filter: ApprovalFilter, q: string, enabled: boolean) {
  const term = sanitizeSearch(q);
  return useInfiniteQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "gate-passes", "list", filter, term),
    enabled: enabled && !!scope.propertyId,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    initialPageParam: 0,
    getNextPageParam: (last: Page<GatePassRow>) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<Page<GatePassRow>> => {
      const propertyId = scope.propertyId;
      if (!propertyId) throw new GateReadError("staffGate.errors.loadPasses");
      let query = supabase
        .from("gate_passes")
        .select(PASS_LIST_COLUMNS, { count: "exact" })
        .eq("property_id", propertyId)
        .is("deleted_at", null)
        .in("status", [...APPROVAL_FILTER_STATUSES[filter]])
        .order("created_at", { ascending: false })
        .order("id")
        .range(pageParam, pageParam + PASS_PAGE_SIZE - 1);
      if (term) {
        const ids = await matchingStudentIds(propertyId, term);
        query = query.or(
          [`pass_number.ilike.%${term}%`, ...(ids.length > 0 ? [`student_id.in.${inList(ids)}`] : [])].join(","),
        );
      }
      const { data, error, count } = await query;
      if (error) throw new GateReadError("staffGate.errors.loadPasses", error.message);
      const rows = (data ?? []).map(
        (p): GatePassRow => ({
          id: p.id,
          passNumber: p.pass_number,
          status: p.status,
          reason: p.reason,
          destination: p.destination,
          outAt: p.out_at,
          expectedInAt: p.expected_in_at,
          createdAt: p.created_at,
          studentId: p.student_id,
          studentName: p.students?.full_name ?? null,
          admissionNumber: p.students?.admission_number ?? null,
          room: roomOf(p.students?.allocations),
        }),
      );
      const total = count ?? 0;
      return { rows, total, nextOffset: nextOffset(pageParam, rows.length, PASS_PAGE_SIZE, total) };
    },
  });
}

// ─── One pass ───────────────────────────────────────────────────────────────

export interface GatePassDetail {
  id: string;
  tenant_id: string;
  property_id: string;
  student_id: string;
  pass_number: string;
  status: string;
  reason: string;
  destination: string | null;
  out_at: string;
  expected_in_at: string;
  created_at: string;
  updated_at: string;
  qr_expires_at: string | null;
  requires_parent_approval: boolean;
  parent_approved_at: string | null;
  warden_approved_at: string | null;
  actual_out_at: string | null;
  actual_in_at: string | null;
  decision_reason: string | null;
  student: {
    fullName: string | null;
    admissionNumber: string | null;
    phone: string | null;
    room: string | null;
    bed: string | null;
  };
}

/** A pass of the property in scope (null when missing, deleted, elsewhere or not visible). */
export function useGatePass(scope: GateScope, passId: string | null) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "gate-passes", "one", passId),
    enabled: !!scope.propertyId && !!passId,
    staleTime: 15_000,
    queryFn: async (): Promise<GatePassDetail | null> => {
      if (!scope.propertyId || !passId) return null;
      const { data, error } = await supabase
        .from("gate_passes")
        .select(
          "id, tenant_id, property_id, student_id, pass_number, status, reason, destination, out_at, expected_in_at, created_at, updated_at, qr_expires_at, requires_parent_approval, parent_approved_at, warden_approved_at, actual_out_at, actual_in_at, decision_reason, students(full_name, admission_number, phone, allocations(status, rooms(room_number), beds(code)))",
        )
        .eq("id", passId)
        .eq("property_id", scope.propertyId)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) throw new GateReadError("staffGate.errors.loadPass", error.message);
      if (!data) return null;
      const allocs = data.students?.allocations ?? [];
      const active = allocs.find((a) => a.status === "ACTIVE") ?? allocs[0];
      const { students, ...pass } = data;
      return {
        ...pass,
        student: {
          fullName: students?.full_name ?? null,
          admissionNumber: students?.admission_number ?? null,
          phone: students?.phone ?? null,
          room: active?.rooms?.room_number ?? null,
          bed: active?.beds?.code ?? null,
        },
      };
    },
  });
}

export interface GatePassApprovalRow {
  id: string;
  approverType: string;
  approverUserId: string;
  decision: string;
  reason: string | null;
  createdAt: string;
}

/** The pass's decisions, oldest first (web ApprovalDetailsDialog history). */
export function useGatePassApprovals(scope: GateScope, passId: string | null) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "gate-passes", "approvals", passId),
    enabled: !!scope.propertyId && !!passId,
    staleTime: 15_000,
    queryFn: async (): Promise<GatePassApprovalRow[]> => {
      if (!passId) return [];
      const { data, error } = await supabase
        .from("gate_pass_approvals")
        .select("id, approver_type, approver_user_id, decision, reason, created_at")
        .eq("gate_pass_id", passId)
        .order("created_at", { ascending: true })
        .limit(50);
      if (error) throw new GateReadError("staffGate.errors.loadHistory", error.message);
      return (data ?? []).map((h) => ({
        id: h.id,
        approverType: h.approver_type,
        approverUserId: h.approver_user_id,
        decision: h.decision,
        reason: h.reason,
        createdAt: h.created_at,
      }));
    },
  });
}

export interface PassScanRow {
  id: string;
  direction: string;
  isLate: boolean;
  eventAt: string;
  method: string;
}

/** The gate scans of one pass (OUT / IN), oldest first. Needs gate_events. */
export function usePassScans(scope: GateScope, passId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "gate-events", "pass", passId),
    enabled: enabled && !!scope.propertyId && !!passId,
    staleTime: 15_000,
    queryFn: async (): Promise<PassScanRow[]> => {
      if (!passId || !scope.propertyId) return [];
      const { data, error } = await supabase
        .from("gate_events")
        .select("id, direction, is_late, event_at, method")
        .eq("gate_pass_id", passId)
        .eq("property_id", scope.propertyId)
        .order("event_at", { ascending: true })
        .limit(20);
      if (error) throw new GateReadError("staffGate.errors.loadScans", error.message);
      return (data ?? []).map((e) => ({
        id: e.id,
        direction: e.direction,
        isLate: e.is_late,
        eventAt: e.event_at,
        method: e.method,
      }));
    },
  });
}

// ─── Currently out ──────────────────────────────────────────────────────────

export interface OutRow {
  passId: string;
  studentId: string;
  passNumber: string;
  outAt: string;
  expectedInAt: string;
  isOverdue: boolean;
  name: string | null;
  admissionNumber: string | null;
  room: string | null;
  bed: string | null;
}

/**
 * Students out on a gate pass right now: `fn_students_on_out_pass(today)`
 * (an OUT scan without an IN scan, ACTIVE students; the same read as the
 * attendance Out-Pass lock), named in one more read. Overdue first (oldest
 * due), then by due time. Refetched every minute so "overdue" stays current.
 */
export function useCurrentlyOut(scope: GateScope, day: StaffToday, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "out-pass", "gate-out", day.today),
    enabled: enabled && !!scope.propertyId && day.isReady,
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async (): Promise<OutRow[]> => {
      const propertyId = scope.propertyId;
      if (!propertyId) return [];
      const { data, error } = await supabase.rpc("fn_students_on_out_pass", {
        p_property_id: propertyId,
        p_date: day.today,
      });
      if (error) throw new GateReadError("staffGate.errors.loadOut", error.message);
      const legs = data ?? [];
      const ids = [...new Set(legs.map((l) => l.student_id))];
      const names = new Map<string, { name: string; admission: string | null; room: string | null; bed: string | null }>();
      for (let i = 0; i < ids.length; i += IN_CHUNK) {
        const res = await supabase
          .from("students")
          .select("id, full_name, admission_number, allocations(status, rooms(room_number), beds(code))")
          .in("id", ids.slice(i, i + IN_CHUNK));
        if (res.error) throw new GateReadError("staffGate.errors.loadOut", res.error.message);
        for (const s of res.data ?? []) {
          const active = s.allocations.find((a) => a.status === "ACTIVE") ?? s.allocations[0];
          names.set(s.id, {
            name: s.full_name,
            admission: s.admission_number,
            room: active?.rooms?.room_number ?? null,
            bed: active?.beds?.code ?? null,
          });
        }
      }
      const rows = legs.map((l): OutRow => {
        const s = names.get(l.student_id);
        return {
          passId: l.gate_pass_id,
          studentId: l.student_id,
          passNumber: l.pass_number,
          outAt: l.out_at,
          expectedInAt: l.expected_in_at,
          isOverdue: l.is_overdue,
          name: s?.name ?? null,
          admissionNumber: s?.admission ?? null,
          room: s?.room ?? null,
          bed: s?.bed ?? null,
        };
      });
      return rows.sort((a, b) => {
        if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
        return new Date(a.expectedInAt).getTime() - new Date(b.expectedInAt).getTime();
      });
    },
  });
}

// ─── Visitors ───────────────────────────────────────────────────────────────

export interface VisitorRow {
  id: string;
  name: string;
  phone: string;
  purpose: string;
  status: string;
  expectedAt: string | null;
  checkedInAt: string | null;
  checkedOutAt: string | null;
  createdAt: string;
  hostStudentId: string;
  hostName: string | null;
  hostRoom: string | null;
}

interface VisitorFilterSpec {
  status?: string;
  excludeStatuses?: readonly string[];
  or?: string;
}

function between(column: string, day: StaffToday): string {
  return `and(${column}.gte.${day.dayStartIso},${column}.lt.${day.dayEndIso})`;
}

/**
 * Web visitor views on the property day: Expected today = expected_at today;
 * Inside = CHECKED_IN; Checked out = CHECKED_OUT; All, opened from the
 * "Visitors today" KPI = not rejected / cancelled, and expected, checked in
 * or registered today (a walk-in has no expected_at).
 */
function visitorFilterSpec(view: VisitorView, todayOnly: boolean, day: StaffToday): VisitorFilterSpec {
  switch (view) {
    case "expected":
      return { or: between("expected_at", day) };
    case "inside":
      return { status: "CHECKED_IN" };
    case "checked_out":
      return { status: "CHECKED_OUT" };
    case "all":
      return todayOnly
        ? {
            excludeStatuses: INVALID_VISITOR_STATUSES,
            or: [between("expected_at", day), between("checked_in_at", day), between("created_at", day)].join(","),
          }
        : {};
  }
}

const VISITOR_COLUMNS =
  "id, name, phone, purpose, status, expected_at, checked_in_at, checked_out_at, created_at, host_student_id, students(full_name, allocations(status, rooms(room_number)))";

export function useVisitorList(
  scope: GateScope,
  view: VisitorView,
  todayOnly: boolean,
  q: string,
  day: StaffToday,
  enabled: boolean,
) {
  const term = sanitizeSearch(q);
  const effectiveTodayOnly = view === "all" && todayOnly;
  return useInfiniteQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "visitors", "list", view, effectiveTodayOnly, term, day.today),
    enabled: enabled && !!scope.propertyId && day.isReady,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    initialPageParam: 0,
    getNextPageParam: (last: Page<VisitorRow>) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<Page<VisitorRow>> => {
      const propertyId = scope.propertyId;
      if (!propertyId) throw new GateReadError("staffGate.errors.loadVisitors");
      const spec = visitorFilterSpec(view, effectiveTodayOnly, day);
      let query = supabase
        .from("visitors")
        .select(VISITOR_COLUMNS, { count: "exact" })
        .eq("property_id", propertyId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .order("id")
        .range(pageParam, pageParam + VISITOR_PAGE_SIZE - 1);
      if (spec.status) query = query.eq("status", spec.status);
      if (spec.excludeStatuses) query = query.not("status", "in", inList(spec.excludeStatuses));
      if (spec.or) query = query.or(spec.or);
      if (term) {
        const hosts = await matchingStudentIds(propertyId, term);
        query = query.or(
          [
            `name.ilike.%${term}%`,
            `phone.ilike.%${term}%`,
            ...(hosts.length > 0 ? [`host_student_id.in.${inList(hosts)}`] : []),
          ].join(","),
        );
      }
      const { data, error, count } = await query;
      if (error) throw new GateReadError("staffGate.errors.loadVisitors", error.message);
      const rows = (data ?? []).map(
        (v): VisitorRow => ({
          id: v.id,
          name: v.name,
          phone: v.phone,
          purpose: v.purpose,
          status: v.status,
          expectedAt: v.expected_at,
          checkedInAt: v.checked_in_at,
          checkedOutAt: v.checked_out_at,
          createdAt: v.created_at,
          hostStudentId: v.host_student_id,
          hostName: v.students?.full_name ?? null,
          hostRoom: roomOf(v.students?.allocations),
        }),
      );
      const total = count ?? 0;
      return { rows, total, nextOffset: nextOffset(pageParam, rows.length, VISITOR_PAGE_SIZE, total) };
    },
  });
}

export interface VisitorCounts {
  all: number;
  expected: number;
  inside: number;
  checked_out: number;
  /** "Visitors today" KPI (web validVisitorsToday). */
  today: number;
}

/** Head counts behind the visitor chips and KPIs (property day). */
export function useVisitorCounts(scope: GateScope, day: StaffToday, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "visitors", "counts", day.today),
    enabled: enabled && !!scope.propertyId && day.isReady,
    staleTime: 30_000,
    queryFn: async (): Promise<VisitorCounts> => {
      const propertyId = scope.propertyId;
      if (!propertyId) throw new GateReadError("staffGate.errors.loadVisitors");
      const head = (spec: VisitorFilterSpec) => {
        let query = supabase
          .from("visitors")
          .select("id", { count: "exact", head: true })
          .eq("property_id", propertyId)
          .is("deleted_at", null);
        if (spec.status) query = query.eq("status", spec.status);
        if (spec.excludeStatuses) query = query.not("status", "in", inList(spec.excludeStatuses));
        if (spec.or) query = query.or(spec.or);
        return query;
      };
      const [all, expected, inside, out, today] = await Promise.all([
        head({}),
        head(visitorFilterSpec("expected", false, day)),
        head(visitorFilterSpec("inside", false, day)),
        head(visitorFilterSpec("checked_out", false, day)),
        head(visitorFilterSpec("all", true, day)),
      ]);
      for (const r of [all, expected, inside, out, today]) {
        if (r.error) throw new GateReadError("staffGate.errors.loadVisitors", r.error.message);
      }
      return {
        all: all.count ?? 0,
        expected: expected.count ?? 0,
        inside: inside.count ?? 0,
        checked_out: out.count ?? 0,
        today: today.count ?? 0,
      };
    },
  });
}

// ─── Live feed ──────────────────────────────────────────────────────────────

export interface FeedRow {
  id: string;
  direction: "IN" | "OUT";
  isLate: boolean;
  eventAt: string;
  method: string;
  gatePassId: string | null;
  passNumber: string | null;
  /** Student event: the student; visitor event: the visitor. */
  name: string | null;
  isVisitor: boolean;
  room: string | null;
  hostName: string | null;
}

interface FeedFilterSpec {
  direction?: "IN" | "OUT";
  lateOnly?: boolean;
  kind?: "student" | "visitor";
}

/** Which event types the caller may read (web isGateEventAuthorized), or null when none. */
function feedKind(access: Pick<GateAccess, "feedPassEvents" | "feedVisitorEvents">): FeedFilterSpec["kind"] | "both" | null {
  if (access.feedPassEvents && access.feedVisitorEvents) return "both";
  if (access.feedPassEvents) return "student";
  if (access.feedVisitorEvents) return "visitor";
  return null;
}

const FEED_COLUMNS =
  "id, direction, is_late, event_at, method, gate_pass_id, student_id, visitor_id, students(full_name, allocations(status, rooms(room_number))), visitors(name, students(full_name, allocations(status, rooms(room_number)))), gate_passes(pass_number)";

export function useGateFeed(
  scope: GateScope,
  access: Pick<GateAccess, "feedPassEvents" | "feedVisitorEvents">,
  filter: FeedFilter,
  todayOnly: boolean,
  q: string,
  day: StaffToday,
  enabled = true,
) {
  const term = sanitizeSearch(q);
  const kind = feedKind(access);
  return useInfiniteQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "gate-events", "feed", kind, filter, todayOnly, term, day.today),
    enabled: enabled && kind !== null && !!scope.propertyId && day.isReady,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    initialPageParam: 0,
    getNextPageParam: (last: Page<FeedRow>) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<Page<FeedRow>> => {
      const propertyId = scope.propertyId;
      if (!propertyId || kind === null) throw new GateReadError("staffGate.errors.loadFeed");
      let query = supabase
        .from("gate_events")
        .select(FEED_COLUMNS, { count: "exact" })
        .eq("property_id", propertyId)
        .order("event_at", { ascending: false })
        .order("id")
        .range(pageParam, pageParam + FEED_PAGE_SIZE - 1);
      if (kind === "student") query = query.not("student_id", "is", null);
      if (kind === "visitor") query = query.not("visitor_id", "is", null);
      if (filter === "entry") query = query.eq("direction", "IN");
      if (filter === "exit") query = query.eq("direction", "OUT");
      // Late returns (Brief / dashboard KPI definition): student IN events flagged late.
      if (filter === "alerts") query = query.eq("is_late", true).eq("direction", "IN").not("student_id", "is", null);
      if (todayOnly) query = query.gte("event_at", day.dayStartIso).lt("event_at", day.dayEndIso);
      if (term) {
        const [studentIds, visitorIds] = await Promise.all([
          kind === "visitor" ? Promise.resolve([]) : matchingStudentIds(propertyId, term),
          kind === "student" ? Promise.resolve([]) : matchingVisitorIds(propertyId, term),
        ]);
        if (studentIds.length === 0 && visitorIds.length === 0) return { rows: [], total: 0, nextOffset: null };
        query = query.or(
          [
            ...(studentIds.length > 0 ? [`student_id.in.${inList(studentIds)}`] : []),
            ...(visitorIds.length > 0 ? [`visitor_id.in.${inList(visitorIds)}`] : []),
          ].join(","),
        );
      }
      const { data, error, count } = await query;
      if (error) throw new GateReadError("staffGate.errors.loadFeed", error.message);
      const rows = (data ?? []).map((e): FeedRow => {
        const isVisitor = e.visitor_id !== null;
        return {
          id: e.id,
          direction: e.direction === "IN" ? "IN" : "OUT",
          isLate: e.is_late,
          eventAt: e.event_at,
          method: e.method,
          gatePassId: e.gate_pass_id,
          passNumber: e.gate_passes?.pass_number ?? null,
          name: isVisitor ? (e.visitors?.name ?? null) : (e.students?.full_name ?? null),
          isVisitor,
          room: isVisitor ? roomOf(e.visitors?.students?.allocations) : roomOf(e.students?.allocations),
          hostName: isVisitor ? (e.visitors?.students?.full_name ?? null) : null,
        };
      });
      const total = count ?? 0;
      return { rows, total, nextOffset: nextOffset(pageParam, rows.length, FEED_PAGE_SIZE, total) };
    },
  });
}

/** Today's entries / exits (KPIs), only of the event types the caller may read. */
export function useGateTodayCounts(
  scope: GateScope,
  access: Pick<GateAccess, "feedPassEvents" | "feedVisitorEvents">,
  day: StaffToday,
) {
  const kind = feedKind(access);
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "gate-events", "today-counts", kind, day.today),
    enabled: kind !== null && !!scope.propertyId && day.isReady,
    staleTime: 30_000,
    queryFn: async (): Promise<{ entries: number; exits: number }> => {
      const propertyId = scope.propertyId;
      if (!propertyId) throw new GateReadError("staffGate.errors.loadFeed");
      const head = (direction: "IN" | "OUT") => {
        let query = supabase
          .from("gate_events")
          .select("id", { count: "exact", head: true })
          .eq("property_id", propertyId)
          .eq("direction", direction)
          .gte("event_at", day.dayStartIso)
          .lt("event_at", day.dayEndIso);
        if (kind === "student") query = query.not("student_id", "is", null);
        if (kind === "visitor") query = query.not("visitor_id", "is", null);
        return query;
      };
      const [entries, exits] = await Promise.all([head("IN"), head("OUT")]);
      if (entries.error) throw new GateReadError("staffGate.errors.loadFeed", entries.error.message);
      if (exits.error) throw new GateReadError("staffGate.errors.loadFeed", exits.error.message);
      return { entries: entries.count ?? 0, exits: exits.count ?? 0 };
    },
  });
}

// ─── Visitor host picker ────────────────────────────────────────────────────

export interface HostRow {
  id: string;
  fullName: string;
  admissionNumber: string | null;
  room: string | null;
}

/** ACTIVE students of the property, by name / admission number, paged (web RegisterVisitorDialog). */
export function useVisitorHosts(scope: GateScope, q: string, enabled: boolean) {
  const term = sanitizeSearch(q);
  return useInfiniteQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "students", "visitor-hosts", term),
    enabled: enabled && !!scope.propertyId,
    placeholderData: keepPreviousData,
    staleTime: 60_000,
    initialPageParam: 0,
    getNextPageParam: (last: Page<HostRow>) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<Page<HostRow>> => {
      const propertyId = scope.propertyId;
      if (!propertyId) throw new GateReadError("staffGate.errors.loadHosts");
      let query = supabase
        .from("students")
        .select("id, full_name, admission_number, allocations(status, rooms(room_number))", { count: "exact" })
        .eq("property_id", propertyId)
        .eq("status", "ACTIVE")
        .is("deleted_at", null)
        .order("full_name")
        .order("id")
        .range(pageParam, pageParam + HOST_PAGE_SIZE - 1);
      if (term) query = query.or(`full_name.ilike.%${term}%,admission_number.ilike.%${term}%`);
      const { data, error, count } = await query;
      if (error) throw new GateReadError("staffGate.errors.loadHosts", error.message);
      const rows = (data ?? []).map(
        (s): HostRow => ({
          id: s.id,
          fullName: s.full_name,
          admissionNumber: s.admission_number,
          room: roomOf(s.allocations),
        }),
      );
      const total = count ?? 0;
      return { rows, total, nextOffset: nextOffset(pageParam, rows.length, HOST_PAGE_SIZE, total) };
    },
  });
}
