/**
 * Today's staff activity feed: PORT of web src/lib/warden-activity.ts
 * (`useRecentActivity`), shared by the Brief preview (newest five) and the
 * Activity screen (all of today). Sources, as on web:
 * - attendance submissions (today's rows grouped by `marked_at`);
 * - complaints resolved today, else updated today;
 * - gate passes approved today (`status = APPROVED`, `warden_approved_at` today);
 * - gate pass requests created today (any status);
 * - mess menus published today (`published_at` on today's menus).
 *
 * Differences from web, on purpose:
 * - "today" is the property's day (plan D6), not the UTC slice;
 * - complaints are read only when updated/resolved today (web loads every
 *   complaint of the property and filters in the browser);
 * - items are structured (`kind` + fields) so the UI translates them.
 *
 * Keys: `[tenantId, propertyId, <domain>, …]`; the attendance read is the
 * Brief's (same key). Any failed source makes the feed incomplete, so
 * `isError` is true and callers show error + retry, never "no activity".
 */
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { supabase } from "@/lib/supabase";

import { staffKey } from "../keys";
import { useAttendanceDay, type StaffToday } from "../shared/today";

export type ActivityKind =
  | "attendance"
  | "complaintResolved"
  | "complaintUpdated"
  | "passApproved"
  | "passRequested"
  | "menuPublished";

export interface ActivityItem {
  /** Stable React key. */
  id: string;
  kind: ActivityKind;
  at: string;
  /** attendance: rows marked together. */
  count?: number;
  /** complaint_number / pass_number. */
  ref?: string;
  /** complaint title / menu title. */
  title?: string | null;
  /** pass requester. */
  name?: string | null;
  /** menu meal (BREAKFAST…). */
  meal?: string;
}

interface ActivityArgs {
  tenantId: string | null;
  propertyId: string | null;
  day: StaffToday;
  enabled: boolean;
}

export function useStaffActivity({ tenantId, propertyId, day, enabled }: ActivityArgs) {
  const on = enabled && day.isReady && !!propertyId;
  const { today, dayStartIso, dayEndIso } = day;

  const attendanceQ = useAttendanceDay(tenantId, propertyId, today, on);

  const complaintsQ = useQuery({
    queryKey: staffKey(tenantId, propertyId, "complaints", "activity", today),
    enabled: on,
    staleTime: 30_000,
    queryFn: async () => {
      if (!propertyId) return [];
      const { data, error } = await supabase
        .from("v_complaints_feed")
        .select("id, complaint_number, title, status, resolved_at, updated_at")
        .eq("property_id", propertyId)
        .or(`updated_at.gte.${dayStartIso},resolved_at.gte.${dayStartIso}`)
        .order("updated_at", { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const approvedQ = useQuery({
    queryKey: staffKey(tenantId, propertyId, "gate-passes", "approved-today", today),
    enabled: on,
    staleTime: 30_000,
    queryFn: async () => {
      if (!propertyId) return [];
      const { data, error } = await supabase
        .from("gate_passes")
        .select("id, pass_number, warden_approved_at")
        .eq("property_id", propertyId)
        .eq("status", "APPROVED")
        .gte("warden_approved_at", dayStartIso)
        .lt("warden_approved_at", dayEndIso)
        .order("warden_approved_at", { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const requestedQ = useQuery({
    queryKey: staffKey(tenantId, propertyId, "gate-passes", "requested-today", today),
    enabled: on,
    staleTime: 30_000,
    queryFn: async () => {
      if (!propertyId) return [];
      const { data, error } = await supabase
        .from("gate_passes")
        .select("id, pass_number, created_at, students(full_name)")
        .eq("property_id", propertyId)
        .is("deleted_at", null)
        .gte("created_at", dayStartIso)
        .lt("created_at", dayEndIso)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const menusQ = useQuery({
    queryKey: staffKey(tenantId, propertyId, "mess-menus", "day", today),
    enabled: on,
    staleTime: 60_000,
    queryFn: async () => {
      if (!propertyId) return [];
      const { data, error } = await supabase
        .from("mess_menus")
        .select("id, meal, title, published_at")
        .eq("property_id", propertyId)
        .eq("menu_date", today);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });

  const items = useMemo(() => {
    const list: ActivityItem[] = [];
    // Compare instants, not strings: PostgREST returns timestamptz with an offset.
    const start = new Date(dayStartIso).getTime();
    const end = new Date(dayEndIso).getTime();
    const inDay = (iso: string | null | undefined) => {
      if (!iso) return false;
      const t = new Date(iso).getTime();
      return t >= start && t < end;
    };

    const groups = new Map<string, number>();
    for (const a of attendanceQ.data ?? []) groups.set(a.marked_at, (groups.get(a.marked_at) ?? 0) + 1);
    for (const [at, count] of groups) list.push({ id: `att-${at}`, kind: "attendance", at, count });

    for (const c of complaintsQ.data ?? []) {
      if (!c.id || !c.complaint_number) continue;
      if (c.status === "RESOLVED" && c.resolved_at && inDay(c.resolved_at)) {
        list.push({ id: `cr-${c.id}`, kind: "complaintResolved", at: c.resolved_at, ref: c.complaint_number, title: c.title });
      } else if (c.updated_at && inDay(c.updated_at)) {
        list.push({ id: `cu-${c.id}`, kind: "complaintUpdated", at: c.updated_at, ref: c.complaint_number, title: c.title });
      }
    }

    for (const g of approvedQ.data ?? []) {
      if (g.warden_approved_at) {
        list.push({ id: `pa-${g.id}`, kind: "passApproved", at: g.warden_approved_at, ref: g.pass_number });
      }
    }

    for (const g of requestedQ.data ?? []) {
      list.push({
        id: `pr-${g.id}`,
        kind: "passRequested",
        at: g.created_at,
        ref: g.pass_number,
        name: g.students?.full_name ?? null,
      });
    }

    for (const m of menusQ.data ?? []) {
      if (m.published_at) {
        list.push({ id: `mp-${m.id}`, kind: "menuPublished", at: m.published_at, meal: m.meal, title: m.title });
      }
    }

    return list.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
  }, [attendanceQ.data, complaintsQ.data, approvedQ.data, requestedQ.data, menusQ.data, dayStartIso, dayEndIso]);

  const sources = [attendanceQ, complaintsQ, approvedQ, requestedQ, menusQ];
  return {
    items,
    isLoading: on ? sources.some((q) => q.isPending) : !day.isReady && !!propertyId,
    isError: sources.some((q) => q.isError),
    isFetching: sources.some((q) => q.isFetching),
    refetch: async (): Promise<void> => {
      if (!on) return;
      await Promise.allSettled(sources.map((q) => q.refetch()));
    },
  };
}
