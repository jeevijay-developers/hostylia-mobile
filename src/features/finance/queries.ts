/**
 * Finance reads (role-agnostic: Hostel Admin Finance tab and the Accountant
 * portal). Every read is a plain client query with the caller's JWT, exactly
 * as web does (src/lib/property-finance.ts, PaymentHistoryPanel,
 * listPropertyInvoices: a server fn that only forwards the user-JWT client,
 * InvoiceDetailDialog, DepositLedgerPanel), so RLS is the boundary:
 * invoices → can_view_invoices, payments + deposit ledger → can_view_payments,
 * refunds → can_manage_refunds.
 *
 * - S3 (V2-PLAN §1): embedded students are limited to `full_name` +
 *   `admission_number`; a name search resolves matching student ids only.
 *   There is no secure view in the live DB yet, so nothing here widens the
 *   accountant's existing student reads.
 * - Lists are paged in the database (range + exact count, 20 per page) and
 *   load more on scroll. Totals read every row in 1000-row pages up to
 *   20 000 rows, then refuse (`TooManyRowsError` → web hand-off).
 * - Keys are `staffKey(tenant, property, domain, …)`: `finance` (invoices,
 *   payments, ledger; refreshed by the shell's invoices realtime channel and
 *   after record cash), `refunds` (REFUND_* notifications) and `reports`
 *   (fn_collection_report / fn_collection_series, shared with Reports).
 */
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { propertyDayStartIso } from "@/lib/property-time";
import { supabase } from "@/lib/supabase";

import { staffKey } from "@/features/staff/keys";
import { readAll } from "@/features/staff/shared/read-all";
import type { StaffToday } from "@/features/staff/shared/today";

import {
  fetchStudentFinanceDirectory,
  fetchStudentFinanceLabels,
  isNotDeployedError,
  type StudentFinanceLabel,
} from "@/lib/db.pending";

import type { FinanceScope } from "./access";
import {
  COUNTED_REFUND_STATUSES,
  FINANCE_PAGE_SIZE,
  FINANCE_ROW_LIMIT,
  INVOICE_SORTS,
  mergeTransactions,
  NOT_SIMULATED_FILTER,
  OPEN_INVOICE_STATUSES,
  PAYMENT_SORTS,
  PAYMENT_STATUS_GROUPS,
  summariseDues,
  summariseRefunds,
  TRANSACTIONS_LIMIT,
  type DateRange,
  type DuesSummary,
  type FinanceInvoiceRow,
  type FinancePaymentRow,
  type FinanceTransaction,
  type InvoiceListFilters,
  type LedgerEntry,
  type PaymentListFilters,
  type RefundsSummary,
} from "./model";
import { fillStudentEmbeds, nameAndAdmissionEmbed, nameEmbed } from "./student-labels";

const STALE = 60_000;
/** Never matches: keeps an `in` list valid when a name search found nobody. */
const NO_ID = "00000000-0000-0000-0000-000000000000";
/** Web limits a name search to 200 matching residents. */
const SEARCH_STUDENT_LIMIT = 200;

interface Page<T> {
  rows: T[];
  total: number;
  nextOffset: number | null;
}

function nextOffset(from: number, got: number, total: number): number | null {
  const next = from + got;
  return got === FINANCE_PAGE_SIZE && next < total ? next : null;
}

/**
 * Ids of the property's residents whose name or admission number matches (S3: ids only). Admins and
 * Wardens match through the base table. A finance-only Accountant reads no students rows since B25,
 * so when the table finds nothing the finance directory (live + archived) is asked; before B25 that
 * RPC is missing and the result is the table's (the old behaviour).
 */
async function matchingStudentIds(propertyId: string, q: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("students")
    .select("id")
    .eq("property_id", propertyId)
    .or(`full_name.ilike.%${q}%,admission_number.ilike.%${q}%`)
    .limit(SEARCH_STUDENT_LIMIT);
  if (error) throw new Error(error.message);
  const direct = (data ?? []).map((s) => s.id);
  if (direct.length > 0) return direct;
  try {
    const pages = await Promise.all(
      (["ALL", "ARCHIVED"] as const).map((filter) =>
        fetchStudentFinanceDirectory({ propertyId, search: q, filter, sort: "NAME", offset: 0, limit: 100 }),
      ),
    );
    return pages.flatMap((p) => p.rows.map((r) => r.studentId));
  } catch (e) {
    if (isNotDeployedError(e)) return [];
    throw e;
  }
}

