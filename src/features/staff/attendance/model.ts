/**
 * Staff attendance rules (pure). Port of the web Attendance workspace
 * (src/lib/attendance-day.functions.ts dayStatuses, attendance-access.ts,
 * attendance-status.ts, AttendanceRosterCard / MarkAttendanceDialog):
 *
 * - One status per student per property-local day, by precedence:
 *   APPROVED leave covering the day → ON_LEAVE (locked), out on a gate pass
 *   (fn_students_on_out_pass) → OUT_PASS (locked), the day's saved mark (the
 *   DAILY row, else the latest-marked one) → its status, else NOT_MARKED.
 * - Only PRESENT / ABSENT / LATE are marked by hand; ABSENT and LATE need a
 *   remark (web bulkAttendanceSchema). ON_LEAVE comes only from an approved
 *   leave request, OUT_PASS only from gate records: never selectable, never sent.
 * - Marking is only possible for TODAY (web markDisabledReason); saved marks of
 *   any day can still be cleared (attendance DELETE policy).
 * - Roster = ACTIVE, non-deleted students of the property with their current
 *   stay, narrowed to the blocks the caller may view attendance for.
 * - Block scope: the SQL checkers can_{view,create,edit,delete}_attendance per
 *   block (AttendanceScope). A property-wide grant writes block_id = null; a
 *   block-scoped one writes the student's block (web writesWithBlock). An upsert
 *   over an existing mark also needs UPDATE rights on the mark's own block.
 */
import { CircleCheck, CircleDashed, CircleX, Clock, DoorOpen, TreePalm, type LucideIcon } from "lucide-react-native";

import type { StatusTone } from "@/theme/status";

import type { StaffRole } from "../staff-scope";

// ─── Statuses ───────────────────────────────────────────────────────────────

export type DayStatus = "PRESENT" | "ABSENT" | "LATE" | "ON_LEAVE" | "OUT_PASS" | "NOT_MARKED";
export type MarkableStatus = "PRESENT" | "ABSENT" | "LATE";

/** Web TODAY_STATUS_ORDER (summary chips and the status filter). */
export const DAY_STATUS_ORDER: readonly DayStatus[] = ["PRESENT", "ABSENT", "ON_LEAVE", "LATE", "OUT_PASS", "NOT_MARKED"];

/** Statuses a staff member may select (web MANUAL_ATTENDANCE_STATUSES). */
export const MARKABLE_STATUSES: readonly MarkableStatus[] = ["PRESENT", "ABSENT", "LATE"];

export function isMarkable(value: string | null | undefined): value is MarkableStatus {
  return value === "PRESENT" || value === "ABSENT" || value === "LATE";
}

export function parseDayStatus(value: string | string[] | undefined): DayStatus | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return DAY_STATUS_ORDER.find((s) => s === raw) ?? null;
}

/** Web ATTENDANCE_STATUS_TONE + Lucide icons (status is always colour + icon). */
export function dayStatusVisual(status: DayStatus): { tone: StatusTone; icon: LucideIcon } {
  switch (status) {
    case "PRESENT":
      return { tone: "success", icon: CircleCheck };
    case "ABSENT":
      return { tone: "danger", icon: CircleX };
    case "LATE":
      return { tone: "warning", icon: Clock };
    case "ON_LEAVE":
      return { tone: "info", icon: TreePalm };
    case "OUT_PASS":
      return { tone: "info", icon: DoorOpen };
    case "NOT_MARKED":
      return { tone: "neutral", icon: CircleDashed };
  }
}

/** Remark length (web REMARK_MAX). */
export const REMARK_MAX = 500;

// ─── Permissions (web attendance-access.ts) ─────────────────────────────────

export interface AttendancePermissions {
  /** Mark Present / Absent / Late (attendance_create, or attendance_edit for an existing mark). */
  canMark: boolean;
  /** Clear a saved mark (attendance_delete). */
  canClear: boolean;
  /** Approve / reject leave requests (review_leave_request: attendance_edit). */
  canReviewLeave: boolean;
  /** Open the student's profile (the Students module's own guard, students_view). */
  canOpenStudent: boolean;
  /** Share the day's roster as CSV (web attendance-access.ts: Hostel Admin only). */
  canExport: boolean;
}

