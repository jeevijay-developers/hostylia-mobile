/**
 * Accountant Dashboard reads (port of web
 * src/components/accountant/dashboard/dashboard-queries.ts), with the
 * accountant's own session, so RLS is the boundary (payments:
 * can_view_payments, invoices: can_view_invoices, refunds:
 * can_manage_refunds). Money stays integer paise until it is formatted.
 *
 * Differences from web, on purpose:
 * - "Today / this week / this month" are property-calendar windows (plan D6),
 *   not the device's midnight; the week starts on Monday like web.
 * - Totals read every matching payment in 1000-row pages (readAll) instead of
 *   one unbounded select, and refuse above 20 000 rows (web hand-off).
 * - S3 (V2-PLAN §1): embedded students are `full_name` + `admission_number`
 *   only, the same columns the shared finance lists read.
 *
 * Keys are `staffKey(tenant, property, "finance" | "refunds", …)`, so the
 * invoices realtime channel, pull to refresh and a workspace switch
 * (`queryClient.clear()`) all apply.
 */
import { useQuery } from "@tanstack/react-query";

import { propertyDayStartIso } from "@/lib/property-time";
import { supabase } from "@/lib/supabase";

import { staffKey } from "@/features/staff/keys";
import { readAll } from "@/features/staff/shared/read-all";
import type { StaffToday } from "@/features/staff/shared/today";

import type { FinanceScope } from "../access";
import { fillStudentEmbeds, nameAndAdmissionEmbed } from "../student-labels";
import {
  FINANCE_ROW_LIMIT,
  NOT_SIMULATED_FILTER,
  revenueRange,
  TRANSACTIONS_LIMIT,
  type FinanceInvoiceRow,
  type FinancePaymentRow,
} from "../model";
import { collectionTotals, type CollectionTotals } from "./model";

const STALE = 60_000;

/**
 * Successful payments (CAPTURED, test payments excluded) received today, this
 * week (Monday start) and this month, on the property clock: web
 * useAccountantCollectionsOverview. One read from whichever window starts
 * first (near a month boundary the week can start before the 1st).
 */
export function useCollectionTotals({ tenantId, propertyId }: FinanceScope, day: StaffToday, enabled = true) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "collection-totals", day.today),
    enabled: enabled && !!propertyId && day.isReady,
    staleTime: STALE,
    queryFn: async (): Promise<CollectionTotals> => {
      if (!propertyId) return { today: 0, week: 0, month: 0 };
      const weekFrom = revenueRange("thisWeek", day.today).from;
      const monthFrom = revenueRange("thisMonth", day.today).from;
      const fromKey = weekFrom < monthFrom ? weekFrom : monthFrom;
      const rows = await readAll(
        (from, to, withCount) =>
          supabase
            .from("payments")
            .select("amount_paise, paid_at", withCount ? { count: "exact" } : undefined)
            .eq("property_id", propertyId)
            .eq("status", "CAPTURED")
            .or(NOT_SIMULATED_FILTER)
            .gte("paid_at", propertyDayStartIso(fromKey, day.tz))
            .lt("paid_at", day.dayEndIso)
            .order("paid_at", { ascending: true })
            .order("id", { ascending: true })
            .range(from, to),
        { limit: FINANCE_ROW_LIMIT },
      );
      return collectionTotals(rows as Array<{ amount_paise: number; paid_at: string | null }>, day.today, day.tz);
    },
  });
}

const RECENT_PAYMENT_COLUMNS =
  "id, payment_number, mode, amount_paise, status, provider, paid_at, created_at, offline_reference, student_id, invoice_id, students(full_name, admission_number), invoices(invoice_number)";

/** The six latest payments, newest first (web useAccountantRecentPayments; test payments carry their pill). */
export function useRecentPayments({ tenantId, propertyId }: FinanceScope, enabled = true) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "recent-payments"),
    enabled: enabled && !!propertyId,
    staleTime: STALE,
    queryFn: async (): Promise<FinancePaymentRow[]> => {
      if (!propertyId) return [];
      const { data, error } = await supabase
        .from("payments")
        .select(RECENT_PAYMENT_COLUMNS)
        .eq("property_id", propertyId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .limit(TRANSACTIONS_LIMIT);
      if (error) throw new Error(error.message);
      // A finance-only Accountant reads no students rows (S3 / B25): names from the labels RPC.
      return fillStudentEmbeds((data ?? []) as FinancePaymentRow[], nameAndAdmissionEmbed);
    },
  });
}

const RECENT_INVOICE_COLUMNS =
  "id, invoice_number, student_id, fee_plan_id, billing_period_start, billing_period_end, issue_date, due_date, status, total_paise, paid_paise, balance_paise, notes, students(full_name, admission_number), fee_plans(name), allocations(rooms(room_number), beds(code))";

/** The six latest invoices by issue date (web useAccountantRecentInvoices). */
export function useRecentInvoices({ tenantId, propertyId }: FinanceScope, enabled = true) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "recent-invoices"),
    enabled: enabled && !!propertyId,
    staleTime: STALE,
    queryFn: async (): Promise<FinanceInvoiceRow[]> => {
      if (!propertyId) return [];
      const { data, error } = await supabase
        .from("invoices")
        .select(RECENT_INVOICE_COLUMNS)
        .eq("property_id", propertyId)
        .is("deleted_at", null)
        .order("issue_date", { ascending: false })
        .order("invoice_number", { ascending: false })
        .limit(TRANSACTIONS_LIMIT);
      if (error) throw new Error(error.message);
      return fillStudentEmbeds((data ?? []) as FinanceInvoiceRow[], nameAndAdmissionEmbed);
    },
  });
}

/**
 * Approved refunds still to be paid out (status APPROVED): web's accountant
 * Refunds page processes them, so the Dashboard points there. One head count.
 */
export function useApprovedRefundCount({ tenantId, propertyId }: FinanceScope, enabled = true) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "refunds", "approved-count"),
    enabled: enabled && !!tenantId && !!propertyId,
    staleTime: 30_000,
    refetchInterval: 120_000,
    queryFn: async (): Promise<number> => {
      if (!tenantId || !propertyId) return 0;
      const { count, error } = await supabase
        .from("refunds")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .eq("status", "APPROVED");
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });
}

/**
 * A refund's id from its number (REFUND_APPROVED / REFUND_REJECTED payloads
 * carry only `refund_number`). Refund numbers are unique per property
 * (uniq_refunds_property_number); RLS (can_manage_refunds) decides whether
 * the row comes back. null = not found at this property.
 */
export function useRefundIdByNumber({ tenantId, propertyId }: FinanceScope, refundNumber: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "refunds", "by-number", refundNumber),
    enabled: !!propertyId && !!refundNumber,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<string | null> => {
      if (!propertyId || !refundNumber) return null;
      const { data, error } = await supabase
        .from("refunds")
        .select("id")
        .eq("property_id", propertyId)
        .eq("refund_number", refundNumber)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data?.id ?? null;
    },
  });
}
