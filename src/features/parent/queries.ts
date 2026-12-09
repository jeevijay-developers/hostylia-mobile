/**
 * Parent-only reads for the selected child. Every read is RLS-gated on the
 * guardian link (link + guardian `portal_access_enabled`, `unlinked_at is
 * null`) plus the link flag noted per hook, and every key is
 * `[tenantId, studentId, domain, …]` (keys.ts). Callers pass `null` when the
 * flag is off, so no request is made.
 *
 * Reused student modules (same RLS-protected reads, parent policies):
 * fees `useStudentInvoices`, gate-pass `useMyGatePasses`, attendance
 * `useAttendanceMonthSummary` / `useAttendanceMonthRecords`, leave
 * `useMyLeaveRequests`.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useMemo } from "react";

import { isGatePassQueryKey } from "@/features/gate-pass/queries";
import { isNoticeActive, NOTICE_FEED_LIMIT, type StudentNotice } from "@/features/notices/model";
import { useNow } from "@/hooks/use-now";
import { nextChannelSuffix, useRealtimeGate } from "@/lib/app-active";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { isNotDeployedError, parentHostelContacts, type ParentHostelContacts } from "@/lib/db.pending";
import { propertyDayStartIso, shiftDateKey } from "@/lib/property-time";
import type { ParentChild } from "@/lib/parent";
import { supabase } from "@/lib/supabase";

import { GATE_ACTIVITY_LIMIT, GATE_MONTH_LIMIT } from "./gate-activity";
import type { ChildGateEvent } from "./live-status";
import { isGateEventsQueryKey, parentKeys } from "./keys";

/** Scans shown on the live card (latest first). */
export const GATE_EVENTS_LIMIT = 6;

