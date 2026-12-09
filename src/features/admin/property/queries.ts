/**
 * Property overview reads (web getPropertyOverviewStats /
 * getPropertyStudentTrend): the same head counts and capped page reads, run
 * here with the admin's own RLS client exactly as the web server function
 * runs them with the admin's JWT (no privileged path). Keys sit under the
 * `students` domain, so the shell realtime channel (students) refreshes them.
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { propertyDayStartIso } from "@/lib/property-time";
import { supabase } from "@/lib/supabase";

import { staffKey } from "@/features/staff/keys";
import { readAll } from "@/features/staff/shared/read-all";
import type { StaffToday } from "@/features/staff/shared/today";

import {
  ANY_STAY,
  bedShares,
  blockwiseStudents,
  genderSplit,
  LIVE_STAY,
  monthKeys,
  OVERVIEW_ROW_LIMIT,
  studentTrend,
  trendFirstDate,
  type PropertyOverviewStats,
  type StayRow,
  type StudentTrendPoint,
  type StudentTrendRange,
} from "./model";

export interface PropertyScope {
  tenantId: string | null;
  propertyId: string | null;
}

export interface PropertyMeta {
  id: string;
  name: string;
  slug: string;
  status: string;
  city: string | null;
  state: string | null;
}

/** The active property's own row (status and slug for the hero and the web links). */
export function usePropertyMeta({ tenantId, propertyId }: PropertyScope) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "dashboard", "property-meta"),
    enabled: !!propertyId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<PropertyMeta | null> => {
      if (!propertyId) return null;
      const { data, error } = await supabase
        .from("properties")
        .select("id, name, slug, status, city, state")
        .eq("id", propertyId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? { ...data, slug: String(data.slug) } : null;
    },
  });
}

export function usePropertyOverviewStats({ tenantId, propertyId }: PropertyScope, day: StaffToday) {
  const month = day.today.slice(0, 7);
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "students", "property-overview", month),
    enabled: !!propertyId && day.isReady,
    staleTime: 60_000,
    queryFn: async (): Promise<PropertyOverviewStats> => {
      if (!propertyId) throw new Error("No property");
      const pid = propertyId;
      const { start, next } = monthKeys(day.today);
      const startIso = propertyDayStartIso(start, day.tz);

      const beds = () => supabase.from("beds").select("id", { count: "exact", head: true }).eq("property_id", pid).is("deleted_at", null);
      const students = () =>
        supabase.from("students").select("id", { count: "exact", head: true }).eq("property_id", pid).is("deleted_at", null);

      const [totalRes, occRes, vacRes, residentsRes, newRes, outRes, leavingRes, blocksRes] = await Promise.all([
        beds(),
        beds().eq("status", "OCCUPIED"),
        beds().eq("status", "VACANT"),
        students().eq("status", "ACTIVE"),
        students().eq("status", "ACTIVE").gte("created_at", startIso),
        // moved_out_at is a DATE: compare property calendar dates.
        students().eq("status", "MOVED_OUT").gte("moved_out_at", start).lt("moved_out_at", next),
        // Notice given and due to leave before the month ends (overdue ones included).
        supabase
          .from("allocations")
          .select("id", { count: "exact", head: true })
          .eq("property_id", pid)
          .is("deleted_at", null)
          .in("status", ["NOTICE_GIVEN", "MOVE_OUT_INSPECTION"])
          .lt("requested_move_out_date", next),
        supabase
          .from("blocks")
          .select("id, name, display_order")
          .eq("property_id", pid)
          .is("deleted_at", null)
          .order("display_order")
          .order("name"),
      ]);
      for (const r of [totalRes, occRes, vacRes, residentsRes, newRes, outRes, leavingRes, blocksRes]) {
        if (r.error) throw new Error(r.error.message);
      }

      const [liveStays, genders] = await Promise.all([
        readAll(
          (from, to, withCount) =>
            supabase
              .from("allocations")
              .select("block_id", withCount ? { count: "exact" } : undefined)
              .eq("property_id", pid)
              .is("deleted_at", null)
              .in("status", [...LIVE_STAY])
              .order("id")
              .range(from, to),
          { limit: OVERVIEW_ROW_LIMIT },
        ),
        readAll(
          (from, to, withCount) =>
            supabase
              .from("students")
              .select("gender", withCount ? { count: "exact" } : undefined)
              .eq("property_id", pid)
              .is("deleted_at", null)
              .eq("status", "ACTIVE")
              .order("id")
              .range(from, to),
          { limit: OVERVIEW_ROW_LIMIT },
        ),
      ]);

      const occupied = occRes.count ?? 0;
      const vacant = vacRes.count ?? 0;
      const blocks = blocksRes.data ?? [];
      return {
        beds: { total: totalRes.count ?? 0, occupied, vacant, ...bedShares(occupied, vacant) },
        blocksCount: blocks.length,
        residents: residentsRes.count ?? 0,
        newThisMonth: newRes.count ?? 0,
        movedOutThisMonth: outRes.count ?? 0,
        leavingThisMonth: leavingRes.count ?? 0,
        blockwise: blockwiseStudents(blocks, liveStays as Array<{ block_id: string | null }>),
        gender: genderSplit(genders as Array<{ gender: string | null }>),
      };
    },
  });
}

/** Students staying per day over the range (web getPropertyStudentTrend), on the property clock. */
export function usePropertyStudentTrend({ tenantId, propertyId }: PropertyScope, day: StaffToday, range: StudentTrendRange) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "students", "property-trend", range, day.today),
    enabled: !!propertyId && day.isReady,
    staleTime: 5 * 60_000,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<StudentTrendPoint[]> => {
      if (!propertyId) return [];
      const firstDate = trendFirstDate(range, day.today);
      const stays = await readAll(
        (from, to, withCount) =>
          supabase
            .from("allocations")
            .select("start_date, actual_end_date, closed_at, status", withCount ? { count: "exact" } : undefined)
            .eq("property_id", propertyId)
            .is("deleted_at", null)
            .in("status", [...ANY_STAY])
            .lte("start_date", day.today)
            .or(`actual_end_date.is.null,actual_end_date.gte.${firstDate}`)
            .order("id")
            .range(from, to),
        { limit: OVERVIEW_ROW_LIMIT },
      );
      return studentTrend(stays as StayRow[], range, day.today, day.tz);
    },
  });
}
