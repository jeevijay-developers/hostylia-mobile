/**
 * Finance read-view rules (role-agnostic: Hostel Admin Finance tab and the
 * Accountant portal). Pure ports of web src/lib/property-finance.ts,
 * src/lib/finance.ts (INVOICE_FILTER_OPTIONS / resolveInvoiceFilter),
 * src/components/finance/{invoice-sort.ts, PaymentHistoryPanel.tsx,
 * DepositLedgerPanel.tsx, RevenueWorkspace.tsx} and src/lib/report-range.ts.
 *
 * Money is integer paise everywhere; nothing here formats or rounds money.
 * Dates are "YYYY-MM-DD" keys on the PROPERTY clock (plan D6). Web uses IST;
 * every live property is on IST, so the figures match.
 */
import {
  ArrowDownLeft,
  ArrowUpRight,
  Ban,
  CircleCheck,
  Clock,
  Hourglass,
  PiggyBank,
  RotateCcw,
  TriangleAlert,
  Undo2,
  type LucideIcon,
} from "lucide-react-native";

import { z } from "zod";

import { shiftDateKey } from "@/lib/property-time";
import type { StatusTone } from "@/theme/status";

// ─── Shared rules ────────────────────────────────────────────────────────────

/**
 * Invoice statuses that can still carry a balance (web OPEN_INVOICE_STATUSES):
 * a partial refund re-opens the balance, so PARTIALLY_REFUNDED counts too.
 */
export const OPEN_INVOICE_STATUSES = ["ISSUED", "PARTIALLY_PAID", "PARTIALLY_REFUNDED", "OVERDUE"] as const;

/** Statuses record_manual_payment accepts (web PAYABLE_INVOICE_STATUSES). */
export const PAYABLE_INVOICE_STATUSES: readonly string[] = ["ISSUED", "PARTIALLY_PAID", "OVERDUE"];

export function isPayableInvoice(row: { status: string; balance_paise: number }): boolean {
  return PAYABLE_INVOICE_STATUSES.includes(row.status) && row.balance_paise > 0;
}

/** Refund requests that are live or done (web COUNTED_REFUND_STATUSES). */
export const COUNTED_REFUND_STATUSES = [
  "PENDING_VERIFICATION",
  "PENDING_APPROVAL",
  "APPROVED",
  "PROCESSING",
  "COMPLETED",
] as const;
const AWAITING_REFUND_STATUSES: readonly string[] = ["PENDING_VERIFICATION", "PENDING_APPROVAL"];

/**
 * Collected = not a simulated test payment. Manual payments carry provider
 * NULL, so a bare `neq` would drop every cash payment (web NOT_SIMULATED).
 */
export const NOT_SIMULATED_FILTER = "provider.is.null,provider.neq.simulated";

/** Rows per page in every finance list (web PAGE_SIZE / PAYMENTS_PAGE_SIZE). */
export const FINANCE_PAGE_SIZE = 20;
/** Rows a phone may pull for a total or an export; above it → web hand-off. */
export const FINANCE_ROW_LIMIT = 20_000;
/** Recent transactions on the Finance home (web TRANSACTIONS_LIMIT). */
export const TRANSACTIONS_LIMIT = 6;
/** Oldest dues on the Finance home (web DUES_PAGE). */
export const DUES_PREVIEW = 5;

/**
 * PostgREST `.or()` treats , ( ) as syntax and % * \ as wildcards / escapes:
 * keep search text to plain characters (web cleanSearch).
 */
export function cleanSearch(value: string): string {
  return value.replace(/[,()%*\\]/g, " ").replace(/\s+/g, " ").trim();
}