function idList(ids: readonly string[]): string {
  return ids.length > 0 ? ids.join(",") : NO_ID;
}

// ─── KPIs ────────────────────────────────────────────────────────────────────

/** Outstanding balances on open invoices (web usePropertyDuesSummary). */
export function useDuesSummary({ tenantId, propertyId }: FinanceScope, day: StaffToday, enabled = true) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "dues-summary", day.today),
    enabled: enabled && !!propertyId && day.isReady,
    staleTime: STALE,
    queryFn: async (): Promise<DuesSummary> => {
      if (!propertyId) return summariseDues([], day.today);
      const rows = await readAll(
        (from, to, withCount) =>
          supabase
            .from("invoices")
            .select("id, student_id, balance_paise, due_date", withCount ? { count: "exact" } : undefined)
            .eq("property_id", propertyId)
            .is("deleted_at", null)
            .in("status", [...OPEN_INVOICE_STATUSES])
            .gt("balance_paise", 0)
            .order("id", { ascending: true })
            .range(from, to),
        { limit: FINANCE_ROW_LIMIT },
      );
      return summariseDues(rows as Array<{ student_id: string; balance_paise: number; due_date: string }>, day.today);
    },
  });
}

/** Refund requests raised this property month (web usePropertyRefundsSummary). */
export function useRefundsSummary({ tenantId, propertyId }: FinanceScope, day: StaffToday, enabled = true) {
  const month = day.today.slice(0, 7);
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "refunds", "summary", month),
    enabled: enabled && !!propertyId && day.isReady,
    staleTime: STALE,
    queryFn: async (): Promise<RefundsSummary> => {
      if (!propertyId) return summariseRefunds([]);
      const rows = await readAll(
        (from, to, withCount) =>
          supabase
            .from("refunds")
            .select("id, amount_paise, status", withCount ? { count: "exact" } : undefined)
            .eq("property_id", propertyId)
            .in("status", [...COUNTED_REFUND_STATUSES])
            .gte("initiated_at", propertyDayStartIso(`${month}-01`, day.tz))
            .order("id", { ascending: true })
            .range(from, to),
        { limit: FINANCE_ROW_LIMIT },
      );
      return summariseRefunds(rows as Array<{ amount_paise: number; status: string }>);
    },
  });
}

/**
 * The latest payments (test payments excluded) and refund requests, newest
 * first (web usePropertyTransactions). A kind the caller may not read is not
 * queried, so it never shows up as an RLS-trimmed list.
 */
