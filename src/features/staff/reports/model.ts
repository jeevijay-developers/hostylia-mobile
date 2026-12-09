/**
 * Staff Reports rules: pure ports of the web report panels
 * (src/components/reports/panels.tsx, CollectionsAgingPanel.tsx) and
 * src/lib/occupancy-total.ts / report-range.ts.
 *
 * | Report      | Source (RLS, caller's rights)                               | Warden | Admin |
 * |-------------|-------------------------------------------------------------|--------|-------|
 * | SLA         | v_complaint_sla_summary + complaint_categories              | yes    | yes   |
 * | Occupancy   | v_occupancy_summary (security_invoker: beds RLS) + blocks   | yes    | yes   |
 * | Attendance  | fn_attendance_monthly_report (fallback v_attendance_monthly_summary) + students | yes | yes |
 * | Collections | fn_collection_report / fn_aging_buckets / fn_aging_invoices | –      | yes   |
 *
 * Warden reports have no finance (web warden.reports.tsx). Collections is
 * labelled "collections only, not P&L" (V3, CLAUDE.md money rules).
 */
import {
  CircleCheck,
  CircleDashed,
  Clock,
  Hourglass,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react-native";

import type { StatusTone } from "@/theme/status";

export type ReportView = "sla" | "occupancy" | "attendance" | "collections";

/** Web order per role: warden SLA · Occupancy · Attendance; admin Occupancy · Collections · SLA · Attendance. */
export function reportViews(role: "WARDEN" | "HOSTEL_ADMIN"): ReportView[] {
  return role === "HOSTEL_ADMIN" ? ["occupancy", "collections", "sla", "attendance"] : ["sla", "occupancy", "attendance"];
}

// ─── Occupancy ───────────────────────────────────────────────────────────────

export interface OccupancyCounts {
  total_beds: number;
  occupied_beds: number;
  vacant_beds: number;
  maintenance_beds: number;
  blocked_beds: number;
  occupancy_pct: number;
}

export interface OccupancyRow extends OccupancyCounts {
  block_id: string | null;
  block_name: string | null;
}

/** Same as ROUND(occupied * 100.0 / (occupied + vacant), 2) in v_occupancy_summary. */
export function occupancyPct(occupied: number, vacant: number): number {
  const occupiable = occupied + vacant;
  return occupiable === 0 ? 0 : Math.round((occupied * 10000) / occupiable) / 100;
}

/** Web propertyOccupancyTotal: every bed once (unassigned beds are the "no block" row). */
export function propertyOccupancyTotal(rows: readonly OccupancyCounts[]): OccupancyCounts {
  const sum = (pick: (r: OccupancyCounts) => number) => rows.reduce((acc, r) => acc + (Number(pick(r)) || 0), 0);
  const occupied = sum((r) => r.occupied_beds);
  const vacant = sum((r) => r.vacant_beds);
  return {
    total_beds: sum((r) => r.total_beds),
    occupied_beds: occupied,
    vacant_beds: vacant,
    maintenance_beds: sum((r) => r.maintenance_beds),
    blocked_beds: sum((r) => r.blocked_beds),
    occupancy_pct: occupancyPct(occupied, vacant),
  };
}

// ─── Complaint SLA ───────────────────────────────────────────────────────────

export interface SlaRow {
  key: string;
  category_id: string | null;
  category_name: string | null;
  assigned_to: string | null;
  total_complaints: number;
  resolved_within_sla: number;
  breached: number;
  resolved_total: number;
  sla_compliance_pct: number | null;
}

export interface SlaTotals {
  total: number;
  within: number;
  breached: number;
  resolved: number;
  /** Resolved within SLA of all resolved, one decimal; null with none resolved. */
  compliance: number | null;
}

export function slaTotals(rows: readonly SlaRow[]): SlaTotals {
  const sum = (pick: (r: SlaRow) => number) => rows.reduce((s, r) => s + (Number(pick(r)) || 0), 0);
  const total = sum((r) => r.total_complaints);
  const within = sum((r) => r.resolved_within_sla);
  const breached = sum((r) => r.breached);
  const resolved = sum((r) => r.resolved_total);
  return { total, within, breached, resolved, compliance: resolved > 0 ? Math.round((within * 1000) / resolved) / 10 : null };
}

/** Per category (the web chart), summed over assignees. */
export function slaByCategory(rows: readonly SlaRow[]): Array<{ key: string; name: string | null; totals: SlaTotals }> {
  const groups = new Map<string, SlaRow[]>();
  for (const r of rows) {
    const k = r.category_id ?? "none";
    const list = groups.get(k) ?? [];
    list.push(r);
    groups.set(k, list);
  }
  return [...groups.entries()]
    .map(([key, list]) => ({ key, name: list[0]?.category_name ?? null, totals: slaTotals(list) }))
    .sort((a, b) => b.totals.total - a.totals.total);
}

// ─── Monthly attendance ──────────────────────────────────────────────────────

export interface AttendanceSummaryRow {
  student_id: string;
  full_name: string | null;
  admission_number: string | null;
  present_days: number;
  absent_days: number;
  late_days: number;
  leave_days: number;
  out_pass_days: number;
  marked_days: number;
  attendance_pct: number | null;
}

export interface AttendanceSummary {
  studentsMarked: number;
  totalStudents: number;
  present: number;
  absent: number;
  avgPct: number | null;
}

/** Web AttendanceReportPanel summary. */
export function attendanceSummary(rows: readonly AttendanceSummaryRow[]): AttendanceSummary {
  const withPct = rows.filter((r) => r.attendance_pct !== null);
  return {
    studentsMarked: rows.filter((r) => r.marked_days > 0).length,
    totalStudents: rows.length,
    present: rows.reduce((s, r) => s + r.present_days, 0),
    absent: rows.reduce((s, r) => s + r.absent_days, 0),
    avgPct: withPct.length
      ? Math.round((withPct.reduce((s, r) => s + (r.attendance_pct ?? 0), 0) / withPct.length) * 10) / 10
      : null,
  };
}

/** Web AttendancePct: good ≥ 85, watch ≥ 70, low ≥ 50, else critical (icon + colour + text). */
export function attendancePctVisual(pct: number): { tone: StatusTone; icon: LucideIcon } {
  if (pct >= 85) return { tone: "success", icon: CircleCheck };
  if (pct >= 70) return { tone: "info", icon: CircleDashed };
  if (pct >= 50) return { tone: "warning", icon: Clock };
  return { tone: "danger", icon: TriangleAlert };
}

/** Lowest attendance first (students who need attention), unmarked last, then by name. */
export function sortAttendanceRows(rows: readonly AttendanceSummaryRow[]): AttendanceSummaryRow[] {
  return [...rows].sort((a, b) => {
    const pa = a.attendance_pct ?? Number.POSITIVE_INFINITY;
    const pb = b.attendance_pct ?? Number.POSITIVE_INFINITY;
    if (pa !== pb) return pa - pb;
    return (a.full_name ?? "").localeCompare(b.full_name ?? "");
  });
}

/** "YYYY-MM" ± n months. */
export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  if (y === undefined || m === undefined) return month;
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

// ─── Collections & aging (admin) ─────────────────────────────────────────────

export interface CollectionReport {
  as_of: string;
  eligible_invoice_count: number;
  billed_paise: number;
  received_paise: number;
  refunded_paise: number;
  collected_paise: number;
  collection_rate_pct: number;
  pending_paise: number;
  due_unpaid_count: number;
  overdue_count: number;
  overdue_balance_paise: number;
  overdue_pct: number;
}

export interface DateRange {
  from: string;
  to: string;
}

export type CollectionPreset = "thisMonth" | "lastMonth";

function lastDayOf(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}
function ymd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** Web currentMonthRange / lastMonthRange, from an IST "today" key. */
export function presetRange(preset: CollectionPreset, todayKey: string): DateRange {
  const [y, m] = todayKey.split("-").map(Number);
  if (y === undefined || m === undefined) return { from: todayKey, to: todayKey };
  if (preset === "thisMonth") return { from: ymd(y, m, 1), to: ymd(y, m, lastDayOf(y, m)) };
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  return { from: ymd(py, pm, 1), to: ymd(py, pm, lastDayOf(py, pm)) };
}

/** 78.5 → "78.5%", 33.333 → "33.33%" (web pct). */
export function pctLabel(value: number): string {
  return `${Number(value.toFixed(2))}%`;
}

export const AGING_BUCKETS = ["current", "0-30", "31-60", "60+"] as const;
export type AgingBucket = (typeof AGING_BUCKETS)[number];

export const AGING_VISUAL: Readonly<Record<AgingBucket, { tone: StatusTone; icon: LucideIcon }>> = {
  current: { tone: "success", icon: CircleCheck },
  "0-30": { tone: "info", icon: Hourglass },
  "31-60": { tone: "warning", icon: Hourglass },
  "60+": { tone: "danger", icon: TriangleAlert },
};

export function isAgingBucket(v: string): v is AgingBucket {
  return (AGING_BUCKETS as readonly string[]).includes(v);
}

export interface AgingInvoice {
  id: string;
  invoice_number: string;
  student_name: string | null;
  due_date: string;
  days_overdue: number;
  aging_bucket: string;
  balance_paise: number;
  status: string;
}

export const AGING_PAGE_SIZE = 25;
