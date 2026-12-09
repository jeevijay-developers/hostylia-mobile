/**
 * Property overview rules (web src/lib/property-overview.functions.ts and
 * components/hostel/overview/*), pure:
 *
 * - Residents = ACTIVE students. Occupancy = occupied / (occupied + vacant)
 *   (Math.round, as web), vacant % = 100 − occupancy % so the two add up.
 * - A stay is an allocation that went live: ACTIVE, NOTICE_GIVEN,
 *   MOVE_OUT_INSPECTION or CLOSED. Students per block = live stays by block.
 * - Student trend: students staying on each day, rebuilt from stays (a stay
 *   counts from its start date until it ended: actual end date, or the day it
 *   was closed); 12 months is sampled weekly. The last point is today.
 * - Month windows use the PROPERTY clock (plan D6); web uses IST, which is the
 *   same for every Indian property.
 */
import { propertyDateKey, shiftDateKey } from "@/lib/property-time";

export const LIVE_STAY = ["ACTIVE", "NOTICE_GIVEN", "MOVE_OUT_INSPECTION"] as const;
export const ANY_STAY = [...LIVE_STAY, "CLOSED"] as const;

/** Rows a phone may read for one overview (web MAX_ROWS); above it → web. */
export const OVERVIEW_ROW_LIMIT = 20_000;

export const STUDENT_TREND_RANGES = ["30d", "90d", "12m"] as const;
export type StudentTrendRange = (typeof STUDENT_TREND_RANGES)[number];

export interface StudentTrendPoint {
  /** "YYYY-MM-DD" on the property clock. */
  date: string;
  students: number;
}

export interface BlockStudents {
  /** Block id, or "none" for stays without a block. */
  id: string;
  name: string | null;
  students: number;
}

export interface GenderSplit {
  boys: number;
  girls: number;
  others: number;
  notSpecified: number;
}

export interface PropertyOverviewStats {
  beds: { total: number; occupied: number; vacant: number; occupancyPct: number; vacantPct: number };
  blocksCount: number;
  residents: number;
  newThisMonth: number;
  movedOutThisMonth: number;
  leavingThisMonth: number;
  blockwise: BlockStudents[];
  gender: GenderSplit;
}

/** First day of this property month and of the next one ("YYYY-MM-DD"). */
export function monthKeys(todayKey: string): { start: string; next: string } {
  const [y, m] = todayKey.split("-").map(Number);
  if (y === undefined || m === undefined || !Number.isFinite(y) || !Number.isFinite(m)) return { start: todayKey, next: todayKey };
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  return { start: `${y}-${String(m).padStart(2, "0")}-01`, next: `${ny}-${String(nm).padStart(2, "0")}-01` };
}

/** Web occupancy: Math.round of occupied / (occupied + vacant); vacant % completes 100. */
export function bedShares(occupied: number, vacant: number): { occupancyPct: number; vacantPct: number } {
  const occupiable = occupied + vacant;
  const occupancyPct = occupiable > 0 ? Math.round((occupied / occupiable) * 100) : 0;
  return { occupancyPct, vacantPct: occupiable > 0 ? 100 - occupancyPct : 0 };
}

/** Web blockwise: every block in display order with its live stays, plus "none" when needed. */
export function blockwiseStudents(
  blocks: ReadonlyArray<{ id: string; name: string }>,
  liveStays: ReadonlyArray<{ block_id: string | null }>,
): BlockStudents[] {
  const perBlock = new Map<string | null, number>();
  for (const s of liveStays) perBlock.set(s.block_id, (perBlock.get(s.block_id) ?? 0) + 1);
  const out: BlockStudents[] = blocks.map((b) => ({ id: b.id, name: b.name, students: perBlock.get(b.id) ?? 0 }));
  const unblocked = perBlock.get(null) ?? 0;
  if (unblocked > 0 || out.length === 0) out.push({ id: "none", name: null, students: unblocked });
  return out;
}

/** Web gender buckets (MALE / FEMALE / anything else / empty). */
export function genderSplit(rows: ReadonlyArray<{ gender: string | null }>): GenderSplit {
  const g: GenderSplit = { boys: 0, girls: 0, others: 0, notSpecified: 0 };
  for (const r of rows) {
    const v = (r.gender ?? "").trim().toUpperCase();
    if (v === "MALE") g.boys += 1;
    else if (v === "FEMALE") g.girls += 1;
    else if (v) g.others += 1;
    else g.notSpecified += 1;
  }
  return g;
}

export interface StayRow {
  start_date: string;
  actual_end_date: string | null;
  closed_at: string | null;
  status: string;
}

/** Days in the window and the sampling step (web: 30 / 90 daily, 12 months weekly). */
export function trendWindow(range: StudentTrendRange): { days: number; step: number } {
  if (range === "30d") return { days: 30, step: 1 };
  if (range === "90d") return { days: 90, step: 1 };
  return { days: 365, step: 7 };
}

/** First date of the window (the read filter: stays that ended before it are skipped). */
export function trendFirstDate(range: StudentTrendRange, todayKey: string): string {
  return shiftDateKey(todayKey, -(trendWindow(range).days - 1));
}

/**
 * Web getPropertyStudentTrend: walk back from today so the last point is
 * today; a joining day counts as present, the leaving day as gone.
 */
export function studentTrend(stays: readonly StayRow[], range: StudentTrendRange, todayKey: string, tz: string): StudentTrendPoint[] {
  const { days, step } = trendWindow(range);
  const ranges = stays.map((s) => {
    const ended = s.actual_end_date
      ? s.actual_end_date.slice(0, 10)
      : s.status === "CLOSED" && s.closed_at
        ? propertyDateKey(s.closed_at, tz)
        : null;
    return { from: s.start_date.slice(0, 10), until: ended };
  });
  const points: StudentTrendPoint[] = [];
  for (let offset = 0; offset < days; offset += step) {
    const date = shiftDateKey(todayKey, -offset);
    let students = 0;
    for (const r of ranges) {
      if (r.from <= date && (r.until === null || r.until > date)) students += 1;
    }
    points.push({ date, students });
  }
  return points.reverse();
}

/** Change across the window (last − first), or null with fewer than two points. */
export function trendDelta(points: readonly StudentTrendPoint[]): number | null {
  const first = points[0];
  const last = points[points.length - 1];
  return first && last && points.length > 1 ? last.students - first.students : null;
}

/** "City, State" without the "TBD" placeholder (web cleanPlace). */
export function placeOf(city: string | null | undefined, state: string | null | undefined): string {
  const clean = (v: string | null | undefined) => (v && v.trim() && v !== "TBD" ? v.trim() : "");
  return [clean(city), clean(state)].filter(Boolean).join(", ");
}