export function useRecentTransactions(
  { tenantId, propertyId }: FinanceScope,
  kinds: { payments: boolean; refunds: boolean },
) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "transactions", kinds.payments, kinds.refunds),
    enabled: !!propertyId && (kinds.payments || kinds.refunds),
    staleTime: STALE,
    queryFn: async (): Promise<FinanceTransaction[]> => {
      if (!propertyId) return [];
      const [payments, refunds] = await Promise.all([
        kinds.payments
          ? supabase
              .from("payments")
              .select(
                "id, payment_number, amount_paise, status, mode, paid_at, created_at, student_id, invoice_id, students(full_name), invoices(fee_plans(name))",
              )
              .eq("property_id", propertyId)
              .or(NOT_SIMULATED_FILTER)
              .order("created_at", { ascending: false })
              .limit(TRANSACTIONS_LIMIT)
          : null,
        kinds.refunds
          ? supabase
              .from("refunds")
              .select("id, refund_number, amount_paise, status, mode, initiated_at, student_id, students(full_name)")
              .eq("property_id", propertyId)
              .neq("status", "DRAFT")
              .order("initiated_at", { ascending: false })
              .limit(TRANSACTIONS_LIMIT)
          : null,
      ]);
      if (payments?.error) throw new Error(payments.error.message);
      if (refunds?.error) throw new Error(refunds.error.message);
      // A finance-only Accountant reads no students rows (S3 / B25): names from the labels RPC.
      const [paymentRows, refundRows] = await Promise.all([
        fillStudentEmbeds(payments?.data ?? [], nameEmbed),
        fillStudentEmbeds(refunds?.data ?? [], nameEmbed),
      ]);
      const items: FinanceTransaction[] = [];
      for (const p of paymentRows) {
        items.push({
          key: `pay-${p.id}`,
          kind: "PAYMENT",
          id: p.id,
          number: p.payment_number || "—",
          studentId: p.student_id,
          name: p.students?.full_name ?? null,
          planName: p.invoices?.fee_plans?.name ?? null,
          hasInvoice: !!p.invoice_id,
          mode: p.mode,
          amountPaise: p.amount_paise,
          at: p.paid_at ?? p.created_at,
          status: p.status,
        });
      }
      for (const r of refundRows) {
        items.push({
          key: `ref-${r.id}`,
          kind: "REFUND",
          id: r.id,
          number: r.refund_number || "—",
          studentId: r.student_id,
          name: r.students?.full_name ?? null,
          planName: null,
          hasInvoice: false,
          mode: r.mode,
          amountPaise: r.amount_paise,
          at: r.initiated_at,
          status: r.status,
        });
      }
      return mergeTransactions(items);
    },
  });
}

// ─── Outstanding dues ────────────────────────────────────────────────────────

export interface DueRow {
  id: string;
  invoice_number: string;
  student_id: string;
  status: string;
  fee_plan_id: string | null;
  due_date: string;
  total_paise: number;
  balance_paise: number;
  students: { full_name: string; admission_number: string | null } | null;
  allocations: { rooms: { room_number: string } | null; beds: { code: string } | null } | null;
}

const DUE_COLUMNS =
  "id, invoice_number, student_id, status, fee_plan_id, due_date, total_paise, balance_paise, students(full_name, admission_number), allocations(rooms(room_number), beds(code))";

/** Open invoices with a balance, oldest due date first (web usePropertyDuesList), paged in the database. */
export function useDuesList({ tenantId, propertyId }: FinanceScope, q: string, enabled = true) {
  return useInfiniteQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "dues-list", q),
    enabled: enabled && !!propertyId,
    staleTime: STALE,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    getNextPageParam: (last: Page<DueRow>) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<Page<DueRow>> => {
      if (!propertyId) return { rows: [], total: 0, nextOffset: null };
      let query = supabase
        .from("invoices")
        .select(DUE_COLUMNS, { count: "exact" })
        .eq("property_id", propertyId)
        .is("deleted_at", null)
        .in("status", [...OPEN_INVOICE_STATUSES])
        .gt("balance_paise", 0);
      if (q) {
        const ids = await matchingStudentIds(propertyId, q);
        query = query.or(`invoice_number.ilike.%${q}%,student_id.in.(${idList(ids)})`);
      }
      const { data, error, count } = await query
        .order("due_date", { ascending: true })
        .order("id", { ascending: true })
        .range(pageParam, pageParam + FINANCE_PAGE_SIZE - 1);
      if (error) throw new Error(error.message);
      const rows = await fillStudentEmbeds((data ?? []) as DueRow[], nameAndAdmissionEmbed);
      const total = count ?? 0;
      return { rows, total, nextOffset: nextOffset(pageParam, rows.length, total) };
    },
  });
}

// ─── Invoices ────────────────────────────────────────────────────────────────

const INVOICE_COLUMNS =
  "id, invoice_number, student_id, fee_plan_id, billing_period_start, billing_period_end, issue_date, due_date, status, total_paise, paid_paise, balance_paise, notes, students(full_name, admission_number), fee_plans(name), allocations(rooms(room_number), beds(code))";

/**
 * The filtered, sorted invoice query (web listPropertyInvoices), without the
 * range. `ids` = residents matching the search (resolved once by the caller).
 */
