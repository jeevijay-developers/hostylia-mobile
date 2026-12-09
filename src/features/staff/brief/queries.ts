/**
 * Daily Brief reads (web src/components/warden/brief/WardenBriefScreen.tsx,
 * same definitions, server-side counts instead of whole lists):
 *
 * | KPI / panel         | Web definition                                              | Mobile read                                   |
 * |---------------------|-------------------------------------------------------------|-----------------------------------------------|
 * | Active students     | `students` ACTIVE in the property (count)                   | head count                                    |
 * | Present / Absent    | today's attendance rows; unmarked active students = present | rows (student, status) + the count above      |
 * | Pending complaints  | OPEN/ASSIGNED/IN_PROGRESS/WAITING_FOR_STUDENT/REOPENED      | count + 3 nearest SLA (v_complaints_feed)     |
 * | Pending gate passes | PENDING_WARDEN + PENDING_PARENT                             | count + 3 newest                              |
 * | Visitors today      | expected_at or checked_in_at today (any status)             | count + 20 of today's rows                    |
 * | Overdue returns     | ACTIVE passes past `expected_in_at` (mobile, plan Phase 3.1)| ACTIVE count + overdue count + 6 most overdue |
 * | Late returns        | IN gate events flagged `is_late` today (B1 LATE_ENTRY)      | count + 5 newest                              |
 *
 * Every key is `[tenantId, propertyId, <domain>, "brief…", …]`, so the module
 * realtime channel (`useStaffRealtime`) and other modules' mutations
 * (`invalidateStaffDomains`) refresh them. "Today" is the property's day.
 */
import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

import { OPEN_COMPLAINT_STATUSES } from "../complaints/model";
import { staffKey } from "../keys";
import type { StaffToday } from "../shared/today";

export const PENDING_GATE_PASS_STATUSES = ["PENDING_WARDEN", "PENDING_PARENT"] as const;
const PREVIEW_LIMIT = 3;
const OVERDUE_LIMIT = 6;
const LATE_LIMIT = 5;
const VISITOR_LIMIT = 20;

interface Scope {
  tenantId: string | null;
  propertyId: string | null;
  /** Module permission for this read (closed module → no read). */
  enabled: boolean;
}

export interface StudentRef {
  name: string | null;
  room: string | null;
}

type StudentEmbed = {
  full_name: string;
  allocations: Array<{ status: string; rooms: { room_number: string } | null }>;
} | null;

/** The student's ACTIVE allocation room (else the first), as web `roomOf`. */
function studentRef(s: StudentEmbed): StudentRef {
  if (!s) return { name: null, room: null };
  const alloc = s.allocations.find((a) => a.status === "ACTIVE") ?? s.allocations[0];
  return { name: s.full_name, room: alloc?.rooms?.room_number ?? null };
}

function count(value: number | null): number {
  return value ?? 0;
}

// ─── Students ───────────────────────────────────────────────────────────────

export function useBriefStudentCount({ tenantId, propertyId, enabled }: Scope) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "students", "brief-active-count"),
    enabled: enabled && !!propertyId,
    staleTime: 60_000,
    queryFn: async (): Promise<number> => {
      if (!propertyId) return 0;
      const { count: total, error } = await supabase
        .from("students")
        .select("id", { count: "exact", head: true })
        .eq("property_id", propertyId)
        .eq("status", "ACTIVE")
        .is("deleted_at", null);
      if (error) throw new Error(error.message);
      return count(total);
    },
  });
}

// ─── Complaints ─────────────────────────────────────────────────────────────

export interface BriefComplaint {
  id: string;
  complaintNumber: string;
  title: string;
  priority: string;
  status: string;
  slaDueAt: string;
  slaBreachedAt: string | null;
  room: string | null;
  category: string | null;
}

