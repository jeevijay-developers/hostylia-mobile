/**
 * Admin Dashboard reads that no other module already runs. Everything else on
 * the dashboard reuses the existing module queries (same keys, one cache):
 *
 * | Tile / card                 | Read                                                         | Owner                 |
 * |-----------------------------|--------------------------------------------------------------|-----------------------|
 * | Occupancy + tower + blocks  | `v_occupancy_summary` (security_invoker) + block names       | Reports (`reports`)   |
 * | Residents                   | ACTIVE students head count                                   | Brief (`students`)    |
 * | Residents: new this month   | ACTIVE students created since the property month start      | here (`students`)     |
 * | Collections (MTD) + chart   | CAPTURED non-simulated payments by `paid_at`, paged          | here (`finance`)      |
 * | Attendance today            | 4 head counts (today / yesterday × attended / absent)        | here (`attendance`)   |
 * | Overdue dues                | `fn_aging_buckets` (SECURITY INVOKER)                        | Reports (`reports`)   |
 * | Approvals                   | KYC / refunds / leave pending                                | Approvals / KYC / Leave |
 * | Open complaints             | OPEN…REOPENED count                                          | Brief (`complaints`)  |
 * | Move-out notices            | allocations NOTICE_GIVEN + MOVE_OUT_INSPECTION head count    | Students (`move-out`) |
 * | Today's operations          | pending passes, out / overdue, visitors, late returns        | Brief                 |
 * | Plan expiry                 | latest `subscriptions` row (RLS: HOSTEL_ADMIN of the tenant) | here (`subscription`) |
 * | Recent activity             | 8 capped sources (5 rows each), merged                       | here (`dashboard`)    |
 *
 * Every read is a plain RLS-scoped client query, exactly as the web dashboard
 * (src/lib/admin-dashboard.ts, admin-activity.ts) does with the user's JWT.
 * Keys are `staffKey(tenantId, propertyId, domain, …)`, so a property switch
 * re-keys them and the shell realtime channel refreshes the live domains.
 */
import { useQuery } from "@tanstack/react-query";

import { propertyDayStartIso, shiftDateKey } from "@/lib/property-time";
import { supabase } from "@/lib/supabase";

import { staffKey } from "@/features/staff/keys";
import type { StaffToday } from "@/features/staff/shared/today";

import {
  attendanceRate,
  mergeActivity,
  monthStartKey,
  planExpiryOf,
  PLAN_EXPIRY_STATUSES,
  type AdminActivityItem,
  type AttendanceRate,
  type PlanExpiry,
} from "./model";

export interface DashboardScope {
  tenantId: string | null;
  propertyId: string | null;
}

const STALE = 60_000;
/** Rows per activity source (web SOURCE_LIMIT). */
const ACTIVITY_SOURCE_LIMIT = 5;
/** Rows shown (web shows 4 on a wide card; the phone list shows 6). */
export const ACTIVITY_PREVIEW = 6;

// ─── Residents: new this month ───────────────────────────────────────────────

/** ACTIVE students created since 00:00 on the 1st of the property's month (web `newStudentsThisMonth`). */
export function useNewResidentsThisMonth({ tenantId, propertyId }: DashboardScope, day: StaffToday) {
  const month = day.today.slice(0, 7);
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "students", "dashboard-new", month),
    enabled: !!propertyId && day.isReady,
    staleTime: STALE,
    queryFn: async (): Promise<number> => {
      if (!propertyId) return 0;
      const { count, error } = await supabase
        .from("students")
        .select("id", { count: "exact", head: true })
        .eq("property_id", propertyId)
        .is("deleted_at", null)
        .eq("status", "ACTIVE")
        .gte("created_at", propertyDayStartIso(monthStartKey(day.today), day.tz));
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });
}

// ─── Collections ─────────────────────────────────────────────────────────────

/** Moved to the role-agnostic finance module (same key, one cache with Finance). */
export { useCollectionsSummary } from "@/features/finance/collections";

// ─── Attendance today ────────────────────────────────────────────────────────

export function useAttendanceRate({ tenantId, propertyId }: DashboardScope, day: StaffToday) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "attendance", "dashboard-rate", day.today),
    enabled: !!propertyId && day.isReady,
    staleTime: 30_000,
    queryFn: async (): Promise<AttendanceRate> => {
      if (!propertyId) return { pct: null, deltaPp: null, markedCount: 0 };
      const yesterday = shiftDateKey(day.today, -1);
      const count = (date: string, statuses: readonly string[]) =>
        supabase
          .from("attendance")
          .select("id", { count: "exact", head: true })
          .eq("property_id", propertyId)
          .eq("attendance_date", date)
          .in("status", statuses);
      const [tA, tB, yA, yB] = await Promise.all([
        count(day.today, ["PRESENT", "LATE"]),
        count(day.today, ["ABSENT"]),
        count(yesterday, ["PRESENT", "LATE"]),
        count(yesterday, ["ABSENT"]),
      ]);
      for (const r of [tA, tB, yA, yB]) if (r.error) throw new Error(r.error.message);
      return attendanceRate(
        { attended: tA.count ?? 0, absent: tB.count ?? 0 },
        { attended: yA.count ?? 0, absent: yB.count ?? 0 },
      );
    },
  });
}

// ─── Plan expiry ─────────────────────────────────────────────────────────────

