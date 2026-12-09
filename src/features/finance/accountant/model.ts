/**
 * Pure figures of the Accountant Dashboard (web AccountantDashboardScreen,
 * CollectionPerformancePanel, CollectionOverviewPanel, AgingSummaryPanel),
 * on the property calendar. Money is integer paise; nothing here is profit
 * and loss (collections only).
 */
import { propertyDateKey } from "@/lib/property-time";

import { revenueRange } from "../model";

export interface CollectionTotals {
  /** Successful payments received today / this week (Monday start) / this month, in paise. */
  today: number;
  week: number;
  month: number;
}

/** Sums payments into today / this week / this month by their property-local day. */
export function collectionTotals(
  rows: ReadonlyArray<{ amount_paise: number; paid_at: string | null }>,
  todayKey: string,
  tz: string,
): CollectionTotals {
  const weekFrom = revenueRange("thisWeek", todayKey).from;
  const monthFrom = revenueRange("thisMonth", todayKey).from;
  const out: CollectionTotals = { today: 0, week: 0, month: 0 };
  for (const r of rows) {
    if (!r.paid_at) continue;
    const key = propertyDateKey(r.paid_at, tz);
    if (key > todayKey) continue;
    if (key >= monthFrom) out.month += r.amount_paise;
    if (key >= weekFrom) out.week += r.amount_paise;
    if (key === todayKey) out.today += r.amount_paise;
  }
  return out;
}

/**
 * Days Sales Outstanding (web): what is owed now ÷ what was billed in the
 * last 90 days × 90, rounded. null = nothing billed in 90 days.
 */
export function daysSalesOutstanding(pendingPaise: number, billed90Paise: number): number | null {
  if (billed90Paise <= 0) return null;
  return Math.round((pendingPaise / billed90Paise) * 90);
}

/** Owed but not yet due (web "Pending payments"): unpaid due invoices minus the overdue ones. */
export function notYetDueCount(dueUnpaidCount: number, overdueCount: number): number {
  return Math.max(0, dueUnpaidCount - overdueCount);
}

/** Share of `part` in `total` as a whole percent for the aging bars (web sharePct), 0 when there is no total. */
export function sharePercent(part: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((part / total) * 100);
}

/** Collection rate clamped to 0–100 for a progress bar. */
export function clampPct(value: number): number {
  return Math.min(100, Math.max(0, value));
}