export function useBriefPendingComplaints({ tenantId, propertyId, enabled }: Scope) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "complaints", "brief-pending"),
    enabled: enabled && !!propertyId,
    staleTime: 30_000,
    queryFn: async (): Promise<{ total: number; rows: BriefComplaint[] }> => {
      if (!propertyId) return { total: 0, rows: [] };
      const { data, count: total, error } = await supabase
        .from("v_complaints_feed")
        .select(
          "id, complaint_number, title, priority, status, sla_due_at, sla_breached_at, room_number, category_name",
          { count: "exact" },
        )
        .eq("property_id", propertyId)
        .in("status", [...OPEN_COMPLAINT_STATUSES])
        .order("sla_due_at", { ascending: true })
        .limit(PREVIEW_LIMIT);
      if (error) throw new Error(error.message);
      const rows: BriefComplaint[] = [];
      for (const c of data ?? []) {
        if (!c.id || !c.complaint_number || !c.sla_due_at) continue;
        rows.push({
          id: c.id,
          complaintNumber: c.complaint_number,
          title: c.title ?? "",
          priority: c.priority ?? "MEDIUM",
          status: c.status ?? "OPEN",
          slaDueAt: c.sla_due_at,
          slaBreachedAt: c.sla_breached_at,
          room: c.room_number,
          category: c.category_name,
        });
      }
      return { total: count(total), rows };
    },
  });
}

// ─── Gate passes ────────────────────────────────────────────────────────────

export interface BriefPass {
  id: string;
  passNumber: string;
  status: string;
  outAt: string;
  expectedInAt: string;
  destination: string | null;
  reason: string;
  student: StudentRef;
}

export function useBriefPendingPasses({ tenantId, propertyId, enabled }: Scope) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "gate-passes", "brief-pending"),
    enabled: enabled && !!propertyId,
    staleTime: 30_000,
    queryFn: async (): Promise<{ total: number; waiting: number; rows: BriefPass[] }> => {
      if (!propertyId) return { total: 0, waiting: 0, rows: [] };
      const [list, waitingRes] = await Promise.all([
        supabase
          .from("gate_passes")
          .select("id, pass_number, status, out_at, expected_in_at, destination, reason, students(full_name, allocations(status, rooms(room_number)))", {
            count: "exact",
          })
          .eq("property_id", propertyId)
          .is("deleted_at", null)
          .in("status", PENDING_GATE_PASS_STATUSES)
          .order("created_at", { ascending: false })
          .limit(PREVIEW_LIMIT),
        // The Gate tab badge: passes only a warden can move (PENDING_WARDEN).
        supabase
          .from("gate_passes")
          .select("id", { count: "exact", head: true })
          .eq("property_id", propertyId)
          .is("deleted_at", null)
          .eq("status", "PENDING_WARDEN"),
      ]);
      if (list.error) throw new Error(list.error.message);
      if (waitingRes.error) throw new Error(waitingRes.error.message);
      return {
        total: count(list.count),
        waiting: count(waitingRes.count),
        rows: (list.data ?? []).map((p) => ({
          id: p.id,
          passNumber: p.pass_number,
          status: p.status,
          outAt: p.out_at,
          expectedInAt: p.expected_in_at,
          destination: p.destination,
          reason: p.reason,
          student: studentRef(p.students),
        })),
      };
    },
  });
}

/**
 * Students out on an ACTIVE pass, and those past `expected_in_at` (the
 * GATE_PASS_OVERDUE notification target). "Now" is the fetch time, so the
 * query refetches every minute while mounted to keep "overdue" current.
 */
export function useBriefOutPasses({ tenantId, propertyId, enabled }: Scope) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "gate-passes", "brief-out"),
    enabled: enabled && !!propertyId,
    staleTime: 30_000,
    refetchInterval: 60_000,
    queryFn: async (): Promise<{ outTotal: number; overdueTotal: number; overdue: BriefPass[] }> => {
      if (!propertyId) return { outTotal: 0, overdueTotal: 0, overdue: [] };
      const nowIso = new Date().toISOString();
      const [outRes, overdueRes] = await Promise.all([
        supabase
          .from("gate_passes")
          .select("id", { count: "exact", head: true })
          .eq("property_id", propertyId)
          .is("deleted_at", null)
          .eq("status", "ACTIVE"),
        supabase
          .from("gate_passes")
          .select("id, pass_number, status, out_at, expected_in_at, destination, reason, students(full_name, allocations(status, rooms(room_number)))", {
            count: "exact",
          })
          .eq("property_id", propertyId)
          .is("deleted_at", null)
          .eq("status", "ACTIVE")
          .lt("expected_in_at", nowIso)
          .order("expected_in_at", { ascending: true })
          .limit(OVERDUE_LIMIT),
      ]);
      if (outRes.error) throw new Error(outRes.error.message);
      if (overdueRes.error) throw new Error(overdueRes.error.message);
      return {
        outTotal: count(outRes.count),
        overdueTotal: count(overdueRes.count),
        overdue: (overdueRes.data ?? []).map((p) => ({
          id: p.id,
          passNumber: p.pass_number,
          status: p.status,
          outAt: p.out_at,
          expectedInAt: p.expected_in_at,
          destination: p.destination,
          reason: p.reason,
          student: studentRef(p.students),
        })),
      };
    },
  });
}