/** The child's latest gate scans (`ge_parent_read`: `can_view_gate_events`). */
export function useChildGateEvents(tenantId: string | null, studentId: string | null) {
  return useQuery({
    queryKey: parentKeys.gateEvents(tenantId, studentId),
    enabled: !!tenantId && !!studentId,
    staleTime: 15_000,
    queryFn: async (): Promise<ChildGateEvent[]> => {
      if (!tenantId || !studentId) return [];
      const { data, error } = await supabase
        .from("gate_events")
        .select("id, direction, event_at, is_late, gate_pass_id")
        .eq("tenant_id", tenantId)
        .eq("student_id", studentId)
        .order("event_at", { ascending: false })
        .limit(GATE_EVENTS_LIMIT);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

const GATE_EVENT_COLUMNS = "id, direction, event_at, is_late, gate_pass_id" as const;

/**
 * The child's last 30 scans, newest first (web `useParentGateEvents`: same
 * bound; `ge_parent_read` = link + `can_view_gate_events`). Shared by the
 * Attendance and Gate Pass "Gate activity" sections. Kept live by
 * `useChildGateRealtime` (any "gate-events" key is invalidated).
 */
export function useChildGateActivity(tenantId: string | null, studentId: string | null) {
  return useQuery({
    queryKey: parentKeys.gateActivity(tenantId, studentId),
    enabled: !!tenantId && !!studentId,
    staleTime: 15_000,
    queryFn: async (): Promise<ChildGateEvent[]> => {
      if (!tenantId || !studentId) return [];
      const { data, error } = await supabase
        .from("gate_events")
        .select(GATE_EVENT_COLUMNS)
        .eq("tenant_id", tenantId)
        .eq("student_id", studentId)
        .order("event_at", { ascending: false })
        .limit(GATE_ACTIVITY_LIMIT);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

/**
 * The child's scans inside one PROPERTY-local month ("YYYY-MM"): from 00:00
 * on the 1st to 00:00 on the 1st of the next month on the hostel's clock.
 * Feeds the Attendance selected-day card ("Left 6:42 pm · Back 9:10 pm").
 */
export function useChildGateEventsInMonth(
  tenantId: string | null,
  studentId: string | null,
  month: string,
  tz: string | null,
) {
  return useQuery({
    queryKey: [...parentKeys.gateEventsMonth(tenantId, studentId, month), tz ?? ""] as const,
    enabled: !!tenantId && !!studentId,
    staleTime: 30_000,
    queryFn: async (): Promise<ChildGateEvent[]> => {
      if (!tenantId || !studentId) return [];
      const first = `${month}-01`;
      const nextFirst = `${shiftDateKey(`${month}-28`, 7).slice(0, 7)}-01`;
      const { data, error } = await supabase
        .from("gate_events")
        .select(GATE_EVENT_COLUMNS)
        .eq("tenant_id", tenantId)
        .eq("student_id", studentId)
        .gte("event_at", propertyDayStartIso(first, tz))
        .lt("event_at", propertyDayStartIso(nextFirst, tz))
        .order("event_at", { ascending: false })
        .limit(GATE_MONTH_LIMIT);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

/** Scans recorded against one of the child's passes (pass detail: "late entry" flag). */
export function useChildPassEvents(tenantId: string | null, studentId: string | null, passId: string | null) {
  return useQuery({
    queryKey: parentKeys.gateEventsForPass(tenantId, studentId, passId ?? ""),
    enabled: !!tenantId && !!studentId && !!passId,
    staleTime: 15_000,
    queryFn: async (): Promise<ChildGateEvent[]> => {
      if (!tenantId || !studentId || !passId) return [];
      const { data, error } = await supabase
        .from("gate_events")
        .select(GATE_EVENT_COLUMNS)
        .eq("tenant_id", tenantId)
        .eq("student_id", studentId)
        .eq("gate_pass_id", passId)
        .order("event_at", { ascending: true })
        .limit(10);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

/**
 * Live in/out: one channel for the child's `gate_events` inserts and
 * `gate_passes` changes (both in the realtime publication; Realtime applies
 * the same parent RLS, and the filter pins it to this child). Any change
 * refetches the scans and the pass reads.
 */
export function useChildGateRealtime(studentId: string | null) {
  const qc = useQueryClient();
  const instanceId = useId();
  // Closed in the background; resuming refetches what it may have missed.
  const isActive = useRealtimeGate(() => {
    if (!studentId) return;
    void qc.invalidateQueries({ predicate: (q) => isGateEventsQueryKey(q.queryKey) || isGatePassQueryKey(q.queryKey) });
  });
  useEffect(() => {
    if (!studentId || !isActive) return;
    const refresh = () => {
      void qc.invalidateQueries({ predicate: (q) => isGateEventsQueryKey(q.queryKey) || isGatePassQueryKey(q.queryKey) });
    };
    const channel = supabase
      .channel(`parent-gate-${studentId}-${instanceId}-${nextChannelSuffix()}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "gate_events", filter: `student_id=eq.${studentId}` },
        refresh,
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "gate_passes", filter: `student_id=eq.${studentId}` },
        refresh,
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [instanceId, isActive, qc, studentId]);
}

export type ChildKycState = "verified" | "review" | "rejected" | "none";

/**
 * The child's KYC state (`documents parent read`: `can_view_documents`), with
 * the authoritative rule of `is_student_kyc_verified`: verified only when the
 * student has documents and every live one is VERIFIED.
 *
 * `live` (the Fees pay lock, web ParentPaymentsScreen `useKycComplete`):
 * always fresh and re-read every 30 s until verified, as web.
 */
export function useChildKyc(tenantId: string | null, studentId: string | null, options: { live?: boolean } = {}) {
  const live = options.live ?? false;
  return useQuery({
    queryKey: parentKeys.kyc(tenantId, studentId),
    enabled: !!tenantId && !!studentId,
    staleTime: live ? 0 : 5 * 60_000,
    refetchInterval: live ? (query) => (query.state.data === "verified" ? false : 30_000) : false,
    queryFn: async (): Promise<ChildKycState> => {
      if (!studentId) return "none";
      const { data, error } = await supabase
        .from("documents")
        .select("verification_status")
        .eq("owner_type", "STUDENT")
        .eq("owner_id", studentId)
        .is("deleted_at", null);
      if (error) throw new Error(error.message);
      const rows = data ?? [];
      if (rows.length === 0) return "none";
      if (rows.some((r) => r.verification_status === "REJECTED")) return "rejected";
      if (rows.every((r) => r.verification_status === "VERIFIED")) return "verified";
      return "review";
    },
  });
}

const NOTICE_COLUMNS =
  "id, title, body, priority, category, audience_type, created_at, published_at, expires_at" as const;

/** Audiences a parent sees (web parent notice board). */
export const PARENT_NOTICE_AUDIENCES = ["ALL", "PARENTS"] as const;

/**
 * Published, unexpired notices of the child's hostel for parents (web
 * `ParentNoticeBoard`: audience ALL / PARENTS; `can_view_notices`). The
 * audience is also filtered here because the live notices RLS has no
 * audience filter until B13 (harmless after it).
 */
export function useParentNotices(child: Pick<ParentChild, "tenant_id" | "property_id" | "student_id"> | null) {
  const tenantId = child?.tenant_id ?? null;
  const propertyId = child?.property_id ?? null;
  const studentId = child?.student_id ?? null;
  const now = useNow();
  const q = useQuery({
    queryKey: parentKeys.notices(tenantId, studentId),
    enabled: !!tenantId && !!propertyId && !!studentId,
    staleTime: 30_000,
    queryFn: async (): Promise<StudentNotice[]> => {
      if (!tenantId || !propertyId) return [];
      const { data, error } = await supabase
        .from("notices")
        .select(NOTICE_COLUMNS)
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .eq("status", "PUBLISHED")
        .is("deleted_at", null)
        .in("audience_type", [...PARENT_NOTICE_AUDIENCES])
        .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
        .order("created_at", { ascending: false })
        .limit(NOTICE_FEED_LIMIT);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
  const active = useMemo(
    () => (q.data === undefined ? undefined : q.data.filter((n) => isNoticeActive(n, now))),
    [q.data, now],
  );
  return { ...q, data: active, now };
}

/**
 * One parent notice (detail screen, `?id=`), with the same rules as the feed:
 * the selected child's tenant + property, PUBLISHED, not deleted, audience
 * ALL / PARENTS (`can_view_notices`). Expiry is checked by the screen on a
 * ticking clock. Shows the cached feed row at once, then refreshes.
 */
export function useParentNotice(
  child: Pick<ParentChild, "tenant_id" | "property_id" | "student_id"> | null,
  noticeId: string | null,
) {
  const qc = useQueryClient();
  const tenantId = child?.tenant_id ?? null;
  const propertyId = child?.property_id ?? null;
  const studentId = child?.student_id ?? null;
  return useQuery({
    queryKey: parentKeys.notice(tenantId, studentId, noticeId ?? "-"),
    enabled: !!tenantId && !!propertyId && !!studentId && !!noticeId,
    staleTime: 30_000,
    placeholderData: () =>
      qc.getQueryData<StudentNotice[]>(parentKeys.notices(tenantId, studentId))?.find((n) => n.id === noticeId),
    queryFn: async (): Promise<StudentNotice | null> => {
      if (!tenantId || !propertyId || !noticeId) return null;
      const { data, error } = await supabase
        .from("notices")
        .select(NOTICE_COLUMNS)
        .eq("id", noticeId)
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .eq("status", "PUBLISHED")
        .is("deleted_at", null)
        .in("audience_type", [...PARENT_NOTICE_AUDIENCES])
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export interface HostelContacts extends ParentHostelContacts {
  /** `rpc` = B15 (office + on-duty wardens); `office` = the direct office read only. */
  source: "rpc" | "office";
}

/**
 * Emergency contact for the selected child: B15 `fn_parent_hostel_contacts`
 * when deployed (always allowed for a linked guardian, no flag), else the
 * contract §5.2 fallback: the office card from a direct `properties` read
 * (`properties_select_parent`), with no on-duty warden. `null` = nothing
 * readable (the card is hidden).
 */
export function useHostelContacts(child: Pick<ParentChild, "tenant_id" | "property_id" | "student_id"> | null) {
  const b15 = useBackendCapability("B15");
  const source: "rpc" | "office" = b15.status === "available" ? "rpc" : "office";
  const studentId = child?.student_id ?? null;
  const propertyId = child?.property_id ?? null;
  const tenantId = child?.tenant_id ?? null;
  return useQuery({
    queryKey: parentKeys.contacts(tenantId, studentId, source),
    enabled: !!studentId && !!propertyId && b15.status !== "loading",
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<HostelContacts | null> => {
      if (!studentId || !propertyId) return null;
      if (source === "rpc") {
        try {
          return { ...(await parentHostelContacts(studentId)), source: "rpc" };
        } catch (e) {
          // Deployed but missing from this project (e.g. a branch): fall through to the office read.
          if (!isNotDeployedError(e)) throw e;
        }
      }
      const { data, error } = await supabase
        .from("properties")
        .select("id, name, phone, email, address_line_1, address_line_2, landmark, city, state, postal_code, timezone")
        .eq("id", propertyId)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      const clean = (v: string | null) => (v && v.trim() && v.trim() !== "TBD" ? v.trim() : null);
      return {
        source: "office",
        office: {
          id: data.id,
          name: data.name,
          phone: clean(data.phone),
          email: clean(data.email),
          address: {
            line1: clean(data.address_line_1),
            line2: clean(data.address_line_2),
            landmark: clean(data.landmark),
            city: clean(data.city),
            state: clean(data.state),
            postalCode: clean(data.postal_code),
          },
          timezone: data.timezone,
        },
        onDuty: [],
        generatedAt: null,
      };
    },
  });
}
