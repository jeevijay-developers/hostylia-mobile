/**
 * Staff roster rules: a pure port of web src/lib/property-staff.ts (the read
 * side) and the staff display helpers (staff-display.tsx, StaffDetailsSheet).
 *
 * The roster is `property_staff`: job designations (Warden, Caretaker,
 * Security, …), not logins; a row may link to a Warden / Accountant login via
 * `user_id`. A warden reads the roster of their property
 * (warden_can_read_property) and nothing more; adding, editing, attendance
 * marking and leave stay with the Hostel Admin on web (V2-PLAN §9).
 */
import {
  CalendarClock,
  CircleCheck,
  CircleMinus,
  CircleX,
  type LucideIcon,
} from "lucide-react-native";

import { shiftDateKey } from "@/lib/property-time";
import type { StatusTone } from "@/theme/status";

export const STAFF_DESIGNATIONS = [
  "WARDEN",
  "ACCOUNTANT",
  "CARETAKER",
  "SECURITY",
  "HOUSEKEEPING",
  "MESS_MANAGER",
  "MAINTENANCE",
  "OTHER",
] as const;
export type StaffDesignation = (typeof STAFF_DESIGNATIONS)[number];

export const STAFF_STATUSES = ["ACTIVE", "ON_LEAVE", "INACTIVE"] as const;
export type StaffStatus = (typeof STAFF_STATUSES)[number];

export const STAFF_ATTENDANCE_STATUSES = ["PRESENT", "ABSENT", "ON_LEAVE"] as const;
export type StaffAttendanceStatus = (typeof STAFF_ATTENDANCE_STATUSES)[number];

/** Web STAFF_PAGE is 10 on a desktop table; a phone list pages 20 at a time. */
export const STAFF_PAGE_SIZE = 20;

export function asDesignation(v: string): StaffDesignation {
  return (STAFF_DESIGNATIONS as readonly string[]).includes(v) ? (v as StaffDesignation) : "OTHER";
}
export function asStaffStatus(v: string): StaffStatus {
  return (STAFF_STATUSES as readonly string[]).includes(v) ? (v as StaffStatus) : "INACTIVE";
}
export function asAttendanceStatus(v: string): StaffAttendanceStatus | null {
  return (STAFF_ATTENDANCE_STATUSES as readonly string[]).includes(v) ? (v as StaffAttendanceStatus) : null;
}

export interface RosterStaff {
  id: string;
  user_id: string | null;
  full_name: string;
  phone: string | null;
  email: string | null;
  designation: StaffDesignation;
  block_id: string | null;
  work_area: string | null;
  shift_name: string | null;
  shift_start: string | null;
  shift_end: string | null;
  status: StaffStatus;
  joined_on: string | null;
  notes: string | null;
}

export interface StaffSummary {
  /** Every live roster row (a property has tens of staff; capped at 1000 as web). */
  staff: RosterStaff[];
  /** Today's (property-local) attendance marks by staff id. */
  today: Map<string, StaffAttendanceStatus>;
}

export type StaffStatusFilter = StaffStatus | "ALL";
export type StaffDesignationFilter = StaffDesignation | "ALL";

/**
 * Web effectiveStaffStatus: Inactive stays Inactive; roster status On leave,
 * or an On leave mark today, is On leave; everyone else is Active.
 */
export function effectiveStaffStatus(s: Pick<RosterStaff, "status">, todayMark: StaffAttendanceStatus | undefined): StaffStatus {
  if (s.status === "INACTIVE") return "INACTIVE";
  if (s.status === "ON_LEAVE" || todayMark === "ON_LEAVE") return "ON_LEAVE";
  return "ACTIVE";
}

export interface StaffKpis {
  total: number;
  active: number;
  onDutyToday: number;
  onLeave: number;
}

/** Web staffKpis: Total, Active, On duty today (PRESENT today), On leave. */
export function staffKpis(summary: StaffSummary): StaffKpis {
  let active = 0;
  let onDutyToday = 0;
  let onLeave = 0;
  for (const s of summary.staff) {
    const mark = summary.today.get(s.id);
    const status = effectiveStaffStatus(s, mark);
    if (status === "ACTIVE") active += 1;
    else if (status === "ON_LEAVE") onLeave += 1;
    if (mark === "PRESENT") onDutyToday += 1;
  }
  return { total: summary.staff.length, active, onDutyToday, onLeave };
}

