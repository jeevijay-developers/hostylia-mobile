/**
 * Hostel Admin Dashboard rules: pure ports of the web dashboard
 * (src/lib/admin-dashboard.ts, src/lib/subscription-expiry.ts,
 * src/lib/admin-activity.ts), adapted to the mobile date rules (plan D6):
 *
 * | Web                                   | Mobile                                                  |
 * |---------------------------------------|---------------------------------------------------------|
 * | Month windows on the BROWSER clock    | Month windows on the PROPERTY clock (`propertyToday`)   |
 * | Plan "days left" on IST calendar days | Same (IST, as web: billing is an Indian-calendar thing) |
 * | Attendance today on the property date | Same                                                    |
 *
 * Collections here are CAPTURED, non-simulated payments by `paid_at`
 * (cash received): "collections only, not P&L" (CLAUDE.md money rules).
 */
import {
  BedDouble,
  CircleCheck,
  FilePlus2,
  IndianRupee,
  Megaphone,
  MessageSquareWarning,
  UserCog,
  UserPlus,
  type LucideIcon,
} from "lucide-react-native";

import { propertyDateKey } from "@/lib/property-time";
import type { StatusTone } from "@/theme/status";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// ─── Plan / subscription expiry (web subscription-expiry.ts) ─────────────────

/** Same threshold Super Admin Billing and the web dashboard use. */
export const ENDING_SOON_THRESHOLD_DAYS = 7;

/** Statuses the web dashboard reads (latest row wins). */
export const PLAN_EXPIRY_STATUSES = ["TRIAL", "ACTIVE", "PAST_DUE", "PAUSED", "CANCELLED"] as const;

export type ExpiryIndicator = "ENDING_SOON" | "ENDS_TODAY" | "ENDED";

export interface SubscriptionRow {
  id: string;
  status: string;
  trial_ends_at: string | null;
  current_period_end: string | null;
}

export interface PlanExpiry {
  subscriptionId: string;
  status: string;
  /** ISO instant the trial / period ends. */
  endDate: string;
  /** IST calendar days left: 0 = ends later today; negative once ended. */
  days: number;
  indicator: ExpiryIndicator;
}

/** The IST calendar date of an instant as a whole-day number (days since the epoch). */
function istDayNumber(d: Date): number | null {
  const key = propertyDateKey(d, "Asia/Kolkata");
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / MS_PER_DAY;
}

/**
 * Whole IST calendar days from today to the end (web `daysRemaining`):
 * 0 = later today, 1 = tomorrow; at most -1 once the end instant has passed
 * (even earlier the same day), so the caller sees ENDED, never "ends today".
 */
export function daysRemaining(dateIso: string | null, now: Date = new Date()): number | null {
  if (!dateIso) return null;
  const end = new Date(dateIso);
  if (Number.isNaN(end.getTime())) return null;
  const endDay = istDayNumber(end);
  const today = istDayNumber(now);
  if (endDay === null || today === null) return null;
  const days = endDay - today;
  if (end.getTime() <= now.getTime()) return Math.min(days, -1);
  return days;
}

/** trial_ends_at for TRIAL, current_period_end otherwise (web `relevantEndDate`). */
export function relevantEndDate(sub: SubscriptionRow): string | null {
  return sub.status === "TRIAL" ? sub.trial_ends_at : sub.current_period_end;
}

/** CANCELLED is already ended by definition: no indicator (web `getExpiryIndicator`). */
export function expiryIndicator(status: string, days: number | null): ExpiryIndicator | null {
  if (days === null || status === "CANCELLED") return null;
  if (days < 0) return "ENDED";
  if (days === 0) return "ENDS_TODAY";
  if (days <= ENDING_SOON_THRESHOLD_DAYS) return "ENDING_SOON";
  return null;
}

/** The banner state for the tenant's latest subscription, or null when nothing needs flagging. */
export function planExpiryOf(sub: SubscriptionRow | null, now: Date = new Date()): PlanExpiry | null {
  if (!sub) return null;
  const endDate = relevantEndDate(sub);
  const days = daysRemaining(endDate, now);
  const indicator = expiryIndicator(sub.status, days);
  if (!indicator || !endDate || days === null) return null;
  return { subscriptionId: sub.id, status: sub.status, endDate, days, indicator };
}

/** i18n key of the banner sentence (trial vs plan × state), see `adminDashboard.plan.*`. */
export function planExpiryMessageKey(expiry: PlanExpiry): string {
  const noun = expiry.status === "TRIAL" ? "Trial" : "Plan";
  if (expiry.indicator === "ENDED") return `adminDashboard.plan.ended${noun}`;
  if (expiry.indicator === "ENDS_TODAY") return `adminDashboard.plan.today${noun}`;
  if (expiry.days === 1) return `adminDashboard.plan.tomorrow${noun}`;
  return `adminDashboard.plan.soon${noun}`;
}