function invoiceQuery(propertyId: string, f: InvoiceListFilters, ids: readonly string[], withCount: boolean) {
  const sort = INVOICE_SORTS[f.sort];
  let query = supabase
    .from("invoices")
    .select(INVOICE_COLUMNS, withCount ? { count: "exact" } : undefined)
    .eq("property_id", propertyId)
    .is("deleted_at", null);
  if (f.status === "OUTSTANDING") {
    query = query.gt("balance_paise", 0).not("status", "in", "(PAID,VOID,REFUNDED)");
  } else if (f.status !== "ALL") {
    query = query.eq("status", f.status);
  }
  if (f.q) query = query.or(`invoice_number.ilike.%${f.q}%,student_id.in.(${idList(ids)})`);
  if (f.issued) query = query.gte("issue_date", f.issued.from).lte("issue_date", f.issued.to);
  return query
    .order(sort.column, { ascending: sort.ascending })
    // Tie-breakers keep paging stable when many rows share a date or amount.
    .order("invoice_number", { ascending: false })
    .order("id", { ascending: true });
}

export function useInvoiceList({ tenantId, propertyId }: FinanceScope, f: InvoiceListFilters, enabled = true) {
  return useInfiniteQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "invoices", f.status, f.sort, f.q, f.issued?.from ?? null, f.issued?.to ?? null),
    enabled: enabled && !!propertyId,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    getNextPageParam: (last: Page<FinanceInvoiceRow>) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<Page<FinanceInvoiceRow>> => {
      if (!propertyId) return { rows: [], total: 0, nextOffset: null };
      const ids = f.q ? await matchingStudentIds(propertyId, f.q) : [];
      const { data, error, count } = await invoiceQuery(propertyId, f, ids, true).range(
        pageParam,
        pageParam + FINANCE_PAGE_SIZE - 1,
      );
      if (error) throw new Error(error.message);
      const rows = await fillStudentEmbeds((data ?? []) as FinanceInvoiceRow[], nameAndAdmissionEmbed);
      const total = count ?? 0;
      return { rows, total, nextOffset: nextOffset(pageParam, rows.length, total) };
    },
  });
}

/** Web exports up to 5000 matching invoices in one call; the phone refuses above that. */
export const INVOICE_EXPORT_LIMIT = 5000;

/** Every invoice matching the filters, for the CSV (RLS-scoped; TooManyRowsError above the limit). */
export async function fetchAllInvoices(propertyId: string, f: InvoiceListFilters): Promise<FinanceInvoiceRow[]> {
  // Resolve the name search once, not per page.
  const ids = f.q ? await matchingStudentIds(propertyId, f.q) : [];
  const rows = await readAll((from, to, withCount) => invoiceQuery(propertyId, f, ids, withCount).range(from, to), {
    limit: INVOICE_EXPORT_LIMIT,
  });
  return fillStudentEmbeds(rows as FinanceInvoiceRow[], nameAndAdmissionEmbed);
}

const INVOICE_DETAIL_COLUMNS =
  "id, invoice_number, student_id, fee_plan_id, issue_date, due_date, billing_period_start, billing_period_end, status, subtotal_paise, discount_paise, tax_paise, late_fee_paise, total_paise, paid_paise, refunded_paise, deposit_adjusted_paise, balance_paise, gst_invoice, notes, void_reason, created_at, students(full_name, admission_number), fee_plans(name), allocations(rooms(room_number), beds(code))";

/** One invoice of the active property (web InvoiceDetailDialog) and the payments against it. null = not found here. */
export function useInvoiceDetail({ tenantId, propertyId }: FinanceScope, invoiceId: string | null, canViewPayments: boolean) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "invoice", invoiceId, canViewPayments),
    enabled: !!propertyId && !!invoiceId,
    staleTime: 30_000,
    queryFn: async () => {
      if (!propertyId || !invoiceId) return null;
      const [invRes, payRes] = await Promise.all([
        supabase
          .from("invoices")
          .select(INVOICE_DETAIL_COLUMNS)
          .eq("id", invoiceId)
          .eq("property_id", propertyId)
          .is("deleted_at", null)
          .maybeSingle(),
        canViewPayments
          ? supabase
              .from("payments")
              .select("id, payment_number, mode, amount_paise, status, provider, paid_at, created_at")
              .eq("invoice_id", invoiceId)
              .eq("property_id", propertyId)
              .order("paid_at", { ascending: false, nullsFirst: false })
              .order("created_at", { ascending: false })
          : null,
      ]);
      if (invRes.error) throw new Error(invRes.error.message);
      if (payRes?.error) throw new Error(payRes.error.message);
      if (!invRes.data) return null;
      const [invoice] = await fillStudentEmbeds([invRes.data], nameAndAdmissionEmbed);
      return { invoice, payments: payRes?.data ?? [] };
    },
  });
}

