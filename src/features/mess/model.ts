/**
 * Student Mess rules: a pure port of web `src/components/student/mess/meals.ts`
 * plus the rating-window logic of `MealFeedbackCard.tsx` and the hero summary
 * of `MessHero.tsx`. No React, no Supabase, no i18n (callers translate the
 * keys), so it can be unit-checked with node and reused by the Phase 3 staff
 * mess screen.
 *
 * Business rules kept EXACTLY as web:
 * - `mess_menus.meal` ∈ BREAKFAST, LUNCH, SNACKS, DINNER, OTHER, served in that order.
 * - `serve_time` is ONE time (no end): "served" means serving has started.
 * - Feedback is for TODAY's meals only, and only once a meal has been served
 *   (serve time passed). A meal without a serve time opens for feedback when
 *   a later meal of the day is already served, never while an earlier meal is
 *   still to come, otherwise at its meal type's earliest plausible start
 *   (7:00 / 12:00 / 16:00 / 19:00; OTHER: as soon as nothing before it is pending).
 * - One rating per (meal, student) (DB unique key), 1..5 (`mess_feedback_rating_check`).
 *   Students pick 1–5 stars (mobile, 2026-12); web offers the faces Great 5,
 *   Good 4, Average 3, Poor 1. Staff buckets (`ratingFace`) use the same five
 *   labels as the student stars (Great 5 … Fair 2, Poor 1).
 * - "Today" and "now" are the PROPERTY's wall clock (plan D6).
 */
