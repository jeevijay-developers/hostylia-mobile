/**
 * Attendance display rules (pure, no React). Ported from web
 * src/components/parent/attendance/attendance-format.ts and queries.ts, so the
 * Phase 5 parent screen can reuse it.
 *
 * Statuses mirror the `attendance_status_check` constraint:
 *   PRESENT | ABSENT | LATE | ON_LEAVE | OUT_PASS | NOT_MARKED
 * Sessions mirror `attendance_session_check`: DAILY | MORNING | EVENING.
 * Months are "YYYY-MM" on the PROPERTY's calendar (plan D6), never UTC.
 */
import {
  Briefcase,
  CircleCheck,
  CircleDashed,
  CircleHelp,
  CircleX,
  Clock,
  DoorOpen,
  type LucideIcon,
} from "lucide-react-native";

import { propertyToday } from "@/lib/property-time";
import type { StatusTone } from "@/theme/status";

export const ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "LATE", "ON_LEAVE", "OUT_PASS", "NOT_MARKED"] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export type AttendanceVisual = {
  tone: StatusTone;
  icon: LucideIcon;
  /** i18n key of the label (design.status.*). */
  labelKey: string;
};

/**
 * Colour + icon per status (web STATUS_META). Out on pass uses the brand tone
 * (web: violet, which the mobile palette has no token for) so it never looks
 * like On leave (info).
 */
const VISUALS: Record<AttendanceStatus, AttendanceVisual> = {
  PRESENT: { tone: "success", icon: CircleCheck, labelKey: "design.status.present" },
  ABSENT: { tone: "danger", icon: CircleX, labelKey: "design.status.absent" },
  LATE: { tone: "warning", icon: Clock, labelKey: "design.status.late" },
  ON_LEAVE: { tone: "info", icon: Briefcase, labelKey: "design.status.on_leave" },
  OUT_PASS: { tone: "brand", icon: DoorOpen, labelKey: "design.status.out_pass" },
  NOT_MARKED: { tone: "neutral", icon: CircleDashed, labelKey: "design.status.not_marked" },
};

const UNKNOWN_VISUAL: AttendanceVisual = { tone: "neutral", icon: CircleHelp, labelKey: "attendance.status.unknown" };

export function isAttendanceStatus(value: string): value is AttendanceStatus {
  return (ATTENDANCE_STATUSES as readonly string[]).includes(value);
}

export function attendanceVisual(status: string): AttendanceVisual {
  return isAttendanceStatus(status) ? VISUALS[status] : UNKNOWN_VISUAL;
}

/** Statuses where the warden records a reason (web REASON_STATUSES). */
export const REASON_STATUSES: ReadonlySet<string> = new Set(["ABSENT", "ON_LEAVE", "LATE"]);

/** Legend order (the calendar shows every state, colour + icon). */
export const LEGEND_STATUSES: readonly AttendanceStatus[] = [
  "PRESENT",
  "LATE",
  "ABSENT",
  "ON_LEAVE",
  "OUT_PASS",
  "NOT_MARKED",
];

/**
 * When a day has several sessions (MORNING + EVENING), the calendar cell shows
 * the one that needs attention most.
 */
const DAY_PRIORITY: Record<AttendanceStatus, number> = {
  ABSENT: 6,
  LATE: 5,
  OUT_PASS: 4,
  ON_LEAVE: 3,
  PRESENT: 2,
  NOT_MARKED: 1,
};

export function sessionKey(session: string): string | null {
  if (session === "DAILY" || session === "MORNING" || session === "EVENING") {
    return `attendance.session.${session}`;
  }
  return null;
}

export type AttendanceRecord = {
  id: string;
  attendance_date: string;
  session: string;
  status: string;
  notes: string | null;
};

export type AttendanceDay = {
  date: string;
  /** The status shown on the calendar cell. */
  status: AttendanceStatus | null;
  records: AttendanceRecord[];
};

/** Records grouped by calendar day (sessions in DAILY / MORNING / EVENING order). */
export function groupByDay(records: readonly AttendanceRecord[]): Map<string, AttendanceDay> {
  const order: Record<string, number> = { DAILY: 0, MORNING: 1, EVENING: 2 };
  const days = new Map<string, AttendanceDay>();
  for (const r of records) {
    const day = days.get(r.attendance_date) ?? { date: r.attendance_date, status: null, records: [] };
    day.records.push(r);
    if (isAttendanceStatus(r.status) && (day.status === null || DAY_PRIORITY[r.status] > DAY_PRIORITY[day.status])) {
      day.status = r.status;
    }
    days.set(r.attendance_date, day);
  }
  for (const day of days.values()) {
    day.records.sort((a, b) => (order[a.session] ?? 9) - (order[b.session] ?? 9));
  }
  return days;
}