/** Web staffOnLeaveToday: ids with an On leave mark today, sorted (stable keys). */
export function staffOnLeaveToday(summary: StaffSummary): string[] {
  const ids: string[] = [];
  for (const [id, mark] of summary.today) if (mark === "ON_LEAVE") ids.push(id);
  return ids.sort();
}

export function designationCounts(staff: readonly RosterStaff[]): Partial<Record<StaffDesignation, number>> {
  const out: Partial<Record<StaffDesignation, number>> = {};
  for (const s of staff) out[s.designation] = (out[s.designation] ?? 0) + 1;
  return out;
}

/** "08:30:00" → minutes past midnight for the formatter, or null. */
function timeParts(t: string): { h: number; m: number } | null {
  const [h, m] = t.split(":").map(Number);
  if (h === undefined || m === undefined || !Number.isFinite(h) || !Number.isFinite(m)) return null;
  return { h, m };
}

/** "08:00:00" → a locale time ("8:00 am"), via a fixed UTC date so no zone shifts it. */
export function formatShiftTime(t: string, formatTime: (d: Date) => string): string {
  const p = timeParts(t);
  if (!p) return t;
  return formatTime(new Date(Date.UTC(2000, 0, 1, p.h, p.m)));
}

/** Web shiftLabel: "Day (8 AM – 4 PM)", "8 AM – 4 PM", the shift name, or null. */
export function shiftLabel(
  s: Pick<RosterStaff, "shift_name" | "shift_start" | "shift_end">,
  formatTime: (d: Date) => string,
): string | null {
  const times =
    s.shift_start && s.shift_end
      ? `${formatShiftTime(s.shift_start, formatTime)} – ${formatShiftTime(s.shift_end, formatTime)}`
      : null;
  if (s.shift_name && times) return `${s.shift_name} (${times})`;
  return s.shift_name ?? times;
}

/** Web formatStaffPhone: "+91 98290 11234" for Indian mobiles; anything else as stored. */
export function formatStaffPhone(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  const local = digits.length === 12 && digits.startsWith("91") ? digits.slice(2) : digits;
  return local.length === 10 ? `+91 ${local.slice(0, 5)} ${local.slice(5)}` : phone;
}

/** Last day of the month of `iso` ("2026-02-10" → "2026-02-28"). */
export function monthEnd(iso: string): string {
  const [y, m] = iso.split("-").map(Number);
  if (y === undefined || m === undefined) return iso;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${iso.slice(0, 7)}-${String(last).padStart(2, "0")}`;
}

/** "YYYY-MM" ± n months. */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  if (y === undefined || m === undefined) return month;
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** Every "YYYY-MM-DD" from `from` to `to` (inclusive). */
export function daysOf(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = shiftDateKey(d, 1)) out.push(d);
  return out;
}

export interface StaffLeaveRange {
  key: string;
  staffId: string;
  from: string;
  to: string;
  note: string | null;
}

/** Web useStaffLeaves: consecutive ON_LEAVE days per person merged into ranges (rows sorted by staff, date). */
export function mergeLeaveRanges(
  rows: ReadonlyArray<{ staff_id: string; attendance_date: string; note: string | null }>,
): StaffLeaveRange[] {
  const ranges: StaffLeaveRange[] = [];
  for (const r of rows) {
    const last = ranges.at(-1);
    if (last && last.staffId === r.staff_id && shiftDateKey(last.to, 1) === r.attendance_date) {
      last.to = r.attendance_date;
    } else {
      ranges.push({ key: `${r.staff_id}:${r.attendance_date}`, staffId: r.staff_id, from: r.attendance_date, to: r.attendance_date, note: r.note });
    }
  }
  return ranges.sort((a, b) => a.from.localeCompare(b.from));
}

export const STAFF_STATUS_VISUAL: Readonly<Record<StaffStatus, { tone: StatusTone; icon: LucideIcon }>> = {
  ACTIVE: { tone: "success", icon: CircleCheck },
  ON_LEAVE: { tone: "warning", icon: CalendarClock },
  INACTIVE: { tone: "neutral", icon: CircleMinus },
};

export const STAFF_DAY_VISUAL: Readonly<Record<StaffAttendanceStatus, { tone: StatusTone; icon: LucideIcon }>> = {
  PRESENT: { tone: "success", icon: CircleCheck },
  ABSENT: { tone: "danger", icon: CircleX },
  ON_LEAVE: { tone: "warning", icon: CalendarClock },
};

/** PostgREST or()/ilike treats , ( ) * % \ specially: keep them out of the search term. */
export function rosterSearchTerm(q: string): string {
  return q.replace(/[,()*%\\]/g, " ").trim();
}