/** Admin: everything. Warden: web staffAttendancePermissions over the permission bag. */
export function attendancePermissions(role: StaffRole, can: (key: string) => boolean): AttendancePermissions {
  if (role === "HOSTEL_ADMIN") {
    return { canMark: true, canClear: true, canReviewLeave: true, canOpenStudent: true, canExport: true };
  }
  return {
    canMark: can("attendance_create") || can("attendance_edit"),
    canClear: can("attendance_delete"),
    canReviewLeave: can("attendance_edit"),
    canOpenStudent: can("students_view"),
    // Web staffAttendancePermissions: a Warden's export is the monthly summary under Reports.
    canExport: false,
  };
}

// ─── Block scope (web AttendanceScope) ──────────────────────────────────────

export interface BlockRights {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
}

export const ALL_RIGHTS: BlockRights = { view: true, create: true, edit: true, delete: true };
export const NO_RIGHTS: BlockRights = { view: false, create: false, edit: false, delete: false };

export interface AttendanceScope {
  /** Hostel Admin of the property (att_admin_all): every block, every verb. */
  isAdmin: boolean;
  /** Rights for a row / student without a block (a property-wide grant: same as every block). */
  unassigned: BlockRights;
  /** Rights per block of the property. */
  blocks: ReadonlyArray<{ id: string; rights: BlockRights }>;
}

export function rightsResolver(scope: AttendanceScope): (block: string | null) => BlockRights {
  const byBlock = new Map(scope.blocks.map((b) => [b.id, b.rights]));
  return (block) => (scope.isAdmin ? ALL_RIGHTS : block ? (byBlock.get(block) ?? scope.unassigned) : scope.unassigned);
}

// ─── Source rows ────────────────────────────────────────────────────────────

export interface ResidentStay {
  roomId: string | null;
  floorId: string | null;
  blockId: string | null;
  room: string | null;
  bed: string | null;
  block: string | null;
  floor: string | null;
}

export interface Resident {
  id: string;
  fullName: string;
  admissionNumber: string;
  photoPath: string | null;
  stay: ResidentStay | null;
}

export interface MarkRow {
  id: string;
  block_id: string | null;
  student_id: string;
  session: string;
  status: string;
  marked_at: string;
  notes: string | null;
}

export interface OutPassInfo {
  outAt: string;
  expectedInAt: string;
  isOverdue: boolean;
  passNumber: string;
  tz: string;
}

/** One row per student: the DAILY session, else the latest-marked row (web onePerStudentDay). */
export function onePerStudent(rows: readonly MarkRow[]): Map<string, MarkRow> {
  const out = new Map<string, MarkRow>();
  for (const r of rows) {
    const prev = out.get(r.student_id);
    if (!prev) {
      out.set(r.student_id, r);
      continue;
    }
    if (prev.session === "DAILY") continue;
    if (r.session === "DAILY" || r.marked_at > prev.marked_at) out.set(r.student_id, r);
  }
  return out;
}

// ─── Day rows ───────────────────────────────────────────────────────────────

export interface DayRow extends Resident {
  status: DayStatus;
  /** Approved leave covers the day: derived, never marked by hand. */
  onApprovedLeave: boolean;
  outPass: OutPassInfo | null;
  /** The day's saved mark (kept even when leave / out-pass overrides it). */
  mark: MarkRow | null;
  /** block_id a mark for this student must be written with (null = property-wide behaviour). */
  writeBlockId: string | null;
  /** The block-scoped policies allow saving a mark for this student. */
  canMarkBlock: boolean;
  /** The block-scoped DELETE policy allows clearing this day's mark. */
  canClearBlock: boolean;
}

