/**
 * Invoices (web /admin/finance/invoices InvoicesWorkspace, phone list),
 * role-agnostic and read-only: search by invoice number or resident, a filter
 * sheet (status, issue period, sort), paged in the database (20 per page,
 * exact count).
 *
 * - `initialStatus` comes from the route (`?status=`): OUTSTANDING (anything
 *   still owed, from the Finance home / Dashboard) shows a clearable banner.
 * - `initialSearch` (route `?q=`) pre-fills the search: FEE_OVERDUE
 *   notifications carry the invoice number, not the id.
 * - The period filter bounds the issue date on the property calendar (this
 *   month, last month, the last 3 months, this year).
 * - Swipe right on a payable row = Record payment (B12, admin only; the
 *   server re-checks can_create_payments). Tap opens the invoice.
 * - CSV export of every matching invoice (web: Hostel Admin only).
 * - Issue / edit / void stay on the web (V2-PLAN §9): a "Continue on web"
 *   banner for roles that may do that there.
 */
import { Download, ExternalLink, IndianRupee, ReceiptText, Wallet } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Banner, Button, type SwipeAction } from "@/design";
import { useFeeDates } from "@/features/fees/components";
import { useStaffRealtime } from "@/features/staff/shared/live";
import { useStaffToday } from "@/features/staff/shared/today";
import { useDebouncedValue } from "@/hooks/use-debounced-value";

import { useFinance } from "../context";
import { exportInvoicesCsv } from "../export";
import {
  cleanSearch,
  DEFAULT_INVOICE_FILTERS,
  INVOICE_PERIODS,
  INVOICE_SORT_KEYS,
  INVOICE_STATUS_FILTERS,
  invoiceFilterCount,
  invoicePeriodRange,
  isPayableInvoice,
  type InvoiceListFilters,
  type InvoicePeriod,
  type InvoiceSort,
  type InvoiceStatusFilter,
} from "../model";
import { useInvoiceList } from "../queries";
import { FinanceFilterSheet, FinanceInvoiceListRow, FinanceListToolbar, type FilterGroup } from "../components/FinanceBits";
import { FinancePagedList, useFinanceExport, useOpenFinanceWeb } from "../components/FinancePagedList";
import { useFinanceRecordPayment } from "../components/FinanceRecordPayment";
import { FinanceNoProperty } from "./FinanceNoProperty";

export function InvoicesScreen({ initialStatus, initialSearch = "" }: { initialStatus: InvoiceStatusFilter; initialSearch?: string }) {
  const { scope } = useFinance();
  if (!scope.propertyId) return <FinanceNoProperty />;
  return (
    <Invoices
      key={`${scope.propertyId}:${initialStatus}:${initialSearch}`}
      propertyId={scope.propertyId}
      initialStatus={initialStatus}
      initialSearch={initialSearch}
    />
  );
}