// ─── Gate events ────────────────────────────────────────────────────────────

export interface BriefLateReturn {
  id: string;
  eventAt: string;
  student: StudentRef;
}

/** Students who came back late today (`gate_events` IN + `is_late`, set by the curfew trigger). */
export function useBriefLateReturns({ tenantId, propertyId, enabled }: Scope, day: StaffToday) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "gate-events", "brief-late", day.today),
    enabled: enabled && !!propertyId && day.isReady,
    staleTime: 30_000,
    queryFn: async (): Promise<{ total: number; rows: BriefLateReturn[] }> => {
      if (!propertyId) return { total: 0, rows: [] };
      const { data, count: total, error } = await supabase
        .from("gate_events")
        .select("id, event_at, students(full_name, allocations(status, rooms(room_number)))", { count: "exact" })
        .eq("property_id", propertyId)
        .eq("direction", "IN")
        .eq("is_late", true)
        .not("student_id", "is", null)
        .gte("event_at", day.dayStartIso)
        .lt("event_at", day.dayEndIso)
        .order("event_at", { ascending: false })
        .limit(LATE_LIMIT);
      if (error) throw new Error(error.message);
      return {
        total: count(total),
        rows: (data ?? []).map((e) => ({ id: e.id, eventAt: e.event_at, student: studentRef(e.students) })),
      };
    },
  });
}

// ─── Visitors ───────────────────────────────────────────────────────────────

export interface BriefVisitor {
  id: string;
  name: string;
  purpose: string;
  status: string;
  expectedAt: string | null;
  checkedInAt: string | null;
  host: StudentRef;
}

/** Visitors expected or checked in today, earliest first (web "Expected or in"). */
export function useBriefVisitorsToday({ tenantId, propertyId, enabled }: Scope, day: StaffToday) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "visitors", "brief-today", day.today),
    enabled: enabled && !!propertyId && day.isReady,
    staleTime: 30_000,
    queryFn: async (): Promise<{ total: number; rows: BriefVisitor[] }> => {
      if (!propertyId) return { total: 0, rows: [] };
      const s = day.dayStartIso;
      const e = day.dayEndIso;
      const { data, count: total, error } = await supabase
        .from("visitors")
        .select("id, name, purpose, status, expected_at, checked_in_at, created_at, students(full_name, allocations(status, rooms(room_number)))", {
          count: "exact",
        })
        .eq("property_id", propertyId)
        .is("deleted_at", null)
        .or(`and(expected_at.gte.${s},expected_at.lt.${e}),and(checked_in_at.gte.${s},checked_in_at.lt.${e})`)
        .order("created_at", { ascending: true })
        .limit(VISITOR_LIMIT);
      if (error) throw new Error(error.message);
      const when = (v: { checked_in_at: string | null; expected_at: string | null; created_at: string }) =>
        new Date(v.checked_in_at ?? v.expected_at ?? v.created_at).getTime();
      const rows = [...(data ?? [])]
        .sort((a, b) => when(a) - when(b))
        .map((v) => ({
          id: v.id,
          name: v.name,
          purpose: v.purpose,
          status: v.status,
          expectedAt: v.expected_at,
          checkedInAt: v.checked_in_at,
          host: studentRef(v.students),
        }));
      return { total: count(total), rows };
    },
  });
}