// ─── Months ─────────────────────────────────────────────────────────────────

const MONTH = /^(\d{4})-(\d{2})$/;

/** The property's current month, "YYYY-MM". */
export function currentMonth(tz?: string | null, now: Date = new Date()): string {
  return propertyToday(tz, now).slice(0, 7);
}

export function isValidMonth(value: string | null | undefined): value is string {
  if (!value) return false;
  const m = MONTH.exec(value);
  return !!m && Number(m[2]) >= 1 && Number(m[2]) <= 12;
}

export function shiftMonth(month: string, delta: number): string {
  const m = MONTH.exec(month);
  if (!m) return month;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** First and last calendar day of the month as "YYYY-MM-DD". */
export function monthBounds(month: string): { start: string; end: string; days: number } {
  const m = MONTH.exec(month);
  const y = m ? Number(m[1]) : 1970;
  const mo = m ? Number(m[2]) : 1;
  const days = new Date(Date.UTC(y, mo, 0)).getUTCDate();
  return { start: `${month}-01`, end: `${month}-${String(days).padStart(2, "0")}`, days };
}

/**
 * The month as calendar weeks starting on Monday: each cell is a
 * "YYYY-MM-DD" key or null (padding before the 1st / after the last day).
 */
export function monthGrid(month: string): Array<Array<string | null>> {
  const { days } = monthBounds(month);
  const m = MONTH.exec(month);
  const first = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, 1)) : new Date(0);
  const lead = (first.getUTCDay() + 6) % 7;
  const cells: Array<string | null> = Array.from({ length: lead }, () => null);
  for (let d = 1; d <= days; d += 1) cells.push(`${month}-${String(d).padStart(2, "0")}`);
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks: Array<Array<string | null>> = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** Narrow weekday names, Monday first, in the app locale. */
export function weekdayLabels(locale: string): Array<{ narrow: string; long: string }> {
  // 2024-01-01 was a Monday.
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(Date.UTC(2024, 0, 1 + i, 12));
    return {
      narrow: new Intl.DateTimeFormat(locale, { weekday: "narrow", timeZone: "UTC" }).format(d),
      long: new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: "UTC" }).format(d),
    };
  });
}

// ─── Monthly summary (v_attendance_monthly_summary) ─────────────────────────

export type AttendanceSummaryRow = {
  present_days: number | null;
  absent_days: number | null;
  late_days: number | null;
  leave_days: number | null;
  out_pass_days: number | null;
  marked_days: number | null;
  attendance_pct: number | null;
};

export type AttendanceMonthSummary = {
  presentDays: number;
  absentDays: number;
  lateDays: number;
  leaveDays: number;
  outPassDays: number;
  markedDays: number;
  /** (Present + Late) / (Present + Late + Absent), 2 dp; null when none of those were marked. */
  attendancePct: number | null;
};

/**
 * The view groups by property/block too, so a student who moved block
 * mid-month has several rows: summed, and the % recomputed with the view's
 * own formula (web parent `useAttendanceMonthSummary`). One row keeps the
 * view's value as-is.
 */
export function mergeSummaryRows(rows: readonly AttendanceSummaryRow[]): AttendanceMonthSummary | null {
  if (rows.length === 0) return null;
  const sum = (pick: (r: AttendanceSummaryRow) => number | null) =>
    rows.reduce((total, r) => total + (Number(pick(r)) || 0), 0);
  const presentDays = sum((r) => r.present_days);
  const absentDays = sum((r) => r.absent_days);
  const lateDays = sum((r) => r.late_days);
  const counted = presentDays + lateDays + absentDays;
  const single = rows.length === 1 ? rows[0] : undefined;
  const singlePct = single?.attendance_pct;
  const attendancePct =
    single !== undefined
      ? singlePct === null || singlePct === undefined
        ? null
        : Number(singlePct)
      : counted === 0
        ? null
        : Math.round(((presentDays + lateDays) * 10000) / counted) / 100;
  return {
    presentDays,
    absentDays,
    lateDays,
    leaveDays: sum((r) => r.leave_days),
    outPassDays: sum((r) => r.out_pass_days),
    markedDays: sum((r) => r.marked_days),
    attendancePct,
  };
}

/** "92.5" → "92.5%", whole numbers without decimals. */
export function formatPct(pct: number, locale: string): string {
  return `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(pct)}%`;
}
