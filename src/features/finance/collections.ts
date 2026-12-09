/**
 * Cash collections on the property clock (role-agnostic: admin Dashboard,
 * admin Finance and the accountant portal read the same series and keys).
 *
 * "Collected" = CAPTURED payments that are not simulated test payments, by
 * `paid_at` (cash received). This is NOT `fn_collection_series`, which groups
 * by invoice issue date (Revenue & Collections). Both are collections only,
 * never P&L (CLAUDE.md money rules). Moved here from admin/dashboard/model.ts;
 * the dashboard re-exports it.
 */
import { useQuery } from "@tanstack/react-query";

import { propertyDateKey, propertyDayStartIso, shiftDateKey } from "@/lib/property-time";
import { supabase } from "@/lib/supabase";

import { staffKey } from "@/features/staff/keys";
import { shiftMonth } from "@/features/staff/reports/model";
import { readAll } from "@/features/staff/shared/read-all";
import type { StaffToday } from "@/features/staff/shared/today";

import type { FinanceScope } from "./access";

/** Every "YYYY-MM-DD" from `fromKey` to `toKey` inclusive. */
export function dayKeysBetween(fromKey: string, toKey: string): string[] {
  const out: string[] = [];
  let key = fromKey;
  // A month has at most 31 days; the guard only protects against bad input.
  for (let i = 0; i < 40 && key <= toKey; i++) {
    out.push(key);
    key = shiftDateKey(key, 1);
  }
  return out;
}

export type CollectionsRange = "this-month" | "last-month";
export const COLLECTIONS_RANGES: readonly CollectionsRange[] = ["this-month", "last-month"];

export interface CollectionsWindow {
  /** UTC ISO bounds of the charted span: [curFrom, curTo). */
  curFrom: string;
  curTo: string;
  /** The comparison span: [prevFrom, prevTo). */
  prevFrom: string;
  prevTo: string;
  /** Property-local days charted, in order. */
  days: string[];
}

/**
 * Web `useCollectionsSummary` windows on the property clock:
 * - this month: month start → now, against the same elapsed span of last
 *   month (capped at last month's end);
 * - last month: the whole month, against the whole month before.
 */
export function collectionsWindow(range: CollectionsRange, todayKey: string, tz: string, now: number): CollectionsWindow {
  const thisMonth = todayKey.slice(0, 7);
  const lastMonth = shiftMonth(thisMonth, -1);
  const twoBack = shiftMonth(thisMonth, -2);
  const startOf = (month: string) => propertyDayStartIso(`${month}-01`, tz);
  const thisStart = startOf(thisMonth);
  const lastStart = startOf(lastMonth);

  if (range === "this-month") {
    const elapsed = Math.max(0, now - new Date(thisStart).getTime());
    const prevTo = Math.min(new Date(lastStart).getTime() + elapsed, new Date(thisStart).getTime());
    return {
      curFrom: thisStart,
      curTo: new Date(now).toISOString(),
      prevFrom: lastStart,
      prevTo: new Date(prevTo).toISOString(),
      days: dayKeysBetween(`${thisMonth}-01`, todayKey),
    };
  }
  return {
    curFrom: lastStart,
    curTo: thisStart,
    prevFrom: startOf(twoBack),
    prevTo: lastStart,
    days: dayKeysBetween(`${lastMonth}-01`, shiftDateKey(`${thisMonth}-01`, -1)),
  };
}

export interface CollectionsPoint {
  /** Property-local "YYYY-MM-DD". */
  date: string;
  dailyPaise: number;
  cumulativePaise: number;
}

export interface CollectionsSummary {
  totalPaise: number;
  previousPaise: number;
  /** Rounded % change vs `previousPaise`; null when there is nothing to compare against. */
  deltaPct: number | null;
  points: CollectionsPoint[];
}

export interface PaidRow {
  amount_paise: number;
  paid_at: string | null;
}

/** Daily + running totals by property day, and the comparison (web port). */
export function summariseCollections(
  window: CollectionsWindow,
  current: readonly PaidRow[],
  previous: readonly PaidRow[],
  tz: string,
): CollectionsSummary {
  const byDay = new Map<string, number>();
  for (const r of current) {
    if (!r.paid_at) continue;
    const key = propertyDateKey(r.paid_at, tz);
    byDay.set(key, (byDay.get(key) ?? 0) + r.amount_paise);
  }
  let running = 0;
  const points = window.days.map((date) => {
    const daily = byDay.get(date) ?? 0;
    running += daily;
    return { date, dailyPaise: daily, cumulativePaise: running };
  });
  const totalPaise = current.reduce((s, r) => s + r.amount_paise, 0);
  const previousPaise = previous.reduce((s, r) => s + r.amount_paise, 0);
  const deltaPct = previousPaise > 0 ? Math.round(((totalPaise - previousPaise) / previousPaise) * 100) : null;
  return { totalPaise, previousPaise, deltaPct, points };
}

// ─── Query ───────────────────────────────────────────────────────────────────

const STALE = 60_000;
/** Above this many payments in one window the phone refuses (TooManyRowsError → web hand-off). */
const COLLECTIONS_ROW_LIMIT = 20_000;

async function capturedPayments(propertyId: string, fromIso: string, toIso: string): Promise<PaidRow[]> {
  const rows = await readAll(
    (from, to, withCount) =>
      supabase
        .from("payments")
        .select("amount_paise, paid_at", withCount ? { count: "exact" } : undefined)
        .eq("property_id", propertyId)
        .eq("status", "CAPTURED")
        // Same rule as web: simulated (test) payments never count as collections.
        .or("provider.is.null,provider.neq.simulated")
        .gte("paid_at", fromIso)
        .lt("paid_at", toIso)
        .order("paid_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    { limit: COLLECTIONS_ROW_LIMIT },
  );
  return rows as PaidRow[];
}

/**
 * Collections for `range` on the property clock (web useCollectionsSummary /
 * usePropertyCollections): "this-month" is month to date against the same
 * elapsed span of last month. The key carries the property day, so midnight
 * starts a fresh series; within a day the 60 s staleness, pull to refresh and
 * the invoices realtime keep it current.
 */
export function useCollectionsSummary({ tenantId, propertyId }: FinanceScope, range: CollectionsRange, day: StaffToday) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "dashboard-collections", range, day.today),
    enabled: !!propertyId && day.isReady,
    staleTime: STALE,
    queryFn: async (): Promise<CollectionsSummary> => {
      if (!propertyId) return { totalPaise: 0, previousPaise: 0, deltaPct: null, points: [] };
      const window = collectionsWindow(range, day.today, day.tz, Date.now());
      const [current, previous] = await Promise.all([
        capturedPayments(propertyId, window.curFrom, window.curTo),
        capturedPayments(propertyId, window.prevFrom, window.prevTo),
      ]);
      return summariseCollections(window, current, previous, day.tz);
    },
  });
}