export type FinanceInvoiceDetail = NonNullable<NonNullable<ReturnType<typeof useInvoiceDetail>["data"]>>;

// ─── Payments ────────────────────────────────────────────────────────────────

const PAYMENT_COLUMNS =
  "id, payment_number, mode, amount_paise, status, provider, paid_at, created_at, offline_reference, student_id, invoice_id, students(full_name, admission_number), invoices(invoice_number)";

export function usePaymentList({ tenantId, propertyId }: FinanceScope, f: PaymentListFilters, day: StaffToday, enabled = true) {
  return useInfiniteQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "payments", f.status, f.mode, f.sort, f.q, f.todayOnly ? day.today : null),
    enabled: enabled && !!propertyId && (!f.todayOnly || day.isReady),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    getNextPageParam: (last: Page<FinancePaymentRow>) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<Page<FinancePaymentRow>> => {
      if (!propertyId) return { rows: [], total: 0, nextOffset: null };
      const sort = PAYMENT_SORTS[f.sort];
      let query = supabase.from("payments").select(PAYMENT_COLUMNS, { count: "exact" }).eq("property_id", propertyId);
      const group = PAYMENT_STATUS_GROUPS[f.status];
      if (f.todayOnly) {
        // Today's successful payments (web onlyCapturedToday), on the property clock.
        query = query.eq("status", "CAPTURED").or(NOT_SIMULATED_FILTER).gte("paid_at", day.dayStartIso).lt("paid_at", day.dayEndIso);
      } else if (group) {
        query = query.in("status", [...group]);
      }
      if (f.mode !== "ALL") query = query.eq("mode", f.mode);
      if (f.q) {
        const ids = await matchingStudentIds(propertyId, f.q);
        query = query.or(`payment_number.ilike.%${f.q}%,student_id.in.(${idList(ids)})`);
      }
      query =
        sort.column === "paid_at"
          ? query.order("paid_at", { ascending: sort.ascending, nullsFirst: false })
          : query.order(sort.column, { ascending: sort.ascending });
      const { data, error, count } = await query
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(pageParam, pageParam + FINANCE_PAGE_SIZE - 1);
      if (error) throw new Error(error.message);
      const rows = await fillStudentEmbeds((data ?? []) as FinancePaymentRow[], nameAndAdmissionEmbed);
      const total = count ?? 0;
      return { rows, total, nextOffset: nextOffset(pageParam, rows.length, total) };
    },
  });
}

// `metadata` also holds the gateway's own payload (payer phone / email), so only the review keys are read (S3).
const PAYMENT_DETAIL_COLUMNS =
  "id, payment_number, mode, amount_paise, currency, status, provider, provider_payment_ref, paid_at, created_at, offline_reference, cheque_date, notes, student_id, invoice_id, needs_reconciliation:metadata->needs_reconciliation, reconciliation_reason:metadata->reconciliation_reason, overpaid_paise:metadata->overpaid_paise, external_refunds:metadata->external_refunds, activation_error:metadata->activation_error, students(full_name, admission_number), invoices(id, invoice_number, status, total_paise, paid_paise, balance_paise, due_date)";

