/**
 * Payments (web /admin/finance/payments PaymentHistoryPanel, phone list),
 * role-agnostic and read-only: search by payment number or resident, a
 * filter sheet (status group, method, sort), paged in the database.
 *
 * `initialSearch` (route `?q=`) pre-fills the search (PAYMENT_RECEIPT
 * notifications carry the payment number). `todayOnly` (route `?today=1`, the Dashboard's "Today's collection") shows
 * today's successful, non-test payments on the property clock, with a
 * clearable banner. Tap opens the payment (receipt shared from there).
 * Record cash lives on invoices / outstanding dues: a payment is always
 * recorded against an invoice.
 */
import { CalendarCheck, ExternalLink, Wallet } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Banner } from "@/design";
import { useFeeDates } from "@/features/fees/components";
import { paymentModeKey } from "@/features/fees/model";
import { useStaffRealtime } from "@/features/staff/shared/live";
import { useStaffToday } from "@/features/staff/shared/today";
import { useDebouncedValue } from "@/hooks/use-debounced-value";

import { useFinance } from "../context";
import {
  cleanSearch,
  DEFAULT_PAYMENT_FILTERS,
  PAYMENT_MODE_FILTERS,
  PAYMENT_SORT_KEYS,
  PAYMENT_STATUS_GROUP_KEYS,
  paymentFilterCount,
  type PaymentListFilters,
  type PaymentModeFilter,
  type PaymentSort,
  type PaymentStatusGroup,
} from "../model";
import { usePaymentList } from "../queries";
import { FinanceFilterSheet, FinanceListToolbar, FinancePaymentListRow, type FilterGroup } from "../components/FinanceBits";
import { FinancePagedList, useOpenFinanceWeb } from "../components/FinancePagedList";
import { useFinanceRecordPayment } from "../components/FinanceRecordPayment";
import { FinanceNoProperty } from "./FinanceNoProperty";

export function PaymentsScreen({ initialTodayOnly, initialSearch = "" }: { initialTodayOnly: boolean; initialSearch?: string }) {
  const { scope } = useFinance();
  if (!scope.propertyId) return <FinanceNoProperty />;
  return (
    <Payments
      key={`${scope.propertyId}:${initialTodayOnly}:${initialSearch}`}
      propertyId={scope.propertyId}
      initialTodayOnly={initialTodayOnly}
      initialSearch={initialSearch}
    />
  );
}

function Payments({ propertyId, initialTodayOnly, initialSearch }: { propertyId: string; initialTodayOnly: boolean; initialSearch: string }) {
  const { t } = useTranslation();
  const { scope, permissions: p, nav, web } = useFinance();
  const day = useStaffToday(propertyId);
  const dates = useFeeDates(day.tz);
  const openWeb = useOpenFinanceWeb();
  const record = useFinanceRecordPayment();
  useStaffRealtime(propertyId);

  const [search, setSearch] = useState(initialSearch);
  const q = cleanSearch(useDebouncedValue(search, 300));
  const [status, setStatus] = useState<PaymentStatusGroup>(DEFAULT_PAYMENT_FILTERS.status);
  const [mode, setMode] = useState<PaymentModeFilter>(DEFAULT_PAYMENT_FILTERS.mode);
  const [sort, setSort] = useState<PaymentSort>(DEFAULT_PAYMENT_FILTERS.sort);
  const [todayOnly, setTodayOnly] = useState(initialTodayOnly);
  const [isFiltersOpen, setFiltersOpen] = useState(false);
  const filters: PaymentListFilters = { status, mode, sort, q, todayOnly };
  const listQ = usePaymentList(scope, filters, day, p.canViewPayments);
  const total = listQ.data?.pages[0]?.total ?? 0;

  const groups: Array<FilterGroup<string>> = [
    {
      key: "status",
      label: t("finance.payments.filterStatus"),
      value: status,
      options: PAYMENT_STATUS_GROUP_KEYS.map((s) => ({ value: s, label: t(`finance.payments.status.${s}`) })),
      onChange: (v) => setStatus(PAYMENT_STATUS_GROUP_KEYS.find((s) => s === v) ?? "ALL"),
      // Today's collection is successful payments only.
      isDisabled: todayOnly,
      hint: todayOnly ? t("finance.payments.todayStatusHint") : undefined,
    },
    {
      key: "mode",
      label: t("finance.payments.filterMode"),
      value: mode,
      options: PAYMENT_MODE_FILTERS.map((m) => ({ value: m, label: m === "ALL" ? t("finance.payments.allModes") : t(paymentModeKey(m)) })),
      onChange: (v) => setMode(PAYMENT_MODE_FILTERS.find((m) => m === v) ?? "ALL"),
    },
    {
      key: "sort",
      label: t("finance.payments.filterSort"),
      value: sort,
      options: PAYMENT_SORT_KEYS.map((s) => ({ value: s, label: t(`finance.payments.sort.${s}`) })),
      onChange: (v) => setSort(PAYMENT_SORT_KEYS.find((s) => s === v) ?? "newest"),
    },
  ];

  const header = (
    <>
      {todayOnly ? (
        <Banner
          tone="info"
          icon={CalendarCheck}
          className="mx-4"
          description={t("finance.payments.todayBanner")}
          action={{ label: t("finance.payments.showAll"), onPress: () => setTodayOnly(false) }}
        />
      ) : null}
      {record.mode === "web" ? (
        <Banner
          tone="neutral"
          icon={ExternalLink}
          className="mx-4"
          description={t("finance.payments.recordOnWeb")}
          action={{ label: t("shell.continueOnWeb"), onPress: record.openWeb }}
        />
      ) : null}
    </>
  );

  return (
    <>
      <FinancePagedList
        query={listQ}
        keyOf={(r) => r.id}
        renderRow={(row) => <FinancePaymentListRow row={row} fmt={dates.fmt} onPress={() => nav.toPayment(row.id)} />}
        toolbar={
          <FinanceListToolbar
            search={search}
            onSearchChange={setSearch}
            placeholder={t("finance.payments.searchPlaceholder")}
            searchLabel={t("finance.payments.searchLabel")}
            filterCount={paymentFilterCount(filters)}
            onOpenFilters={() => setFiltersOpen(true)}
          />
        }
        header={header}
        countLabel={(n) => (todayOnly ? t("finance.payments.countToday", { count: n }) : t("finance.payments.count", { count: n }))}
        hasFilter={q.length > 0 || status !== "ALL" || mode !== "ALL" || todayOnly}
        onClearFilters={() => {
          setSearch("");
          setStatus(DEFAULT_PAYMENT_FILTERS.status);
          setMode(DEFAULT_PAYMENT_FILTERS.mode);
          setTodayOnly(false);
        }}
        emptyIcon={Wallet}
        emptyTitle={t("finance.payments.empty")}
        emptyBody={t("finance.payments.emptyBody")}
        onOpenWeb={() => openWeb(web.payments)}
      />
      <FinanceFilterSheet
        isOpen={isFiltersOpen}
        onOpenChange={setFiltersOpen}
        title={t("finance.payments.filtersTitle")}
        groups={groups}
        onReset={() => {
          setStatus(DEFAULT_PAYMENT_FILTERS.status);
          setMode(DEFAULT_PAYMENT_FILTERS.mode);
          setSort(DEFAULT_PAYMENT_FILTERS.sort);
          setTodayOnly(false);
        }}
        resultsLabel={listQ.isFetching ? t("finance.filters.showResults") : t("finance.filters.showCount", { count: total })}
      />
    </>
  );
}