/** Whole days from `todayKey` to `dateKey` (negative once it has passed). */
export function daysFrom(todayKey: string, dateKey: string): number {
  const a = Date.parse(`${todayKey}T00:00:00Z`);
  const b = Date.parse(`${dateKey.slice(0, 10)}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

// ─── Dues ────────────────────────────────────────────────────────────────────

export interface DuesSummary {
  /** Sum of balance_paise over open invoices. */
  pendingPaise: number;
  pendingResidents: number;
  openInvoices: number;
  /** Open invoices due today … today + 6. Already-overdue ones are not included. */
  weekPaise: number;
  weekResidents: number;
  /** "YYYY-MM-DD", the last day of the week window. */
  weekEnd: string;
  /** Open invoices whose due date has passed. */
  overduePaise: number;
  overdueInvoices: number;
}

/** Web usePropertyDuesSummary over the open invoices with a balance. */
export function summariseDues(
  rows: ReadonlyArray<{ student_id: string; balance_paise: number; due_date: string }>,
  todayKey: string,
): DuesSummary {
  const weekEnd = shiftDateKey(todayKey, 6);
  const all = new Set<string>();
  const week = new Set<string>();
  let pendingPaise = 0;
  let weekPaise = 0;
  let overduePaise = 0;
  let overdueInvoices = 0;
  for (const r of rows) {
    pendingPaise += r.balance_paise;
    all.add(r.student_id);
    const due = r.due_date.slice(0, 10);
    if (due < todayKey) {
      overduePaise += r.balance_paise;
      overdueInvoices += 1;
    } else if (due <= weekEnd) {
      weekPaise += r.balance_paise;
      week.add(r.student_id);
    }
  }
  return {
    pendingPaise,
    pendingResidents: all.size,
    openInvoices: rows.length,
    weekPaise,
    weekResidents: week.size,
    weekEnd,
    overduePaise,
    overdueInvoices,
  };
}

/** v_invoice_aging buckets ("paid" never reaches a dues row). */
export type DueAging = "current" | "0-30" | "31-60" | "60+";

/** Same CASE as v_invoice_aging, on the property calendar. */
export function dueAging(dueDate: string, todayKey: string): { bucket: DueAging; daysOverdue: number } {
  const days = Math.max(0, -daysFrom(todayKey, dueDate));
  if (dueDate.slice(0, 10) >= todayKey) return { bucket: "current", daysOverdue: 0 };
  if (days <= 30) return { bucket: "0-30", daysOverdue: days };
  if (days <= 60) return { bucket: "31-60", daysOverdue: days };
  return { bucket: "60+", daysOverdue: days };
}

export const DUE_AGING_VISUAL: Readonly<Record<DueAging, { tone: StatusTone; icon: LucideIcon }>> = {
  current: { tone: "info", icon: Clock },
  "0-30": { tone: "warning", icon: Hourglass },
  "31-60": { tone: "warning", icon: Hourglass },
  "60+": { tone: "danger", icon: TriangleAlert },
};

// ─── Refunds (MTD) ───────────────────────────────────────────────────────────

export interface RefundsSummary {
  paise: number;
  requests: number;
  completed: number;
  awaitingApproval: number;
}

/** Web usePropertyRefundsSummary over this month's counted requests. */
export function summariseRefunds(rows: ReadonlyArray<{ amount_paise: number; status: string }>): RefundsSummary {
  return {
    paise: rows.reduce((s, r) => s + r.amount_paise, 0),
    requests: rows.length,
    completed: rows.filter((r) => r.status === "COMPLETED").length,
    awaitingApproval: rows.filter((r) => AWAITING_REFUND_STATUSES.includes(r.status)).length,
  };
}

// ─── Payment that staff must check ───────────────────────────────────────────

/**
 * The review keys of `payments.metadata`, written by web migration
 * 20261226090000 (fn_record_gateway_payment, fn_flag_external_refund). Any
 * other shape counts as "not set".
 */
const paymentReviewSchema = z.object({
  needs_reconciliation: z.literal(true),
  reconciliation_reason: z.string().nullable().catch(null),
  overpaid_paise: z.number().int().nullable().catch(null),
  external_refunds: z.array(z.object({ amount_paise: z.number().int() })).catch([]),
  activation_error: z.string().nullable().catch(null),
});

export interface PaymentReviewLine {
  /** Under `finance.paymentDetail.review`. */
  key: string;
  /** The extra or refunded amount, when the line names one. */
  amountPaise: number | null;
}

/** What to check on a flagged payment, most important first; empty when it is not flagged. */
export function paymentReviewLines(payment: object): PaymentReviewLine[] {
  const parsed = paymentReviewSchema.safeParse(payment);
  if (!parsed.success) return [];
  const m = parsed.data;
  const lines: PaymentReviewLine[] = [];
  const overpaid = m.overpaid_paise ?? 0;
  const refunded = m.external_refunds.reduce((sum, r) => sum + r.amount_paise, 0);
  if (m.reconciliation_reason === "invoice_not_payable") lines.push({ key: "invoice_not_payable", amountPaise: null });
  // A later flag replaces the reason but keeps the excess, so the amount decides.
  else if (overpaid > 0) lines.push({ key: "exceeds_balance", amountPaise: overpaid });
  if (m.reconciliation_reason === "stale_order") lines.push({ key: "stale_order", amountPaise: null });
  if (m.reconciliation_reason === "activation_failed" || m.activation_error) {
    lines.push({ key: "activation_failed", amountPaise: null });
  }
  if (refunded > 0) lines.push({ key: "refunded_outside_app", amountPaise: refunded });
  else if (m.reconciliation_reason === "refunded_outside_app") {
    lines.push({ key: "refunded_outside_app_plain", amountPaise: null });
  }
  return lines.length > 0 ? lines : [{ key: "unknown", amountPaise: null }];
}

// ─── Invoices list ───────────────────────────────────────────────────────────

/** Web INVOICE_FILTER_OPTIONS order; every value but ALL is a stored status. */
export const INVOICE_STATUS_FILTERS = [
  "ALL",
  "ISSUED",
  "VOID",
  "PARTIALLY_PAID",
  "PAID",
  "OVERDUE",
  "PARTIALLY_REFUNDED",
  "REFUNDED",
] as const;
/** Plus OUTSTANDING (anything still owed), the dashboard / Finance home link (web resolveInvoiceFilter). */
export type InvoiceStatusFilter = (typeof INVOICE_STATUS_FILTERS)[number] | "OUTSTANDING";

export function parseInvoiceStatusFilter(raw: unknown): InvoiceStatusFilter {
  const v = typeof raw === "string" ? raw.toUpperCase() : "";
  if (v === "OUTSTANDING") return "OUTSTANDING";
  return (INVOICE_STATUS_FILTERS as readonly string[]).includes(v) ? (v as InvoiceStatusFilter) : "ALL";
}

/** Web INVOICE_SORT_OPTIONS (phone list), whitelisted columns only. */
export const INVOICE_SORTS = {
  newest: { column: "issue_date", ascending: false },
  oldest: { column: "issue_date", ascending: true },
  dueSoonest: { column: "due_date", ascending: true },
  highestBalance: { column: "balance_paise", ascending: false },
  highestAmount: { column: "total_paise", ascending: false },
  number: { column: "invoice_number", ascending: true },
} as const;
export type InvoiceSort = keyof typeof INVOICE_SORTS;
export const INVOICE_SORT_KEYS = Object.keys(INVOICE_SORTS) as InvoiceSort[];

/**
 * Issue-date periods for the invoice list (the "period" filter; web's
 * Reports drill-down passes the same `issue_from` / `issue_to` bounds).
 * Resolved on the property calendar by `invoicePeriodRange`.
 */
export const INVOICE_PERIODS = ["ALL", "thisMonth", "lastMonth", "last3Months", "thisYear"] as const;
export type InvoicePeriod = (typeof INVOICE_PERIODS)[number];

/** Issue-date bounds (inclusive "YYYY-MM-DD") of a period; null = all time. */
export function invoicePeriodRange(period: InvoicePeriod, todayKey: string): DateRange | null {
  switch (period) {
    case "ALL":
      return null;
    case "thisMonth":
    case "lastMonth":
    case "thisYear":
      return revenueRange(period, todayKey);
    case "last3Months": {
      // This month and the two before it, from the 1st (web "last 3 months" billing view).
      const [y, m] = todayKey.split("-").map(Number);
      if (y === undefined || m === undefined) return null;
      const startMonth = m - 2;
      const fy = startMonth < 1 ? y - 1 : y;
      const fm = startMonth < 1 ? startMonth + 12 : startMonth;
      return { from: ymd(fy, fm, 1), to: todayKey };
    }
  }
}

export interface InvoiceListFilters {
  status: InvoiceStatusFilter;
  sort: InvoiceSort;
  /** Cleaned search text ("" = none): invoice number or resident name. */
  q: string;
  /** Issue-date bounds from the period filter; null = all time. */
  issued: DateRange | null;
}

export const DEFAULT_INVOICE_FILTERS: InvoiceListFilters = { status: "ALL", sort: "newest", q: "", issued: null };

/** Filters the sheet changed from the defaults (the toolbar badge). */
export function invoiceFilterCount(f: InvoiceListFilters): number {
  return (f.status !== "ALL" ? 1 : 0) + (f.sort !== "newest" ? 1 : 0) + (f.issued ? 1 : 0);
}

export interface FinanceInvoiceRow {
  id: string;
  invoice_number: string;
  student_id: string;
  fee_plan_id: string | null;
  billing_period_start: string | null;
  billing_period_end: string | null;
  issue_date: string;
  due_date: string;
  status: string;
  total_paise: number;
  paid_paise: number;
  balance_paise: number;
  notes: string | null;
  students: { full_name: string; admission_number: string | null } | null;
  fee_plans: { name: string } | null;
  allocations: { rooms: { room_number: string } | null; beds: { code: string } | null } | null;
}

// ─── Payments list ───────────────────────────────────────────────────────────

/** Web STATUS_FILTERS (groups of stored statuses). */
export const PAYMENT_STATUS_GROUPS = {
  ALL: null,
  SUCCESSFUL: ["CAPTURED"],
  PENDING: ["CREATED", "PENDING", "AUTHORIZED"],
  FAILED: ["FAILED", "CANCELLED"],
  REFUNDED: ["PARTIALLY_REFUNDED", "REFUNDED"],
} as const satisfies Record<string, readonly string[] | null>;
export type PaymentStatusGroup = keyof typeof PAYMENT_STATUS_GROUPS;
export const PAYMENT_STATUS_GROUP_KEYS = Object.keys(PAYMENT_STATUS_GROUPS) as PaymentStatusGroup[];

/** Web MODE_FILTERS. */
export const PAYMENT_MODE_FILTERS = ["ALL", "CASH", "UPI", "BANK_TRANSFER", "CHEQUE", "CARD", "NETBANKING", "OTHER"] as const;
export type PaymentModeFilter = (typeof PAYMENT_MODE_FILTERS)[number];

/** Web MOBILE_SORTS. "Date" is paid_at (unpaid attempts last). */
export const PAYMENT_SORTS = {
  newest: { column: "paid_at", ascending: false },
  oldest: { column: "paid_at", ascending: true },
  highest: { column: "amount_paise", ascending: false },
  lowest: { column: "amount_paise", ascending: true },
  number: { column: "payment_number", ascending: true },
} as const;
export type PaymentSort = keyof typeof PAYMENT_SORTS;
export const PAYMENT_SORT_KEYS = Object.keys(PAYMENT_SORTS) as PaymentSort[];

export interface PaymentListFilters {
  status: PaymentStatusGroup;
  mode: PaymentModeFilter;
  sort: PaymentSort;
  q: string;
  /** Today's successful payments only (web `?paidToday=1`, dashboard "Today's collection"). */
  todayOnly: boolean;
}

export const DEFAULT_PAYMENT_FILTERS: PaymentListFilters = {
  status: "ALL",
  mode: "ALL",
  sort: "newest",
  q: "",
  todayOnly: false,
};

export function paymentFilterCount(f: PaymentListFilters): number {
  return (f.status !== "ALL" && !f.todayOnly ? 1 : 0) + (f.mode !== "ALL" ? 1 : 0) + (f.sort !== "newest" ? 1 : 0);
}

export interface FinancePaymentRow {
  id: string;
  payment_number: string;
  mode: string;
  amount_paise: number;
  status: string;
  provider: string | null;
  paid_at: string | null;
  created_at: string;
  offline_reference: string | null;
  student_id: string;
  invoice_id: string | null;
  students: { full_name: string; admission_number: string | null } | null;
  invoices: { invoice_number: string } | null;
}

// ─── Recent transactions ─────────────────────────────────────────────────────

export interface FinanceTransaction {
  key: string;
  kind: "PAYMENT" | "REFUND";
  id: string;
  number: string;
  studentId: string;
  name: string | null;
  /** Fee plan name; null = manual invoice / no invoice / refund. */
  planName: string | null;
  hasInvoice: boolean;
  mode: string | null;
  amountPaise: number;
  at: string;
  status: string;
}

/** Newest first, invalid dates dropped, capped (web usePropertyTransactions). */
export function mergeTransactions(items: readonly FinanceTransaction[], limit = TRANSACTIONS_LIMIT): FinanceTransaction[] {
  return items
    .filter((t) => !Number.isNaN(new Date(t.at).getTime()))
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
    .slice(0, limit);
}

// ─── Deposit ledger ──────────────────────────────────────────────────────────

export type LedgerEntryType =
  | "DEPOSIT_CHARGED"
  | "DEPOSIT_RECEIVED"
  | "DEDUCTION"
  | "ADJUSTMENT"
  | "REFUND_INITIATED"
  | "REFUND_COMPLETED"
  | "REVERSAL";

export type LedgerFilter = "ALL" | "DEPOSIT" | "DEDUCTION" | "REFUND";
export const LEDGER_FILTERS: readonly LedgerFilter[] = ["ALL", "DEPOSIT", "DEDUCTION", "REFUND"];

export interface LedgerEntry {
  id: string;
  entry_type: string;
  direction: string;
  amount_paise: number;
  description: string | null;
  created_at: string;
}

export interface LedgerRow extends LedgerEntry {
  /** Running balance after this entry (computed oldest → newest). */
  balance_paise: number;
}

/** Web categoryOf: ADJUSTMENT / REVERSAL show under "All" only. */
export function ledgerCategory(entryType: string): LedgerFilter | "OTHER" {
  if (entryType === "DEPOSIT_CHARGED" || entryType === "DEPOSIT_RECEIVED") return "DEPOSIT";
  if (entryType === "DEDUCTION") return "DEDUCTION";
  if (entryType === "REFUND_INITIATED" || entryType === "REFUND_COMPLETED") return "REFUND";
  return "OTHER";
}

const signed = (e: LedgerEntry) => (e.direction === "CREDIT" ? e.amount_paise : -e.amount_paise);

/** Newest first, each with the running balance as of that entry (web rowsWithBalance). */
export function ledgerWithBalance(entries: readonly LedgerEntry[]): LedgerRow[] {
  const asc = [...entries].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  let running = 0;
  return asc
    .map((e) => {
      running += signed(e);
      return { ...e, balance_paise: running };
    })
    .reverse();
}

export interface LedgerSummary {
  balancePaise: number;
  deductionsPaise: number;
  refundedPaise: number;
  counts: Record<LedgerFilter, number>;
}

export function summariseLedger(entries: readonly LedgerEntry[]): LedgerSummary {
  const counts: Record<LedgerFilter, number> = { ALL: entries.length, DEPOSIT: 0, DEDUCTION: 0, REFUND: 0 };
  for (const e of entries) {
    const c = ledgerCategory(e.entry_type);
    if (c !== "OTHER" && c !== "ALL") counts[c] += 1;
  }
  return {
    balancePaise: entries.reduce((s, e) => s + signed(e), 0),
    deductionsPaise: entries.filter((e) => e.entry_type === "DEDUCTION").reduce((s, e) => s + e.amount_paise, 0),
    refundedPaise: entries.filter((e) => e.entry_type === "REFUND_COMPLETED").reduce((s, e) => s + e.amount_paise, 0),
    counts,
  };
}

const LEDGER_TYPES = new Set<string>([
  "DEPOSIT_CHARGED",
  "DEPOSIT_RECEIVED",
  "DEDUCTION",
  "ADJUSTMENT",
  "REFUND_INITIATED",
  "REFUND_COMPLETED",
  "REVERSAL",
]);

/** i18n key suffix for an entry type (unknown types read as an adjustment). */
export function ledgerTypeKey(entryType: string): LedgerEntryType {
  return LEDGER_TYPES.has(entryType) ? (entryType as LedgerEntryType) : "ADJUSTMENT";
}

/** Web typeMeta + statusMeta: the row icon / tone and its state (colour + icon + text). */
export function ledgerVisual(entryType: string, direction: string): {
  icon: LucideIcon;
  tone: StatusTone;
  state: "completed" | "processing" | "reversed";
  stateTone: StatusTone;
  stateIcon: LucideIcon;
} {
  const icon =
    entryType === "REVERSAL"
      ? RotateCcw
      : ledgerCategory(entryType) === "DEPOSIT"
        ? PiggyBank
        : ledgerCategory(entryType) === "REFUND"
          ? Undo2
          : direction === "CREDIT"
            ? ArrowDownLeft
            : ArrowUpRight;
  const tone: StatusTone =
    entryType === "REVERSAL"
      ? "danger"
      : ledgerCategory(entryType) === "DEPOSIT"
        ? "success"
        : entryType === "DEDUCTION"
          ? "warning"
          : ledgerCategory(entryType) === "REFUND"
            ? "info"
            : "neutral";
  if (entryType === "REFUND_INITIATED") return { icon, tone, state: "processing", stateTone: "warning", stateIcon: Clock };
  if (entryType === "REVERSAL") return { icon, tone, state: "reversed", stateTone: "neutral", stateIcon: Ban };
  return { icon, tone, state: "completed", stateTone: "success", stateIcon: CircleCheck };
}

// ─── Revenue & Collections periods ───────────────────────────────────────────

export interface DateRange {
  from: string;
  to: string;
}

/** Web FINANCE_PRESETS (Revenue & Collections). */
export const REVENUE_PRESETS = ["today", "thisWeek", "thisMonth", "lastMonth", "thisYear"] as const;
export type RevenuePreset = (typeof REVENUE_PRESETS)[number];

function ymd(y: number, m: number, d: number): string {
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
function lastDayOf(y: number, m: number): number {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** Web todayRange / thisWeekRange (Monday → today) / currentMonthRange / lastMonthRange / thisYearRange. */
export function revenueRange(preset: RevenuePreset, todayKey: string): DateRange {
  const [y, m, d] = todayKey.split("-").map(Number);
  if (y === undefined || m === undefined || d === undefined) return { from: todayKey, to: todayKey };
  switch (preset) {
    case "today":
      return { from: todayKey, to: todayKey };
    case "thisWeek": {
      const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
      return { from: shiftDateKey(todayKey, -(dow === 0 ? 6 : dow - 1)), to: todayKey };
    }
    case "thisMonth":
      return { from: ymd(y, m, 1), to: ymd(y, m, lastDayOf(y, m)) };
    case "lastMonth": {
      const py = m === 1 ? y - 1 : y;
      const pm = m === 1 ? 12 : m - 1;
      return { from: ymd(py, pm, 1), to: ymd(py, pm, lastDayOf(py, pm)) };
    }
    case "thisYear":
      return { from: ymd(y, 1, 1), to: todayKey };
  }
}

/** Days between the range ends (web daySpan: fn_collection_series' own daily limit is 366). */
export function daySpan(range: DateRange): number {
  return daysFrom(range.from, range.to);
}

export const DAILY_SERIES_MAX_DAYS = 366;

/** 78.5 → "78.5%", 33.333 → "33.33%" (web pct). */
export function pctText(value: number): string {
  return `${Number(value.toFixed(2))}%`;
}

/** Rupees with two decimals for CSV cells (web `(paise / 100).toFixed(2)`); exact for integer paise. */
export function paiseToCsv(paise: number): string {
  const sign = paise < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(paise));
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