import {
  Annoyed,
  Coffee,
  ConciergeBell,
  Cookie,
  Frown,
  Laugh,
  Meh,
  Smile,
  Utensils,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react-native";

import type { StatusTone } from "@/theme/status";

/** Days of past menus the History view shows (web HISTORY_DAYS). */
export const HISTORY_DAYS = 14;
/** The week read covers today … today + WEEK_AHEAD_DAYS (view: +6, special: +1 … +7). */
export const WEEK_AHEAD_DAYS = 7;
/** Days the Week view lists (today + 6). */
export const WEEK_VIEW_DAYS = 7;
/** Ratings read (newest first): today + 14 days at ≤ 5 meals a day is well under this. */
export const FEEDBACK_LIMIT = 200;
/** Web COMMENT_MAX. */
export const FEEDBACK_COMMENT_MAX = 500;

export interface MessMenuItemLike {
  item_name: string;
  display_order: number;
}

export interface MessMenuLike {
  id: string;
  menu_date: string;
  meal: string;
  title: string | null;
  notes: string | null;
  serve_time: string | null;
  mess_menu_items?: ReadonlyArray<MessMenuItemLike> | null;
}

/** `mess_menus_meal_check`, in serving order. */
export const MEAL_ORDER = ["BREAKFAST", "LUNCH", "SNACKS", "DINNER", "OTHER"] as const;
export type MealKey = (typeof MEAL_ORDER)[number];

export interface MealVisual {
  /** Translation key under `mess.meal.*`. */
  key: MealKey;
  icon: LucideIcon;
  tone: StatusTone;
}

/**
 * Web tones: Breakfast warning, Lunch success, Snacks violet, Dinner info,
 * Other muted. There is no violet token, so Snacks uses the brand tone (as
 * the attendance OUT_PASS status does).
 */
const MEALS: Record<MealKey, MealVisual> = {
  BREAKFAST: { key: "BREAKFAST", icon: Coffee, tone: "warning" },
  LUNCH: { key: "LUNCH", icon: ConciergeBell, tone: "success" },
  SNACKS: { key: "SNACKS", icon: Cookie, tone: "brand" },
  DINNER: { key: "DINNER", icon: Utensils, tone: "info" },
  OTHER: { key: "OTHER", icon: UtensilsCrossed, tone: "neutral" },
};

export function isKnownMeal(meal: string): meal is MealKey {
  return (MEAL_ORDER as ReadonlyArray<string>).includes(meal);
}

export function mealVisual(meal: string): MealVisual {
  return isKnownMeal(meal) ? MEALS[meal] : MEALS.OTHER;
}

function mealRank(meal: string): number {
  const i = (MEAL_ORDER as ReadonlyArray<string>).indexOf(meal);
  return i === -1 ? MEAL_ORDER.length : i;
}

/** "HH:MM[:SS]" → minutes after midnight, or null when unset / unparseable. */
export function serveMinutes(t: string | null | undefined): number | null {
  if (!t) return null;
  const [h, m] = t.split(":");
  const hours = Number.parseInt(h ?? "", 10);
  const minutes = Number.parseInt(m ?? "0", 10);
  if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;
  return hours * 60 + minutes;
}

/**
 * Earliest plausible start of each meal, used ONLY to decide when a meal with
 * no serve_time may be rated (never shown as a time).
 */
const EARLIEST_SERVE_MINUTES: Partial<Record<MealKey, number>> = {
  BREAKFAST: 7 * 60,
  LUNCH: 12 * 60,
  SNACKS: 16 * 60,
  DINNER: 19 * 60,
};

export function earliestServeMinutes(meal: string): number | null {
  return isKnownMeal(meal) ? (EARLIEST_SERVE_MINUTES[meal] ?? null) : null;
}

/** Date, then meal order, then serve time. Returns a new array. */
export function sortMenus<T extends MessMenuLike>(menus: ReadonlyArray<T>): T[] {
  return [...menus].sort(
    (a, b) =>
      a.menu_date.localeCompare(b.menu_date) ||
      mealRank(a.meal) - mealRank(b.meal) ||
      (serveMinutes(a.serve_time) ?? 0) - (serveMinutes(b.serve_time) ?? 0),
  );
}

/** Newest day first; meals within a day stay in serving order (web Meal History). */
export function sortHistory<T extends MessMenuLike>(menus: ReadonlyArray<T>): T[] {
  return sortMenus(menus).sort((a, b) => b.menu_date.localeCompare(a.menu_date));
}

/** Item names in display_order (blank names dropped). */
export function menuItemNames(menu: MessMenuLike): string[] {
  return [...(menu.mess_menu_items ?? [])]
    .sort((a, b) => a.display_order - b.display_order)
    .map((i) => i.item_name.trim())
    .filter(Boolean);
}

export function menuTitle(menu: MessMenuLike): string | null {
  const t = menu.title?.trim();
  return t ? t : null;
}

export function menuNotes(menu: MessMenuLike): string | null {
  const n = menu.notes?.trim();
  return n ? n : null;
}

const IST_OFFSET_MINUTES = 330;

/** Minutes after midnight right now on the zone's wall clock (IST fallback). */
export function minutesNowInTimezone(timeZone: string | null | undefined, now: Date): number {
  const read = (zone: string) => {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
    const h = Number(parts.find((p) => p.type === "hour")?.value ?? Number.NaN);
    const m = Number(parts.find((p) => p.type === "minute")?.value ?? Number.NaN);
    if (!Number.isFinite(h) || !Number.isFinite(m)) throw new Error("bad parts");
    return (h % 24) * 60 + m;
  };
  try {
    return read(timeZone || "Asia/Kolkata");
  } catch {
    try {
      return read("Asia/Kolkata");
    } catch {
      const utc = now.getUTCHours() * 60 + now.getUTCMinutes();
      return (utc + IST_OFFSET_MINUTES) % (24 * 60);
    }
  }
}

/**
 * A serve time ("HH:MM[:SS]") as an en-IN clock time ("7:30 am").
 * The value is already the property's wall clock, so it is formatted in UTC
 * on a fixed day (no timezone shift). Null when unset.
 */
export function formatServeTime(t: string | null | undefined, locale: string): string | null {
  const minutes = serveMinutes(t);
  if (minutes === null) return null;
  const d = new Date(Date.UTC(2000, 0, 1, Math.floor(minutes / 60), minutes % 60));
  try {
    return new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(d);
  } catch {
    const h = Math.floor(minutes / 60);
    const m = String(minutes % 60).padStart(2, "0");
    return `${h % 12 === 0 ? 12 : h % 12}:${m} ${h >= 12 ? "PM" : "AM"}`;
  }
}

/** Groups (already sorted) menus by menu_date, keeping order. */
export function groupByDate<T extends MessMenuLike>(menus: ReadonlyArray<T>): Array<{ date: string; menus: T[] }> {
  const groups: Array<{ date: string; menus: T[] }> = [];
  for (const m of menus) {
    const last = groups[groups.length - 1];
    if (last && last.date === m.menu_date) last.menus.push(m);
    else groups.push({ date: m.menu_date, menus: [m] });
  }
  return groups;
}

// ─── Today's schedule ───────────────────────────────────────────────────────

export type MealStatus = "served" | "upcoming" | "later" | "unscheduled";

export interface ScheduledMeal<T extends MessMenuLike = MessMenuLike> {
  menu: T;
  status: MealStatus;
  minutes: number | null;
}

/**
 * Today's meals (serving order) with a status from serve_time vs the
 * property's current minute: "served" once the time has passed, "upcoming"
 * for the next one, "later" for the rest, "unscheduled" when no time is set.
 */
export function scheduleToday<T extends MessMenuLike>(
  menus: ReadonlyArray<T>,
  nowMinutes: number,
): ScheduledMeal<T>[] {
  const sorted = sortMenus(menus);
  const nextMinutes = sorted
    .map((m) => serveMinutes(m.serve_time))
    .filter((v): v is number => v !== null && v > nowMinutes)
    .reduce<number | null>((min, v) => (min === null || v < min ? v : min), null);
  let upcomingAssigned = false;
  return sorted.map((menu) => {
    const minutes = serveMinutes(menu.serve_time);
    let status: MealStatus;
    if (minutes === null) status = "unscheduled";
    else if (minutes <= nowMinutes) status = "served";
    else if (!upcomingAssigned && minutes === nextMinutes) {
      status = "upcoming";
      upcomingAssigned = true;
    } else status = "later";
    return { menu, status, minutes };
  });
}

/** The meal to feature (Home, Mess hero): the next one up, else an untimed one, else the last served. */
export function featuredMeal<T extends MessMenuLike>(
  schedule: ReadonlyArray<ScheduledMeal<T>>,
): { meal: ScheduledMeal<T>; isNext: boolean } | null {
  const next = schedule.find((s) => s.status === "upcoming");
  if (next) return { meal: next, isNext: true };
  const untimed = schedule.find((s) => s.status === "unscheduled");
  if (untimed) return { meal: untimed, isNext: false };
  const last = schedule[schedule.length - 1];
  return last ? { meal: last, isNext: false } : null;
}

/** "Dal, rice, roti & sabzi". */
export function joinMenuItems(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} & ${items[items.length - 1]}`;
}

function isPending(s: ScheduledMeal): boolean {
  return s.status === "upcoming" || s.status === "later";
}

/** Web `isUntimedRateable`: whether an untimed meal (at `index`) can already have been served. */
export function isUntimedRateable(schedule: ReadonlyArray<ScheduledMeal>, index: number, nowMinutes: number): boolean {
  if (schedule.slice(index + 1).some((s) => s.status === "served")) return true;
  if (schedule.slice(0, index).some(isPending)) return false;
  const opensAt = earliestServeMinutes(schedule[index]?.menu.meal ?? "");
  return opensAt === null || nowMinutes >= opensAt;
}

/**
 * Whether today's meal at `index` is inside the rating window: served (time
 * passed), or untimed and allowed by `isUntimedRateable`. Upcoming / later
 * meals never are. Ignores whether it is already rated.
 */
export function isInRatingWindow(schedule: ReadonlyArray<ScheduledMeal>, index: number, nowMinutes: number): boolean {
  const s = schedule[index];
  if (!s) return false;
  if (s.status === "served") return true;
  if (s.status === "unscheduled") return isUntimedRateable(schedule, index, nowMinutes);
  return false;
}

/** Meal ids of today that can be rated right now (in window AND not rated yet). */
export function rateableMealIds(
  schedule: ReadonlyArray<ScheduledMeal>,
  ratings: ReadonlyMap<string, number>,
  nowMinutes: number,
): Set<string> {
  const ids = new Set<string>();
  schedule.forEach((s, i) => {
    if (!ratings.has(s.menu.id) && isInRatingWindow(schedule, i, nowMinutes)) ids.add(s.menu.id);
  });
  return ids;
}

/**
 * Web `pickTarget`: the most recent served meal not yet rated; failing that,
 * the first unrated untimed meal the window allows (serving order).
 */
export function pickFeedbackTarget<T extends MessMenuLike>(
  schedule: ReadonlyArray<ScheduledMeal<T>>,
  ratings: ReadonlyMap<string, number>,
  nowMinutes: number,
): ScheduledMeal<T> | null {
  const isUnrated = (s: ScheduledMeal<T>) => !ratings.has(s.menu.id);
  const served = schedule
    .filter((s) => s.status === "served" && isUnrated(s))
    .sort((a, b) => (b.minutes ?? 0) - (a.minutes ?? 0));
  if (served[0]) return served[0];
  return (
    schedule.find(
      (s, i) => s.status === "unscheduled" && isUnrated(s) && isUntimedRateable(schedule, i, nowMinutes),
    ) ?? null
  );
}

/**
 * Web `NoTargetState`: the meals already rated today, and the next meal still
 * to rate (the next timed one, or an untimed one not open yet).
 */
export function feedbackProgress<T extends MessMenuLike>(
  schedule: ReadonlyArray<ScheduledMeal<T>>,
  ratings: ReadonlyMap<string, number>,
): { rated: ScheduledMeal<T>[]; next: ScheduledMeal<T> | null } {
  const rated = schedule.filter((s) => ratings.has(s.menu.id));
  const next =
    schedule.find((s) => !ratings.has(s.menu.id) && (s.status === "upcoming" || s.status === "unscheduled")) ?? null;
  return { rated, next };
}

// ─── Hero summary ───────────────────────────────────────────────────────────

/** Web `MessHero` pill, as data: `kind` picks the translation, meals name the meals. */
export type HeroSummary =
  | { kind: "none" }
  | { kind: "servedNext"; served: MealKey; next: MealKey }
  | { kind: "nextAt"; next: MealKey; time: string | null }
  | { kind: "allServed" }
  | { kind: "lastServed"; served: MealKey }
  | { kind: "noTimes" };

export function heroSummary(schedule: ReadonlyArray<ScheduledMeal>): HeroSummary {
  if (schedule.length === 0) return { kind: "none" };
  const lastServed = [...schedule].reverse().find((s) => s.status === "served");
  const next = schedule.find((s) => s.status === "upcoming");
  const hasUnscheduled = schedule.some((s) => s.status === "unscheduled");
  const key = (s: ScheduledMeal) => mealVisual(s.menu.meal).key;
  if (lastServed && next) return { kind: "servedNext", served: key(lastServed), next: key(next) };
  if (next) return { kind: "nextAt", next: key(next), time: next.menu.serve_time };
  if (lastServed && !hasUnscheduled) return { kind: "allServed" };
  if (lastServed) return { kind: "lastServed", served: key(lastServed) };
  return { kind: "noTimes" };
}

// ─── Week ───────────────────────────────────────────────────────────────────

/** Calendar arithmetic on "YYYY-MM-DD" (no timezone involved). */
export function addDaysIso(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map((p) => Number.parseInt(p, 10));
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days)).toISOString().slice(0, 10);
}

/** Week view: today … today + 6 (the read also holds +7 for the special). */
export function weekViewMenus<T extends MessMenuLike>(menus: ReadonlyArray<T>, today: string): T[] {
  const last = addDaysIso(today, WEEK_VIEW_DAYS - 1);
  return sortMenus(menus).filter((m) => m.menu_date >= today && m.menu_date <= last);
}

/**
 * Web "This Week's Highlight": the next menu in tomorrow … today + 7 that the
 * warden gave a title (the closest thing to a "special" the data has).
 */
export function weeklySpecial<T extends MessMenuLike>(menus: ReadonlyArray<T>, today: string): T | null {
  return sortMenus(menus).find((m) => m.menu_date > today && menuTitle(m) !== null) ?? null;
}

/** "today" / "tomorrow" / "yesterday" / null (use the weekday name). */
export function relativeDay(iso: string, today: string): "today" | "tomorrow" | "yesterday" | null {
  if (iso === today) return "today";
  if (iso === addDaysIso(today, 1)) return "tomorrow";
  if (iso === addDaysIso(today, -1)) return "yesterday";
  return null;
}

// ─── Ratings ────────────────────────────────────────────────────────────────

/** Highest star rating (DB `mess_feedback_rating_check` 1..5). */
export const RATING_MAX = 5;

/** Star count (1..5) → translation key of its caption under `mess.rating.stars.*`. */
export function starCaptionKey(rating: number): string {
  return `mess.rating.stars.${Math.max(1, Math.min(RATING_MAX, Math.round(rating)))}`;
}

export type RatingFace = "great" | "good" | "average" | "fair" | "poor";

/** Staff feedback face for a stored rating (1..5); matches the student star captions. */
export function ratingFace(rating: number): { face: RatingFace; icon: LucideIcon } {
  if (rating >= 5) return { face: "great", icon: Laugh };
  if (rating === 4) return { face: "good", icon: Smile };
  if (rating === 3) return { face: "average", icon: Meh };
  if (rating === 2) return { face: "fair", icon: Annoyed };
  return { face: "poor", icon: Frown };
}
