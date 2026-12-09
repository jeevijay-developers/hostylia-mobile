/**
 * Finance CSV exports (web InvoicesWorkspace `exportCsv`, RevenueWorkspace
 * and DepositLedgerPanel ExportButton): built on the phone from RLS-scoped
 * reads, written to the private cache and handed to the share sheet
 * (src/lib/csv.ts: formula-injection guard, BOM). Amounts are rupees with two
 * decimals computed from integer paise without floating point.
 */
import type { TFunction } from "i18next";

import type { Formatters } from "@/lib/format";
import { csvFileName, shareCsv, toCsv } from "@/lib/csv";
import { invoiceVisual } from "@/features/fees/model";

import {
  ledgerTypeKey,
  ledgerVisual,
  paiseToCsv,
  pctText,
  type DateRange,
  type InvoiceListFilters,
  type LedgerRow,
} from "./model";
import { fetchAllInvoices } from "./queries";

export type ExportResult = { kind: "empty" } | { kind: "shared"; count: number };

type DayFormatter = (value: string | null | undefined) => string;

/** Every invoice matching the list filters (web: up to 5000; the phone refuses above that). */
export async function exportInvoicesCsv(opts: {
  propertyId: string;
  filters: InvoiceListFilters;
  day: DayFormatter;
  today: string;
  t: TFunction;
}): Promise<ExportResult> {
  const { t, day } = opts;
  const rows = await fetchAllInvoices(opts.propertyId, opts.filters);
  if (rows.length === 0) return { kind: "empty" };
  const headers = [
    t("finance.export.invoiceCols.number"),
    t("finance.export.invoiceCols.resident"),
    t("finance.export.invoiceCols.admission"),
    t("finance.export.invoiceCols.room"),
    t("finance.export.invoiceCols.plan"),
    t("finance.export.invoiceCols.period"),
    t("finance.export.invoiceCols.issued"),
    t("finance.export.invoiceCols.due"),
    t("finance.export.invoiceCols.status"),
    t("finance.export.invoiceCols.amount"),
    t("finance.export.invoiceCols.paid"),
    t("finance.export.invoiceCols.balance"),
    t("finance.export.invoiceCols.notes"),
  ];
  const body = rows.map((r) => [
    r.invoice_number,
    r.students?.full_name ?? "",
    r.students?.admission_number ?? "",
    [r.allocations?.rooms?.room_number, r.allocations?.beds?.code].filter(Boolean).join(" / "),
    r.fee_plans?.name ?? t("finance.invoices.oneOff"),
    r.billing_period_start && r.billing_period_end ? `${day(r.billing_period_start)} – ${day(r.billing_period_end)}` : "",
    r.issue_date,
    r.due_date,
    t(invoiceVisual(r, opts.today).labelKey),
    paiseToCsv(r.total_paise),
    paiseToCsv(r.paid_paise),
    paiseToCsv(r.balance_paise),
    r.notes ?? "",
  ]);
  await shareCsv(csvFileName("invoices", opts.today), toCsv(headers, body), t("finance.export.shareTitle"));
  return { kind: "shared", count: rows.length };
}

export interface RevenueSummaryExport {
  range: DateRange;
  report: {
    billed_paise: number;
    received_paise: number;
    refunded_paise: number;
    collected_paise: number;
    collection_rate_pct: number;
    pending_paise: number;
    due_unpaid_count: number;
    overdue_balance_paise: number;
  };
  aging: Record<string, { paise: number } | undefined>;
}

/** Web RevenueWorkspace export: one metric per row ("Revenue & Collections summary", not P&L). */
export async function exportRevenueCsv(opts: {
  data: RevenueSummaryExport;
  day: DayFormatter;
  fmt: Formatters;
  t: TFunction;
}): Promise<ExportResult> {
  const { t, fmt, day, data } = opts;
  const d = data.report;
  const rows: Array<[string, string]> = [
    [t("finance.export.revenue.period"), `${day(data.range.from)} – ${day(data.range.to)}`],
    [t("finance.export.revenue.billed"), fmt.money(d.billed_paise)],
    [t("finance.export.revenue.received"), fmt.money(d.received_paise)],
    [t("finance.export.revenue.refunded"), fmt.money(d.refunded_paise)],
    [t("finance.export.revenue.collected"), fmt.money(d.collected_paise)],
    [t("finance.export.revenue.rate"), pctText(d.collection_rate_pct)],
    [t("finance.export.revenue.outstanding"), fmt.money(d.pending_paise)],
    [t("finance.export.revenue.withBalance"), String(d.due_unpaid_count)],
    [t("finance.export.revenue.overdue"), fmt.money(d.overdue_balance_paise)],
    [t("finance.export.revenue.agingCurrent"), fmt.money(data.aging.current?.paise ?? 0)],
    [t("finance.export.revenue.aging030"), fmt.money(data.aging["0-30"]?.paise ?? 0)],
    [t("finance.export.revenue.aging3160"), fmt.money(data.aging["31-60"]?.paise ?? 0)],
    [t("finance.export.revenue.aging60"), fmt.money(data.aging["60+"]?.paise ?? 0)],
    [t("finance.export.revenue.note"), t("finance.notPnl")],
  ];
  await shareCsv(
    csvFileName("revenue-collections-summary", data.range.from, data.range.to),
    toCsv([t("finance.export.revenue.metric"), t("finance.export.revenue.value")], rows),
    t("finance.export.shareTitle"),
  );
  return { kind: "shared", count: rows.length };
}

/** Web DepositLedgerPanel export: the filtered entries with their running balance. */
export async function exportLedgerCsv(opts: {
  rows: readonly LedgerRow[];
  studentName: string;
  fmt: Formatters;
  today: string;
  t: TFunction;
}): Promise<ExportResult> {
  const { t, fmt } = opts;
  if (opts.rows.length === 0) return { kind: "empty" };
  const headers = [
    t("finance.export.ledgerCols.date"),
    t("finance.export.ledgerCols.description"),
    t("finance.export.ledgerCols.type"),
    t("finance.export.ledgerCols.amount"),
    t("finance.export.ledgerCols.balance"),
    t("finance.export.ledgerCols.status"),
  ];
  const body = opts.rows.map((e) => [
    fmt.dateTime(e.created_at),
    e.description ?? "",
    t(`finance.ledger.types.${ledgerTypeKey(e.entry_type)}`),
    `${e.direction === "CREDIT" ? "" : "-"}${paiseToCsv(e.amount_paise)}`,
    paiseToCsv(e.balance_paise),
    t(`finance.ledger.state.${ledgerVisual(e.entry_type, e.direction).state}`),
  ]);
  await shareCsv(csvFileName("deposit-ledger", opts.studentName, opts.today), toCsv(headers, body), t("finance.export.shareTitle"));
  return { kind: "shared", count: opts.rows.length };
}
