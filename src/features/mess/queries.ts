/**
 * Student Mess reads and the one write, ported from web
 * `src/components/student/mess/queries.ts` + `MealFeedbackCard.tsx`.
 *
 * - Reads are plain RLS reads, exactly as web does them client-side:
 *   `mm_student_read` (PUBLISHED menus of a property the student lives in,
 *   `student_mess_view` + verified KYC), `mmi_scoped` (items of a visible
 *   menu), `mf_student_read` (own ratings, same gates).
 * - The write is web's direct insert into `mess_feedback`; RLS
 *   `mf_student_insert` = `can_student_edit_mess` (own student row +
 *   `student_mess_edit` + verified KYC). No Edge Function / RPC exists or is
 *   needed: web uses the student's own JWT for it too.
 * - No mess table is in the realtime publication: freshness comes from
 *   pull-to-refresh, refetch on focus, and the minute clock below.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { AppState } from "react-native";

import { messKeys } from "@/features/mess/keys";
import {
  addDaysIso,
  FEEDBACK_LIMIT,
  HISTORY_DAYS,
  minutesNowInTimezone,
  WEEK_AHEAD_DAYS,
  type MessMenuLike,
} from "@/features/mess/model";
import type { MessFeedbackValues } from "@/schemas/mess";
import { propertyToday, usePropertyTimezone } from "@/lib/property-time";
import { useActiveTenantId } from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";

const MENU_SELECT = "id, menu_date, meal, title, notes, serve_time, mess_menu_items(item_name, display_order)";

export type MessMenu = MessMenuLike & {
  mess_menu_items: Array<{ item_name: string; display_order: number }>;
};

/**
 * The property's "today" and current minute of the day, re-evaluated every
 * minute and when the app returns to the foreground, so Served / Upcoming
 * and the date roll over without a reload (web `usePropertyClock`).
 * `isLoading` is true until the property timezone resolves.
 */
export function usePropertyClock(propertyId: string | null | undefined) {
  const tzQ = usePropertyTimezone(propertyId);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;
    // Align ticks to the minute so "served" flips on the minute it happens.
    const align = setTimeout(
      () => {
        setNow(new Date());
        interval = setInterval(() => setNow(new Date()), 60_000);
      },
      60_000 - (Date.now() % 60_000),
    );
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") setNow(new Date());
    });
    return () => {
      clearTimeout(align);
      if (interval) clearInterval(interval);
      sub.remove();
    };
  }, []);

  const tz = tzQ.data ?? null;
  return {
    tz,
    today: propertyToday(tz, now),
    nowMinutes: minutesNowInTimezone(tz, now),
    isLoading: !!propertyId && tzQ.isLoading,
    refetchTimezone: () => void tzQ.refetch(),
  };
}

type MenuRow = {
  id: string;
  menu_date: string;
  meal: string;
  title: string | null;
  notes: string | null;
  serve_time: string | null;
  mess_menu_items: Array<{ item_name: string; display_order: number }> | null;
};

function toMenus(result: { data: MenuRow[] | null; error: { message: string } | null }): MessMenu[] {
  if (result.error) throw new Error(result.error.message);
  return (result.data ?? []).map((m) => ({
    id: m.id,
    menu_date: m.menu_date,
    meal: m.meal,
    title: m.title,
    notes: m.notes,
    serve_time: m.serve_time,
    mess_menu_items: (m.mess_menu_items ?? []).map((i) => ({
      item_name: i.item_name,
      display_order: i.display_order,
    })),
  }));
}

function publishedMenus(propertyId: string) {
  return supabase.from("mess_menus").select(MENU_SELECT).eq("property_id", propertyId).eq("status", "PUBLISHED");
}

/**
 * Today's published menus. Shared by the Home card and the Mess tab (one
 * cache entry). `enabled` lets callers wait for the timezone (web does), so
 * a non-IST property never briefly reads another day.
 */
export function useTodayMenus(propertyId: string | null | undefined, today: string, enabled = true) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: messKeys.today(tenantId, propertyId, today),
    enabled: !!propertyId && enabled,
    queryFn: async (): Promise<MessMenu[]> => {
      if (!propertyId) return [];
      return toMenus(await publishedMenus(propertyId).eq("menu_date", today).order("meal"));
    },
  });
}