/** Port of web dayStatuses: status precedence, visibility and per-row write rights. */
export function buildDayRows(input: {
  residents: readonly Resident[];
  marks: readonly MarkRow[];
  onLeave: ReadonlySet<string>;
  outPass: ReadonlyMap<string, OutPassInfo>;
  scope: AttendanceScope;
}): DayRow[] {
  const { residents, onLeave, outPass, scope } = input;
  const dayMarks = onePerStudent(input.marks);
  const rightsOf = rightsResolver(scope);
  const writesWithBlock = !(scope.unassigned.create && scope.unassigned.edit);
  const rows: DayRow[] = [];
  for (const r of residents) {
    const blockId = r.stay?.blockId ?? null;
    if (!rightsOf(blockId).view) continue;
    const mark = dayMarks.get(r.id) ?? null;
    const isOnLeave = onLeave.has(r.id);
    const pass = outPass.get(r.id) ?? null;
    const saved = mark?.status;
    const status: DayStatus = isOnLeave
      ? "ON_LEAVE"
      : pass
        ? "OUT_PASS"
        : (DAY_STATUS_ORDER.find((s) => s === saved) ?? "NOT_MARKED");
    const writeBlockId = writesWithBlock ? blockId : null;
    const target = rightsOf(writeBlockId);
    rows.push({
      ...r,
      status,
      onApprovedLeave: isOnLeave,
      outPass: pass,
      mark,
      writeBlockId,
      canMarkBlock: target.create && (!mark || (target.edit && rightsOf(mark.block_id).edit)),
      canClearBlock: !!mark && rightsOf(mark.block_id).delete,
    });
  }
  return rows;
}

/** Approved leave and out-pass are derived: never marked or cleared by hand. */
export function isLockedRow(row: DayRow): boolean {
  return row.onApprovedLeave || row.status === "OUT_PASS";
}

export type LockReason =
  | "leave"
  | "outPass"
  | "leaveUnknown"
  | "outPassUnknown"
  | "notToday"
  | "noPermission"
  | "otherBlock";

/**
 * Why this row can't be marked right now, or null. `lookupsFailed` locks every
 * row when the leave / out-pass lookups are unknown (Phase 0 guard: never let a
 * student on leave or out on a pass be marked because a lookup failed).
 */
export function lockReason(
  row: DayRow,
  ctx: { canMark: boolean; isToday: boolean; leaveUnknown: boolean; outPassUnknown: boolean },
): LockReason | null {
  if (row.onApprovedLeave) return "leave";
  if (row.status === "OUT_PASS") return "outPass";
  if (ctx.leaveUnknown) return "leaveUnknown";
  if (ctx.outPassUnknown) return "outPassUnknown";
  if (!ctx.canMark) return "noPermission";
  if (!row.canMarkBlock) return "otherBlock";
  if (!ctx.isToday) return "notToday";
  return null;
}

// ─── Draft (diff-save) ──────────────────────────────────────────────────────

export interface DraftMark {
  status: MarkableStatus;
  /** Required (trimmed, ≤ REMARK_MAX) for ABSENT / LATE; empty for PRESENT. */
  notes: string;
}

export type Draft = Readonly<Record<string, DraftMark>>;

function savedMarkable(row: DayRow): { status: MarkableStatus | null; notes: string } {
  const status = row.mark && isMarkable(row.mark.status) ? row.mark.status : null;
  return { status, notes: (row.mark?.notes ?? "").trim() };
}

/** Does `draft` differ from the row's saved mark? */
export function isChange(row: DayRow, draft: DraftMark): boolean {
  const saved = savedMarkable(row);
  return draft.status !== saved.status || draft.notes.trim() !== saved.notes;
}

/**
 * The draft after choosing `status` (+ remark) for `row`. Choosing what is
 * already saved drops the row from the draft, so only real changes are sent.
 */
export function applyChoice(draft: Draft, row: DayRow, next: DraftMark): Draft {
  const copy: Record<string, DraftMark> = { ...draft };
  const value: DraftMark = { status: next.status, notes: next.status === "PRESENT" ? "" : next.notes.trim() };
  const saved = savedMarkable(row);
  // Present over a saved Present keeps its remark (web never sends notes for Present).
  if (value.status === "PRESENT" && saved.status === "PRESENT") delete copy[row.id];
  else if (isChange(row, value)) copy[row.id] = value;
  else delete copy[row.id];
  return copy;
}

