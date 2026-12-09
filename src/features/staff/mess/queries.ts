/**
 * Staff Mess reads (web WardenMessScreen + mess-data.ts), RLS-scoped to the
 * property in scope (mm_warden / mm_admin, mf_staff_read, mh_staff). Keys are
 * `[tenantId, propertyId, "mess-menus", …]`, so every menu / headcount write
 * (and the activity feed's own "day" read) refreshes with one
 * `invalidateStaffDomains(qc, ["mess-menus"])`.
 *
 * None of the mess tables are in the realtime publication: the planner
 * refreshes on focus (stale after 30 s), on pull and after each write. Web's
 * mess_feedback channel never fires for the same reason.
 */
import { useQuery } from "@tanstack/react-query";

import { addDaysIso } from "@/features/mess/model";
import { supabase } from "@/lib/supabase";

import { staffKey } from "../keys";
import { isMealSlot, type StaffFeedbackRow, type StaffMenu } from "./model";

interface Scope {
  tenantId: string | null;
  propertyId: string | null;
}

const STALE = 30_000;

/** Every menu of one property day with its items and headcount (any status, as web). */
export function useStaffMessDay(scope: Scope, date: string, enabled: boolean) {
  const { tenantId, propertyId } = scope;
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "mess-menus", "plan", date),
    enabled: enabled && !!propertyId,
    staleTime: STALE,
    queryFn: async (): Promise<StaffMenu[]> => {
      if (!propertyId) return [];
      const { data, error } = await supabase
        .from("mess_menus")
        .select(
          "id, tenant_id, property_id, menu_date, meal, title, notes, serve_time, status, mess_menu_items(item_name, display_order), mess_headcounts(id, expected_count, actual_count)",
        )
        .eq("property_id", propertyId)
        .eq("menu_date", date)
        .order("meal");
      if (error) throw new Error(error.message);
      return (data ?? []).map((m) => ({
        ...m,
        mess_menu_items: m.mess_menu_items ?? [],
        mess_headcounts: m.mess_headcounts ?? [],
      }));
    },
  });
}

/** How many of the four standard meals are planned on each day of a week (date → 0..4). */
export function useMessWeekCoverage(scope: Scope, weekStart: string, enabled: boolean) {
  const { tenantId, propertyId } = scope;
  const weekEnd = addDaysIso(weekStart, 6);
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "mess-menus", "coverage", weekStart),
    enabled: enabled && !!propertyId,
    staleTime: STALE,
    queryFn: async (): Promise<Map<string, number>> => {
      if (!propertyId) return new Map();
      const { data, error } = await supabase
        .from("mess_menus")
        .select("menu_date, meal")
        .eq("property_id", propertyId)
        .gte("menu_date", weekStart)
        .lte("menu_date", weekEnd);
      if (error) throw new Error(error.message);
      const byDate = new Map<string, Set<string>>();
      for (const row of data ?? []) {
        if (!isMealSlot(row.meal)) continue;
        const set = byDate.get(row.menu_date) ?? new Set<string>();
        set.add(row.meal);
        byDate.set(row.menu_date, set);
      }
      return new Map([...byDate].map(([date, meals]) => [date, meals.size]));
    },
  });
}

/** Students' ratings and comments for the day's menus (with the student's name, as web). */
export function useStaffMessFeedback(scope: Scope, date: string, menuIds: readonly string[], enabled: boolean) {
  const { tenantId, propertyId } = scope;
  const ids = [...menuIds].sort();
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "mess-menus", "feedback", date, ids.join(",")),
    enabled: enabled && !!propertyId,
    staleTime: STALE,
    queryFn: async (): Promise<StaffFeedbackRow[]> => {
      if (ids.length === 0) return [];
      const { data, error } = await supabase
        .from("mess_feedback")
        .select("mess_menu_id, rating, comment, created_at, student_id, students(full_name)")
        .in("mess_menu_id", ids);
      if (error) throw new Error(error.message);
      return (data ?? []).map((f) => ({
        mess_menu_id: f.mess_menu_id,
        rating: f.rating,
        comment: f.comment,
        created_at: f.created_at,
        student_id: f.student_id,
        studentName: f.students?.full_name ?? null,
      }));
    },
  });
}

/** ACTIVE residents of the property: the headcount's default "expected" (web useStudentsInProperty total). */
export function useActiveStudentCount(scope: Scope, enabled: boolean) {
  const { tenantId, propertyId } = scope;
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "students", "active-count"),
    enabled: enabled && !!propertyId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<number> => {
      if (!propertyId) return 0;
      const { count, error } = await supabase
        .from("students")
        .select("id", { count: "exact", head: true })
        .eq("property_id", propertyId)
        .eq("status", "ACTIVE")
        .is("deleted_at", null);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });
}
