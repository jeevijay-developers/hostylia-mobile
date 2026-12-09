/**
 * Staff Mess rules: a pure port of web src/components/warden/mess/mess-data.ts
 * (+ the headcount and feedback rules of MealSlotCard / MenuFeedbackSheet /
 * MessKpiRow). No React, no Supabase, no i18n.
 *
 * Kept EXACTLY as web:
 * - A day is planned around four slots (BREAKFAST, LUNCH, SNACKS, DINNER), one
 *   `mess_menus` row per (property, menu_date, meal) (DB unique key). OTHER
 *   menus have no slot and are listed after the four meals.
 * - A new menu is published straight away (status PUBLISHED); the planner
 *   lists every status and labels non-published ones by their status.
 * - Once a student rated a menu it is locked: no edit, no item change and no
 *   delete (DB triggers trg_block_mess_menu_edit_with_feedback /
 *   trg_block_mess_menu_items_change_with_feedback; delete cascades into the
 *   items, which the item trigger rejects; Phase 0 fix #10).
 * - Headcount: expected defaults to the property's ACTIVE students, served is
 *   optional, skipped = max(0, expected − served) once served is recorded.
 * - Week = Monday … Sunday of the selected day (calendar math, no zone).
 * - Rating buckets are the four student faces (5, 4, 3, 1; an old 2 = Poor);
 *   tone: ≥ 4 success, 3 warning, else danger.
 */
import { addDaysIso, isKnownMeal, ratingFace, sortMenus, type MealKey, type RatingFace } from "@/features/mess/model";
import type { StatusTone } from "@/theme/status";

export const MEAL_SLOTS = ["BREAKFAST", "LUNCH", "SNACKS", "DINNER"] as const;
export type MealSlot = (typeof MEAL_SLOTS)[number];
/** Every meal value the form can hold (mess_menus_meal_check, incl. OTHER). */
export type MealValue = MealKey;

export function isMealSlot(meal: string): meal is MealSlot {
  return (MEAL_SLOTS as ReadonlyArray<string>).includes(meal);
}

export function toMealValue(meal: string): MealValue {
  return isKnownMeal(meal) ? meal : "OTHER";
}

export interface StaffMenuItem {
  item_name: string;
  display_order: number;
}

export interface StaffMenuHeadcount {
  id: string;
  expected_count: number;
  actual_count: number | null;
}

export interface StaffMenu {
  id: string;
  tenant_id: string;
  property_id: string;
  menu_date: string;
  meal: string;
  title: string | null;
  notes: string | null;
  serve_time: string | null;
  status: string;
  mess_menu_items: StaffMenuItem[];
  mess_headcounts: StaffMenuHeadcount[];
}

export interface StaffFeedbackRow {
  mess_menu_id: string;
  rating: number;
  comment: string | null;
  created_at: string;
  student_id: string;
  studentName: string | null;
}

/** Item names in display order, one per line (the form's textarea format). */
export function itemsToText(items: ReadonlyArray<StaffMenuItem> | undefined): string {
  return [...(items ?? [])]
    .sort((a, b) => a.display_order - b.display_order)
    .map((i) => i.item_name)
    .join("\n");
}

/** The textarea's non-empty, trimmed lines. */
export function parseItems(text: string): string[] {
  return text
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Monday of the week containing `iso` ("YYYY-MM-DD", pure calendar math). */
export function weekStartIso(iso: string): string {
  const [y, m, d] = iso.split("-").map((p) => Number.parseInt(p, 10));
  const day = new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).getUTCDay();
  return addDaysIso(iso, -((day + 6) % 7));
}

/** The seven day keys of the week starting `start`. */
export function weekDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDaysIso(start, i));
}

/** Average rating to one decimal ("4.2"), or null with no feedback. */
export function averageRating(ratings: ReadonlyArray<{ rating: number }>): string | null {
  if (ratings.length === 0) return null;
  return (ratings.reduce((s, f) => s + f.rating, 0) / ratings.length).toFixed(1);
}

export function ratingTone(rating: number): StatusTone {
  if (rating >= 4) return "success";
  if (rating === 3) return "warning";
  return "danger";
}