function Invoices({
  propertyId,
  initialStatus,
  initialSearch,
}: {
  propertyId: string;
  initialStatus: InvoiceStatusFilter;
  initialSearch: string;
}) {
  const { t } = useTranslation();
  const { scope, permissions: p, nav, web } = useFinance();
  const day = useStaffToday(propertyId);
  const dates = useFeeDates(day.tz);
  const record = useFinanceRecordPayment();
  const exporter = useFinanceExport();
  const openWeb = useOpenFinanceWeb();
  useStaffRealtime(propertyId);

  const [search, setSearch] = useState(initialSearch);
  const q = cleanSearch(useDebouncedValue(search, 300));
  const [status, setStatus] = useState<InvoiceStatusFilter>(initialStatus);
  const [period, setPeriod] = useState<InvoicePeriod>("ALL");
  const [sort, setSort] = useState<InvoiceSort>(DEFAULT_INVOICE_FILTERS.sort);
  const [isFiltersOpen, setFiltersOpen] = useState(false);
  const filters: InvoiceListFilters = { status, sort, q, issued: invoicePeriodRange(period, day.today) };
  // A period is a property-calendar range: wait for the property's time zone.
  const listQ = useInvoiceList(scope, filters, p.canViewInvoices && (period === "ALL" || day.isReady));
  const total = listQ.data?.pages[0]?.total ?? 0;

  const statusOptions = [...INVOICE_STATUS_FILTERS, "OUTSTANDING" as const].map((s) => ({
    value: s,
    label: t(`finance.invoices.status.${s}`),
  }));
  const groups: Array<FilterGroup<string>> = [
    {
      key: "status",
      label: t("finance.invoices.filterStatus"),
      value: status,
      options: statusOptions,
      onChange: (v) => setStatus(statusOptions.find((o) => o.value === v)?.value ?? "ALL"),
    },
    {
      key: "period",
      label: t("finance.invoices.filterPeriod"),
      value: period,
      options: INVOICE_PERIODS.map((v) => ({ value: v, label: t(`finance.invoices.period.${v}`) })),
      onChange: (v) => setPeriod(INVOICE_PERIODS.find((x) => x === v) ?? "ALL"),
    },
    {
      key: "sort",
      label: t("finance.invoices.filterSort"),
      value: sort,
      options: INVOICE_SORT_KEYS.map((s) => ({ value: s, label: t(`finance.invoices.sort.${s}`) })),
      onChange: (v) => setSort(INVOICE_SORT_KEYS.find((s) => s === v) ?? "newest"),
    },
  ];

  const swipeFor = (row: Parameters<typeof isPayableInvoice>[0] & { id: string }, open: () => void): SwipeAction[] | undefined =>
    record.mode === "app" && isPayableInvoice(row)
      ? [
          {
            key: "record",
            label: t("finance.record.swipe"),
            icon: IndianRupee,
            tone: "success",
            onPress: (close) => {
              close();
              open();
            },
          },
        ]
      : undefined;

  const header = (
    <>
      {status === "OUTSTANDING" ? (
        <Banner
          tone="info"
          icon={Wallet}
          className="mx-4"
          description={t("finance.invoices.outstandingBanner")}
          action={{ label: t("finance.invoices.showAll"), onPress: () => setStatus("ALL") }}
        />
      ) : null}
      {p.canManageOnWeb ? (
        <Banner
          tone="neutral"
          icon={ExternalLink}
          className="mx-4"
          description={t("finance.invoices.manageOnWeb")}
          action={{ label: t("shell.continueOnWeb"), onPress: () => openWeb(web.invoices) }}
        />
      ) : null}
      {p.canExportInvoices && total > 0 ? (
        <View className="px-4">
          <Button
            label={t("finance.export.invoices", { count: total })}
            icon={Download}
            variant="secondary"
            isFullWidth
            isLoading={exporter.isExporting}
            accessibilityHint={t("finance.export.hint")}
            onPress={() =>
              void exporter.run(() =>
                exportInvoicesCsv({ propertyId, filters, day: dates.day, today: day.today, t }),
              )
            }
          />
        </View>
      ) : null}
    </>
  );

  return (
    <>
      <FinancePagedList
        query={listQ}
        keyOf={(r) => r.id}
        renderRow={(row) => (
          <FinanceInvoiceListRow
            row={row}
            today={day.today}
            day={dates.day}
            fmt={dates.fmt}
            onPress={() => nav.toInvoice(row.id)}
            leadingActions={swipeFor(row, () =>
              record.open({
                studentId: row.student_id,
                studentName: row.students?.full_name ?? t("finance.unknownResident"),
                invoice: row,
              }),
            )}
          />
        )}
        toolbar={
          <FinanceListToolbar
            search={search}
            onSearchChange={setSearch}
            placeholder={t("finance.invoices.searchPlaceholder")}
            searchLabel={t("finance.invoices.searchLabel")}
            filterCount={invoiceFilterCount(filters)}
            onOpenFilters={() => setFiltersOpen(true)}
          />
        }
        header={header}
        countLabel={(n) => t("finance.invoices.count", { count: n })}
        hasFilter={q.length > 0 || status !== "ALL" || period !== "ALL"}
        onClearFilters={() => {
          setSearch("");
          setStatus("ALL");
          setPeriod("ALL");
        }}
        emptyIcon={ReceiptText}
        emptyTitle={t("finance.invoices.empty")}
        emptyBody={t("finance.invoices.emptyBody")}
        onOpenWeb={() => openWeb(web.invoices)}
      />
      <FinanceFilterSheet
        isOpen={isFiltersOpen}
        onOpenChange={setFiltersOpen}
        title={t("finance.invoices.filtersTitle")}
        groups={groups}
        onReset={() => {
          setStatus("ALL");
          setPeriod("ALL");
          setSort(DEFAULT_INVOICE_FILTERS.sort);
        }}
        resultsLabel={listQ.isFetching ? t("finance.filters.showResults") : t("finance.filters.showCount", { count: total })}
      />
      {record.sheet}
    </>
  );
}