/** One payment of the active property (web receipt row) plus, with refunds access, its refunds. null = not found here. */
export function usePaymentDetail({ tenantId, propertyId }: FinanceScope, paymentId: string | null, canViewRefunds: boolean) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "payment", paymentId, canViewRefunds),
    enabled: !!propertyId && !!paymentId,
    staleTime: 30_000,
    queryFn: async () => {
      if (!propertyId || !paymentId) return null;
      const [payRes, refundRes] = await Promise.all([
        supabase.from("payments").select(PAYMENT_DETAIL_COLUMNS).eq("id", paymentId).eq("property_id", propertyId).maybeSingle(),
        canViewRefunds
          ? supabase
              .from("refunds")
              .select("id, refund_number, amount_paise, status, initiated_at")
              .eq("payment_id", paymentId)
              .eq("property_id", propertyId)
              .order("initiated_at", { ascending: false })
          : null,
      ]);
      if (payRes.error) throw new Error(payRes.error.message);
      if (refundRes?.error) throw new Error(refundRes.error.message);
      if (!payRes.data) return null;
      const [payment] = await fillStudentEmbeds([payRes.data], nameAndAdmissionEmbed);
      return { payment, refunds: refundRes?.data ?? [] };
    },
  });
}

export type FinancePaymentDetail = NonNullable<NonNullable<ReturnType<typeof usePaymentDetail>["data"]>>;

// ─── Revenue & Collections series ────────────────────────────────────────────

export interface SeriesPoint {
  period: string;
  receivedPaise: number;
  refundedPaise: number;
  collectedPaise: number;
}

/**
 * fn_collection_series (SECURITY INVOKER, web getCollectionSeries): what was
 * collected on invoices issued in the period, per day or month, net of
 * completed refunds. Invoice-cohort based, NOT cash by payment date.
 */
export function useCollectionSeries(
  { tenantId, propertyId }: FinanceScope,
  range: DateRange,
  granularity: "day" | "month",
  enabled = true,
) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "reports", "series", granularity, range.from, range.to),
    enabled: enabled && !!propertyId,
    staleTime: STALE,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<SeriesPoint[]> => {
      if (!propertyId) return [];
      const { data, error } = await supabase.rpc("fn_collection_series", {
        p_property_id: propertyId,
        p_from: range.from,
        p_to: range.to,
        p_granularity: granularity,
      });
      if (error) throw new Error(error.message);
      return (data ?? []).map((r) => ({
        period: String(r.period).slice(0, 10),
        receivedPaise: Number(r.received_paise ?? 0),
        refundedPaise: Number(r.refunded_paise ?? 0),
        collectedPaise: Number(r.collected_paise ?? 0),
      }));
    },
  });
}

// ─── Deposit ledger ──────────────────────────────────────────────────────────

export interface LedgerStudent {
  id: string;
  full_name: string;
  admission_number: string | null;
  allocationId: string | null;
  room: string | null;
}

/** A ledger row from the finance label: the ledger hangs off the ACTIVE allocation. */
function ledgerStudentFromLabel(l: StudentFinanceLabel): LedgerStudent {
  const isActiveStay = l.allocationStatus === "ACTIVE";
  return {
    id: l.studentId,
    full_name: l.fullName,
    admission_number: l.admissionNumber,
    allocationId: isActiveStay ? l.allocationId : null,
    room: isActiveStay ? l.roomNumber : null,
  };
}