/**
 * The tenant's latest subscription reduced to the "ending soon" signal (web
 * usePlanExpiry). Tenant-level: keyed with a null property, so a property
 * switch keeps it. Re-evaluated against the clock on every fetch.
 */
export function usePlanExpiry(tenantId: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, null, "subscription", "plan-expiry"),
    enabled: !!tenantId,
    staleTime: 5 * STALE,
    queryFn: async (): Promise<PlanExpiry | null> => {
      if (!tenantId) return null;
      const { data, error } = await supabase
        .from("subscriptions")
        .select("id, status, trial_ends_at, current_period_end")
        .eq("tenant_id", tenantId)
        .in("status", PLAN_EXPIRY_STATUSES)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return planExpiryOf(data);
    },
  });
}

// ─── Recent activity ─────────────────────────────────────────────────────────

type NameEmbed = { full_name: string } | null;

/**
 * Port of web useAdminRecentActivity: 8 small, capped, property-scoped reads
 * (audit_logs is service-role only, so there is no single activity table to
 * read), merged newest first. One query so the card has one loading / error
 * state; a failing source fails the card with a retry (never a partial feed
 * that silently hides events).
 */
export function useAdminRecentActivity({ tenantId, propertyId }: DashboardScope) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "dashboard", "activity"),
    enabled: !!tenantId && !!propertyId,
    staleTime: 30_000,
    queryFn: async (): Promise<AdminActivityItem[]> => {
      if (!tenantId || !propertyId) return [];
      const n = ACTIVITY_SOURCE_LIMIT;
      const [students, staff, allocations, payments, invoices, created, resolved, notices] = await Promise.all([
        supabase
          .from("students")
          .select("id, full_name, admission_number, created_at")
          .eq("property_id", propertyId)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(n),
        supabase
          .from("role_assignments")
          .select("id, role, granted_at")
          .eq("tenant_id", tenantId)
          .eq("property_id", propertyId)
          .in("role", ["WARDEN", "ACCOUNTANT"])
          .order("granted_at", { ascending: false })
          .limit(n),
        supabase
          .from("allocations")
          .select("id, created_at, students(full_name)")
          .eq("property_id", propertyId)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(n),
        supabase
          .from("payments")
          .select("id, payment_number, amount_paise, provider, paid_at, students(full_name)")
          .eq("property_id", propertyId)
          .eq("status", "CAPTURED")
          .not("paid_at", "is", null)
          .order("paid_at", { ascending: false })
          .limit(n),
        supabase
          .from("invoices")
          .select("id, invoice_number, created_at, students(full_name)")
          .eq("property_id", propertyId)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(n),
        supabase
          .from("complaints")
          .select("id, complaint_number, title, created_at")
          .eq("property_id", propertyId)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(n),
        supabase
          .from("complaints")
          .select("id, complaint_number, title, resolved_at")
          .eq("property_id", propertyId)
          .is("deleted_at", null)
          .not("resolved_at", "is", null)
          .order("resolved_at", { ascending: false })
          .limit(n),
        supabase
          .from("notices")
          .select("id, title, created_at")
          .eq("property_id", propertyId)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(n),
      ]);
      for (const r of [students, staff, allocations, payments, invoices, created, resolved, notices]) {
        if (r.error) throw new Error(r.error.message);
      }

      const base = { primary: null, secondary: null, amountPaise: null, role: null, isTest: false, targetId: null };
      const items: AdminActivityItem[] = [];
      for (const s of students.data ?? []) {
        items.push({ ...base, key: `s-${s.id}`, kind: "student", at: s.created_at, primary: s.full_name, secondary: s.admission_number, targetId: s.id });
      }
      for (const r of staff.data ?? []) {
        items.push({ ...base, key: `r-${r.id}`, kind: "staff", at: r.granted_at, role: r.role });
      }
      for (const a of allocations.data ?? []) {
        const student = a.students as NameEmbed;
        items.push({ ...base, key: `a-${a.id}`, kind: "allocation", at: a.created_at, primary: student?.full_name ?? null });
      }
      for (const p of payments.data ?? []) {
        if (!p.paid_at) continue;
        const student = p.students as NameEmbed;
        items.push({
          ...base,
          key: `p-${p.id}`,
          kind: "payment",
          at: p.paid_at,
          primary: p.payment_number,
          secondary: student?.full_name ?? null,
          amountPaise: p.amount_paise,
          isTest: p.provider === "simulated",
        });
      }
      for (const i of invoices.data ?? []) {
        const student = i.students as NameEmbed;
        items.push({ ...base, key: `i-${i.id}`, kind: "invoice", at: i.created_at, primary: i.invoice_number, secondary: student?.full_name ?? null });
      }
      for (const c of created.data ?? []) {
        items.push({ ...base, key: `cc-${c.id}`, kind: "complaintCreated", at: c.created_at, primary: c.complaint_number, secondary: c.title, targetId: c.id });
      }
      for (const c of resolved.data ?? []) {
        if (!c.resolved_at) continue;
        items.push({ ...base, key: `cr-${c.id}`, kind: "complaintResolved", at: c.resolved_at, primary: c.complaint_number, secondary: c.title, targetId: c.id });
      }
      for (const nt of notices.data ?? []) {
        items.push({ ...base, key: `n-${nt.id}`, kind: "notice", at: nt.created_at, primary: nt.title, targetId: nt.id });
      }
      return mergeActivity(items, ACTIVITY_PREVIEW);
    },
  });
}