/** "Mark all present" for `rows` (web markAllPresent: skips locked, ON_LEAVE and out-of-scope rows). */
export function markAllPresent(draft: Draft, rows: readonly DayRow[], canWrite: (row: DayRow) => boolean): Draft {
  let next = draft;
  for (const row of rows) {
    if (isLockedRow(row) || row.status === "ON_LEAVE" || !canWrite(row)) continue;
    next = applyChoice(next, row, { status: "PRESENT", notes: "" });
  }
  return next;
}

/**
 * Bulk Present / Absent / Late on a selection (web AttendanceRosterCard
 * runMark / askRemark): skips locked rows and rows outside the caller's
 * write scope; the result goes into the draft like a single choice.
 */
export function applyBulkChoice(
  draft: Draft,
  rows: readonly DayRow[],
  next: DraftMark,
  canWrite: (row: DayRow) => boolean,
): Draft {
  let out = draft;
  for (const row of rows) {
    if (isLockedRow(row) || !canWrite(row)) continue;
    out = applyChoice(out, row, next);
  }
  return out;
}

/** Web isSelectable: never a locked, on-leave or out-on-pass row. */
export function isSelectableRow(row: DayRow): boolean {
  return !isLockedRow(row) && row.status !== "ON_LEAVE" && row.status !== "OUT_PASS";
}

export interface SaveEntry {
  student_id: string;
  full_name: string;
  status: MarkableStatus;
  notes?: string;
  block_id: string | null;
}

/** Only the changed, still-writable rows (a row locked meanwhile is dropped, never sent). */
export function changedEntries(rows: readonly DayRow[], draft: Draft, canWrite: (row: DayRow) => boolean): SaveEntry[] {
  const out: SaveEntry[] = [];
  for (const row of rows) {
    const d = draft[row.id];
    if (!d || !canWrite(row) || !isChange(row, d)) continue;
    out.push({
      student_id: row.id,
      full_name: row.fullName,
      status: d.status,
      notes: d.status === "PRESENT" ? undefined : d.notes.trim(),
      block_id: row.writeBlockId,
    });
  }
  return out;
}

/** The first entry that would be rejected for a missing remark (bulkAttendanceSchema). */
export function missingRemark(entries: readonly SaveEntry[]): SaveEntry | null {
  return entries.find((e) => e.status !== "PRESENT" && !e.notes?.trim()) ?? null;
}

// ─── Filters and summary ────────────────────────────────────────────────────

export interface RosterFilters {
  q: string;
  blockId: string | null;
  floorId: string | null;
  roomId: string | null;
  status: DayStatus | null;
}

/** Web getAttendanceDayRoster matching: block / floor / room / saved status / name, admission ID or room. */
export function filterRows(rows: readonly DayRow[], f: RosterFilters): DayRow[] {
  const q = f.q.trim().toLowerCase();
  return rows.filter(
    (r) =>
      (!f.blockId || r.stay?.blockId === f.blockId) &&
      (!f.floorId || r.stay?.floorId === f.floorId) &&
      (!f.roomId || r.stay?.roomId === f.roomId) &&
      (!f.status || r.status === f.status) &&
      (!q ||
        r.fullName.toLowerCase().includes(q) ||
        r.admissionNumber.toLowerCase().includes(q) ||
        (r.stay?.room ?? "").toLowerCase().includes(q)),
  );
}

export type DayCounts = Record<DayStatus, number> & { total: number };

export function dayCounts(rows: readonly DayRow[]): DayCounts {
  const counts: DayCounts = { PRESENT: 0, ABSENT: 0, LATE: 0, ON_LEAVE: 0, OUT_PASS: 0, NOT_MARKED: 0, total: rows.length };
  for (const r of rows) counts[r.status] += 1;
  return counts;
}

export interface FilterOption {
  id: string;
  label: string;
  /** Parent block / floor, to narrow the next level. */
  parentId: string | null;
  count: number;
}