/** Session dismissal key: a new period or a later reminder state shows again (web PlanExpiryBanner). */
export function planDismissKey(expiry: PlanExpiry): string {
  return `${expiry.subscriptionId}:${expiry.endDate}:${expiry.indicator}`;
}

// ─── Month windows on the property clock ─────────────────────────────────────

/** "YYYY-MM-01" of the property month containing `todayKey`. */
export function monthStartKey(todayKey: string): string {
  return `${todayKey.slice(0, 7)}-01`;
}

/** Collections windows and the cash series moved to the role-agnostic finance module. */
export {
  COLLECTIONS_RANGES,
  collectionsWindow,
  dayKeysBetween,
  summariseCollections,
  type CollectionsPoint,
  type CollectionsRange,
  type CollectionsSummary,
  type CollectionsWindow,
  type PaidRow,
} from "@/features/finance/collections";

// ─── Attendance today (web useAttendanceToday) ───────────────────────────────

export interface AttendanceRate {
  /** (Present + Late) / (Present + Late + Absent), rounded; null when nobody is marked. */
  pct: number | null;
  /** Percentage-point change vs yesterday; null if either day is unmarked. */
  deltaPp: number | null;
  markedCount: number;
}

export function attendanceRate(today: { attended: number; absent: number }, yesterday: { attended: number; absent: number }): AttendanceRate {
  const pct = (a: number, b: number) => (a + b > 0 ? Math.round((a / (a + b)) * 100) : null);
  const todayPct = pct(today.attended, today.absent);
  const yesterdayPct = pct(yesterday.attended, yesterday.absent);
  return {
    pct: todayPct,
    deltaPp: todayPct !== null && yesterdayPct !== null ? todayPct - yesterdayPct : null,
    markedCount: today.attended + today.absent,
  };
}

// ─── Dues (fn_aging_buckets, shared with Reports → Collections) ─────────────

export interface DuesSummary {
  outstandingPaise: number;
  outstandingCount: number;
  overduePaise: number;
  overdueCount: number;
}

/** "current" = not due yet; 0-30 / 31-60 / 60+ = past due (v_invoice_aging). */
export function duesSummary(buckets: Readonly<Record<string, { paise: number; count: number }>>): DuesSummary {
  let outstandingPaise = 0;
  let outstandingCount = 0;
  let overduePaise = 0;
  let overdueCount = 0;
  for (const [bucket, v] of Object.entries(buckets)) {
    outstandingPaise += v.paise;
    outstandingCount += v.count;
    if (bucket !== "current") {
      overduePaise += v.paise;
      overdueCount += v.count;
    }
  }
  return { outstandingPaise, outstandingCount, overduePaise, overdueCount };
}

// ─── Recent activity (web useAdminRecentActivity) ────────────────────────────

export type AdminActivityKind =
  | "student"
  | "staff"
  | "allocation"
  | "payment"
  | "invoice"
  | "complaintCreated"
  | "complaintResolved"
  | "notice";

/** Structured, translated in the UI (`adminDashboard.activity.*`). */
export interface AdminActivityItem {
  key: string;
  kind: AdminActivityKind;
  at: string;
  /** Student / complaint / notice name or number, depending on `kind`. */
  primary: string | null;
  secondary: string | null;
  /** Payment amount in paise (payment rows only). */
  amountPaise: number | null;
  /** Staff role (staff rows only). */
  role: string | null;
  /** A `simulated` provider payment (test). */
  isTest: boolean;
  /** Row id the item opens (student / complaint / notice), else null. */
  targetId: string | null;
}

export const ADMIN_ACTIVITY_VISUAL: Readonly<Record<AdminActivityKind, { icon: LucideIcon; tone: StatusTone }>> = {
  student: { icon: UserPlus, tone: "brand" },
  staff: { icon: UserCog, tone: "info" },
  allocation: { icon: BedDouble, tone: "brand" },
  payment: { icon: IndianRupee, tone: "success" },
  invoice: { icon: FilePlus2, tone: "info" },
  complaintCreated: { icon: MessageSquareWarning, tone: "warning" },
  complaintResolved: { icon: CircleCheck, tone: "success" },
  notice: { icon: Megaphone, tone: "neutral" },
};

/** Newest first, then the first `limit` (web merges every source and sorts by time). */
export function mergeActivity(items: readonly AdminActivityItem[], limit: number): AdminActivityItem[] {
  return [...items].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, limit);
}