/** Active residents to pick a ledger for (web DepositLedgerPanel: ACTIVE students), searchable, paged. */
export function useLedgerStudents({ tenantId, propertyId }: FinanceScope, q: string, enabled = true) {
  return useInfiniteQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "ledger-students", q),
    enabled: enabled && !!propertyId,
    staleTime: STALE,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    getNextPageParam: (last: Page<LedgerStudent>) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<Page<LedgerStudent>> => {
      if (!propertyId) return { rows: [], total: 0, nextOffset: null };
      // S3 / B25: the finance directory (a finance-only Accountant reads no students rows); the direct
      // read below is the pre-B25 fallback, when the RPC is not deployed and the old policy still is.
      try {
        const page = await fetchStudentFinanceDirectory({
          propertyId,
          search: q,
          filter: "ACTIVE",
          sort: "NAME",
          offset: pageParam,
          limit: FINANCE_PAGE_SIZE,
        });
        const rows = page.rows.map(ledgerStudentFromLabel);
        return { rows, total: page.total, nextOffset: nextOffset(pageParam, rows.length, page.total) };
      } catch (e) {
        if (!isNotDeployedError(e)) throw e;
      }
      let query = supabase
        .from("students")
        // S3: name + admission number only, plus the allocation the ledger hangs off.
        .select("id, full_name, admission_number, allocations(id, status, rooms(room_number))", { count: "exact" })
        .eq("property_id", propertyId)
        .eq("status", "ACTIVE")
        .is("deleted_at", null);
      if (q) query = query.or(`full_name.ilike.%${q}%,admission_number.ilike.%${q}%`);
      const { data, error, count } = await query
        .order("full_name", { ascending: true })
        .order("id", { ascending: true })
        .range(pageParam, pageParam + FINANCE_PAGE_SIZE - 1);
      if (error) throw new Error(error.message);
      const rows = (data ?? []).map((s): LedgerStudent => {
        const active = (s.allocations ?? []).find((a) => a.status === "ACTIVE") ?? null;
        return {
          id: s.id,
          full_name: s.full_name,
          admission_number: s.admission_number,
          allocationId: active?.id ?? null,
          room: active?.rooms?.room_number ?? null,
        };
      });
      const total = count ?? 0;
      return { rows, total, nextOffset: nextOffset(pageParam, rows.length, total) };
    },
  });
}

/** A resident's ledger: the active allocation's entries (web), else every entry of the student. */
export function useDepositLedger({ tenantId, propertyId }: FinanceScope, studentId: string | null, allocationId: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "deposit-ledger", studentId, allocationId),
    enabled: !!propertyId && !!studentId,
    staleTime: 30_000,
    queryFn: async (): Promise<LedgerEntry[]> => {
      if (!propertyId || !studentId) return [];
      const rows = await readAll(
        (from, to, withCount) => {
          let query = supabase
            .from("deposit_ledger_entries")
            .select("id, entry_type, direction, amount_paise, description, created_at", withCount ? { count: "exact" } : undefined)
            .eq("property_id", propertyId);
          query = allocationId ? query.eq("allocation_id", allocationId) : query.eq("student_id", studentId);
          return query.order("created_at", { ascending: false }).order("id", { ascending: true }).range(from, to);
        },
        { limit: FINANCE_ROW_LIMIT },
      );
      return rows as LedgerEntry[];
    },
  });
}

/** Provisional move-out refund of the active allocation (RPC provisional_refund_paise, as web previewMoveOut). */
export function useProvisionalRefund({ tenantId, propertyId }: FinanceScope, allocationId: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "provisional-refund", allocationId),
    enabled: !!propertyId && !!allocationId,
    staleTime: STALE,
    queryFn: async (): Promise<number> => {
      if (!allocationId) return 0;
      const { data, error } = await supabase.rpc("provisional_refund_paise", { p_allocation_id: allocationId });
      if (error) throw new Error(error.message);
      return Number(data ?? 0);
    },
  });
}

/** One active-property resident for a deep-linked ledger (S3: name, admission number, active allocation). null = not here. */
export function useLedgerStudent({ tenantId, propertyId }: FinanceScope, studentId: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "ledger-student", studentId),
    enabled: !!propertyId && !!studentId,
    staleTime: STALE,
    queryFn: async (): Promise<LedgerStudent | null> => {
      if (!propertyId || !studentId) return null;
      try {
        const [label] = await fetchStudentFinanceLabels([studentId]);
        return label && label.propertyId === propertyId && !label.isArchived ? ledgerStudentFromLabel(label) : null;
      } catch (e) {
        if (!isNotDeployedError(e)) throw e;
      }
      const { data, error } = await supabase
        .from("students")
        .select("id, full_name, admission_number, allocations(id, status, rooms(room_number))")
        .eq("id", studentId)
        .eq("property_id", propertyId)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      const active = (data.allocations ?? []).find((a) => a.status === "ACTIVE") ?? null;
      return {
        id: data.id,
        full_name: data.full_name,
        admission_number: data.admission_number,
        allocationId: active?.id ?? null,
        room: active?.rooms?.room_number ?? null,
      };
    },
  });
}