/** The four student faces with how many ratings fall on each (web MenuFeedbackSheet buckets). */
export function ratingBuckets(feedback: ReadonlyArray<{ rating: number }>): Array<{
  rating: number;
  face: RatingFace;
  count: number;
}> {
  return [5, 4, 3, 1].map((rating) => {
    const face = ratingFace(rating).face;
    return { rating, face, count: feedback.filter((f) => ratingFace(f.rating).face === face).length };
  });
}

/** Newest first (web). */
export function sortFeedback<T extends { created_at: string }>(feedback: ReadonlyArray<T>): T[] {
  return [...feedback].sort((a, b) => b.created_at.localeCompare(a.created_at));
}

/** Expected / served / skipped of one menu (web PlannedMealCard). */
export function headcountStats(
  headcount: StaffMenuHeadcount | undefined,
  activeStudentCount: number,
): { expected: number; served: number | null; skipped: number | null } {
  const expected = headcount?.expected_count ?? activeStudentCount;
  const served = headcount?.actual_count ?? null;
  const skipped =
    headcount && headcount.actual_count !== null
      ? Math.max(0, (headcount.expected_count ?? 0) - headcount.actual_count)
      : null;
  return { expected, served, skipped };
}

/** Web HeadcountEditor: `parseInt || 0`, clamped at 0; blank served = not recorded. */
export function parseHeadcount(expected: string, served: string): { expectedCount: number; actualCount: number | null } {
  const toCount = (v: string) => Math.max(0, Number.parseInt(v, 10) || 0);
  return { expectedCount: toCount(expected), actualCount: served.trim() === "" ? null : toCount(served) };
}

/** The selected day's numbers (web MessKpiRow). */
export function daySummary(
  menus: ReadonlyArray<StaffMenu> | undefined,
  coverage: ReadonlyMap<string, number> | undefined,
  feedback: ReadonlyArray<{ rating: number }> | undefined,
): {
  planned: number;
  weekPlanned: number;
  hasServed: boolean;
  served: number;
  expected: number;
  average: string | null;
  ratings: number;
} {
  const planned = new Set((menus ?? []).map((m) => m.meal).filter(isMealSlot)).size;
  const weekPlanned = [...(coverage?.values() ?? [])].reduce((s, n) => s + n, 0);
  const headcounts = (menus ?? []).flatMap((m) => m.mess_headcounts.slice(0, 1));
  return {
    planned,
    weekPlanned,
    hasServed: headcounts.some((h) => h.actual_count !== null),
    served: headcounts.reduce((s, h) => s + (h.actual_count ?? 0), 0),
    expected: headcounts.reduce((s, h) => s + (h.expected_count ?? 0), 0),
    average: averageRating(feedback ?? []),
    ratings: (feedback ?? []).length,
  };
}

/** The four slots of a day, then the OTHER menus in serving order. */
export function dayPlan(menus: ReadonlyArray<StaffMenu>): Array<
  { kind: "planned"; key: string; menu: StaffMenu } | { kind: "empty"; key: string; meal: MealSlot }
> {
  const rows: Array<{ kind: "planned"; key: string; menu: StaffMenu } | { kind: "empty"; key: string; meal: MealSlot }> =
    [];
  for (const meal of MEAL_SLOTS) {
    const menu = menus.find((m) => m.meal === meal);
    rows.push(menu ? { kind: "planned", key: menu.id, menu } : { kind: "empty", key: `empty-${meal}`, meal });
  }
  for (const menu of sortMenus(menus.filter((m) => !isMealSlot(m.meal)))) {
    rows.push({ kind: "planned", key: menu.id, menu });
  }
  return rows;
}

/** Translated message key for a failed menu / headcount write. */
export function messErrorKey(e: unknown, fallback: string): string {
  const code = e && typeof e === "object" && "code" in e && typeof e.code === "string" ? e.code : null;
  const message = e instanceof Error ? e.message : e && typeof e === "object" && "message" in e ? String(e.message) : "";
  if (message.startsWith("staffMess.errors.")) return message;
  if (code === "23505") return "staffMess.errors.duplicate";
  if (code === "23514" || /already submitted feedback/i.test(message)) return "staffMess.errors.locked";
  if (code === "42501" || /row-level security/i.test(message)) return "staffMess.errors.forbidden";
  return fallback;
}