/** Blocks, floors and occupied rooms of the visible roster (the filters never offer an empty place). */
export function placeOptions(rows: readonly DayRow[]): { blocks: FilterOption[]; floors: FilterOption[]; rooms: FilterOption[] } {
  const blocks = new Map<string, FilterOption>();
  const floors = new Map<string, FilterOption>();
  const rooms = new Map<string, FilterOption>();
  const bump = (map: Map<string, FilterOption>, id: string, label: string, parentId: string | null) => {
    const prev = map.get(id);
    if (prev) prev.count += 1;
    else map.set(id, { id, label, parentId, count: 1 });
  };
  for (const r of rows) {
    const s = r.stay;
    if (!s) continue;
    if (s.blockId) bump(blocks, s.blockId, s.block ?? "—", null);
    if (s.floorId) bump(floors, s.floorId, s.floor ?? "—", s.blockId);
    if (s.roomId) bump(rooms, s.roomId, s.room ?? "—", s.floorId);
  }
  const byLabel = (a: FilterOption, b: FilterOption) => a.label.localeCompare(b.label, undefined, { numeric: true });
  return {
    blocks: [...blocks.values()].sort(byLabel),
    floors: [...floors.values()].sort(byLabel),
    rooms: [...rooms.values()].sort(byLabel),
  };
}

// ─── Trend (web AttendanceTrendWindowCard / getAttendanceWindow) ────────────

/** Web TREND_WINDOWS: last 7 days, last 30 days, or this month from the 1st. */
export type TrendWindow = "7" | "30" | "month";
export const TREND_WINDOWS: readonly TrendWindow[] = ["7", "30", "month"];

/** Web trendPeriod for the current month: ends today. */
export function trendPeriod(today: string, window: TrendWindow): { from: string; to: string } {
  if (window === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - (Number(window) - 1));
  return { from: d.toISOString().slice(0, 10), to: today };
}

export interface TrendMark {
  student_id: string;
  attendance_date: string;
  session: string;
  status: string;
  marked_at: string;
}

export interface TrendPoint {
  date: string;
  /** Present + Late. */
  attended: number;
  absent: number;
  onLeave: number;
  /** (Present + Late) / (Present + Late + Absent), rounded; null when nobody was marked. */
  pct: number | null;
}

/** Web onePerStudentDay + dayPoints: one mark per student per day (DAILY, else the latest). */
export function trendPoints(marks: readonly TrendMark[], from: string, to: string): TrendPoint[] {
  const one = new Map<string, TrendMark>();
  for (const r of marks) {
    const key = `${r.attendance_date}|${r.student_id}`;
    const prev = one.get(key);
    if (!prev) {
      one.set(key, r);
      continue;
    }
    if (prev.session === "DAILY") continue;
    if (r.session === "DAILY" || r.marked_at > prev.marked_at) one.set(key, r);
  }
  const dates: string[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    dates.push(d.toISOString().slice(0, 10));
  }
  const tallies = new Map(dates.map((d) => [d, { attended: 0, absent: 0, onLeave: 0 }]));
  for (const m of one.values()) {
    const tally = tallies.get(m.attendance_date);
    if (!tally) continue;
    if (m.status === "PRESENT" || m.status === "LATE") tally.attended += 1;
    else if (m.status === "ABSENT") tally.absent += 1;
    else if (m.status === "ON_LEAVE") tally.onLeave += 1;
  }
  return dates.map((date) => {
    const tally = tallies.get(date) ?? { attended: 0, absent: 0, onLeave: 0 };
    const base = tally.attended + tally.absent;
    return { date, ...tally, pct: base > 0 ? Math.round((tally.attended / base) * 100) : null };
  });
}

/** Pooled rate over the window (web pooledPct), null when nothing was marked. */
export function pooledTrendPct(points: readonly TrendPoint[]): number | null {
  let attended = 0;
  let absent = 0;
  for (const p of points) {
    attended += p.attended;
    absent += p.absent;
  }
  const base = attended + absent;
  return base > 0 ? Math.round((attended / base) * 100) : null;
}