/** Published menus for today … today + 7 (Week view + this week's special). */
export function useWeekMenus(propertyId: string | null | undefined, today: string, enabled = true) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: messKeys.week(tenantId, propertyId, today),
    enabled: !!propertyId && enabled,
    queryFn: async (): Promise<MessMenu[]> => {
      if (!propertyId) return [];
      return toMenus(
        await publishedMenus(propertyId)
          .gte("menu_date", today)
          .lte("menu_date", addDaysIso(today, WEEK_AHEAD_DAYS))
          .order("menu_date", { ascending: true })
          .limit(100),
      );
    },
  });
}

/** Published menus of the last HISTORY_DAYS days, not today (loaded when History opens). */
export function useMenuHistory(propertyId: string | null | undefined, today: string, enabled = true) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: messKeys.history(tenantId, propertyId, today),
    enabled: !!propertyId && enabled,
    queryFn: async (): Promise<MessMenu[]> => {
      if (!propertyId) return [];
      return toMenus(
        await publishedMenus(propertyId)
          .gte("menu_date", addDaysIso(today, -HISTORY_DAYS))
          .lt("menu_date", today)
          .order("menu_date", { ascending: false })
          .limit(150),
      );
    },
  });
}

export interface MyMessRating {
  mess_menu_id: string;
  rating: number;
}

/** The student's recent ratings (self only under RLS), newest first, bounded. */
export function useMyMessFeedback(studentId: string | null | undefined, enabled = true) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: messKeys.feedback(tenantId, studentId),
    enabled: !!studentId && enabled,
    queryFn: async (): Promise<MyMessRating[]> => {
      if (!studentId) return [];
      const { data, error } = await supabase
        .from("mess_feedback")
        .select("mess_menu_id, rating")
        .eq("student_id", studentId)
        .order("created_at", { ascending: false })
          .limit(FEEDBACK_LIMIT);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

/** mess_menu_id → the student's rating. */
export function useRatingsMap(rows: readonly MyMessRating[] | undefined): ReadonlyMap<string, number> {
  return useMemo(() => new Map((rows ?? []).map((r) => [r.mess_menu_id, r.rating])), [rows]);
}

export type MessFeedbackErrorCode = "alreadyRated" | "forbidden" | "sessionExpired" | "closed" | "generic";

export class MessFeedbackError extends Error {
  readonly code: MessFeedbackErrorCode;
  constructor(code: MessFeedbackErrorCode, message: string) {
    super(message);
    this.name = "MessFeedbackError";
    this.code = code;
  }
}

function toFeedbackError(error: { code?: string; message: string }): MessFeedbackError {
  // UNIQUE (mess_menu_id, student_id): already rated (e.g. on the web or another device).
  if (error.code === "23505") return new MessFeedbackError("alreadyRated", error.message);
  // RLS mf_student_insert: mess edit switched off, KYC no longer verified, or not this student.
  if (error.code === "42501") return new MessFeedbackError("forbidden", error.message);
  if (error.code === "PGRST301" || /jwt/i.test(error.message)) {
    return new MessFeedbackError("sessionExpired", error.message);
  }
  return new MessFeedbackError("generic", error.message);
}

export interface MessFeedbackStudent {
  id: string;
  tenant_id: string;
  property_id: string;
}

/**
 * Sends one rating (web `FeedbackForm` insert). Never optimistic: the
 * mutation stays pending until the ratings have been re-read, so the card
 * moves on to the next meal before Submit can be pressed again.
 */
export function useSubmitMessFeedback(student: MessFeedbackStudent | null | undefined) {
  const qc = useQueryClient();
  const tenantId = useActiveTenantId();
  const studentId = student?.id ?? null;
  return useMutation({
    mutationFn: async (values: MessFeedbackValues) => {
      if (!student) throw new MessFeedbackError("generic", "Student record missing");
      const { error } = await supabase.from("mess_feedback").insert({
        tenant_id: student.tenant_id,
        property_id: student.property_id,
        mess_menu_id: values.mess_menu_id,
        student_id: student.id,
        rating: values.rating,
        comment: values.comment,
      });
      if (error) throw toFeedbackError(error);
    },
    onSettled: () => qc.invalidateQueries({ queryKey: messKeys.feedback(tenantId, studentId) }),
  });
}

/** Translation key for a feedback write error. */
export function messFeedbackErrorKey(error: unknown): string {
  const code: MessFeedbackErrorCode = error instanceof MessFeedbackError ? error.code : "generic";
  return `mess.feedback.errors.${code}`;
}
