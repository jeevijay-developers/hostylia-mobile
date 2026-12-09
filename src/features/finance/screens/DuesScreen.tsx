/**
 * Outstanding dues (web usePropertyDuesList / "Students with balance"),
 * role-agnostic and read-only: every open invoice with a balance, oldest due
 * date first, each with its ageing (not yet due · 1–30 · 31–60 · 60+ days
 * overdue: colour + icon + text), searchable, paged in the database. A
 * summary card on top: total outstanding, overdue, due this week.
 *
 * `pick` (route `?pick=1`, the Finance home "Record payment"): tapping a row
 * opens the record-payment sheet for that invoice instead of the invoice.
 * Otherwise rows open the invoice and swipe right = Record payment (B12).
 */
import { CircleCheck, IndianRupee } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Banner, Card, KeyValueRow, Skeleton, type SwipeAction } from "@/design";
import { useFeeDates } from "@/features/fees/components";
import { useStaffRealtime } from "@/features/staff/shared/live";
import { useStaffToday } from "@/features/staff/shared/today";
import { useDebouncedValue } from "@/hooks/use-debounced-value";

import { useFinance } from "../context";
import { cleanSearch } from "../model";
import { useDuesList, useDuesSummary, type DueRow } from "../queries";
import { FinanceDueListRow, FinanceListToolbar, NotPnlNote } from "../components/FinanceBits";
import { FinancePagedList, useOpenFinanceWeb } from "../components/FinancePagedList";
import { useFinanceRecordPayment } from "../components/FinanceRecordPayment";
import { FinanceNoProperty } from "./FinanceNoProperty";

export function DuesScreen({ initialPick }: { initialPick: boolean }) {
  const { scope } = useFinance();
  if (!scope.propertyId) return <FinanceNoProperty />;
  return <Dues key={`${scope.propertyId}:${initialPick}`} propertyId={scope.propertyId} initialPick={initialPick} />;
}

function Dues({ propertyId, initialPick }: { propertyId: string; initialPick: boolean }) {
  const { t } = useTranslation();
  const { scope, permissions: p, nav, web } = useFinance();
  const day = useStaffToday(propertyId);
  const dates = useFeeDates(day.tz);
  const fmt = dates.fmt;
  const openWeb = useOpenFinanceWeb();
  const record = useFinanceRecordPayment();
  useStaffRealtime(propertyId);

  const [search, setSearch] = useState("");
  const q = cleanSearch(useDebouncedValue(search, 300));
  const [isPicking, setPicking] = useState(initialPick);
  // While B12's availability loads, a tap in pick mode waits (does nothing) rather than opening the invoice.
  const pick = isPicking && (record.mode === "app" || record.mode === "loading");
  const listQ = useDuesList(scope, q, p.canViewInvoices);
  const summaryQ = useDuesSummary(scope, day, p.canViewInvoices);
  const summary = summaryQ.data;

  const openRecord = (row: DueRow) =>
    record.open({
      studentId: row.student_id,
      studentName: row.students?.full_name ?? t("finance.unknownResident"),
      invoice: row,
    });

  const swipe = (row: DueRow): SwipeAction[] | undefined =>
    record.mode === "app" && !pick
      ? [
          {
            key: "record",
            label: t("finance.record.swipe"),
            icon: IndianRupee,
            tone: "success",
            onPress: (close) => {
              close();
              openRecord(row);
            },
          },
        ]
      : undefined;

  const header = (
    <>
      {pick ? (
        <Banner
          tone="info"
          icon={IndianRupee}
          className="mx-4"
          title={t("finance.dues.pickTitle")}
          description={t("finance.dues.pickBody")}
          action={{ label: t("finance.dues.pickDone"), onPress: () => setPicking(false) }}
        />
      ) : null}
      <View className="px-4">
        <Card className="px-4 py-2">
          {summary ? (
            <>
              <KeyValueRow
                valueAlign="right"
                density="compact"
                label={t("finance.dues.summaryOutstanding", { count: summary.openInvoices })}
                value={fmt.money(summary.pendingPaise)}
                isStrong
              />
              <KeyValueRow
                valueAlign="right"
                density="compact"
                label={t("finance.dues.summaryOverdue", { count: summary.overdueInvoices })}
                value={fmt.money(summary.overduePaise)}
                valueClassName={summary.overduePaise > 0 ? "text-tone-danger" : undefined}
                hasDivider
              />
              <KeyValueRow
                valueAlign="right"
                density="compact"
                label={t("finance.dues.summaryWeek", { date: dates.day(summary.weekEnd) })}
                value={fmt.money(summary.weekPaise)}
                hasDivider
              />
            </>
          ) : summaryQ.isError ? (
            <Banner
              tone="danger"
              description={t("finance.loadError")}
              action={{ label: t("common.retry"), onPress: () => void summaryQ.refetch() }}
            />
          ) : (
            <View className="gap-3 py-2" accessible accessibilityLabel={t("common.loading")}>
              <Skeleton className="h-5 w-full" />
              <Skeleton className="h-5 w-4/5" />
              <Skeleton className="h-5 w-3/5" />
            </View>
          )}
        </Card>
      </View>
    </>
  );

  return (
    <>
      <FinancePagedList
        query={listQ}
        keyOf={(r) => r.id}
        renderRow={(row) => (
          <FinanceDueListRow
            row={row}
            today={day.today}
            day={dates.day}
            fmt={fmt}
            onPress={() => (pick ? openRecord(row) : nav.toInvoice(row.id))}
            accessibilityHint={pick ? t("finance.dues.pickHint") : t("finance.invoices.openHint")}
            leadingActions={swipe(row)}
          />
        )}
        toolbar={
          <FinanceListToolbar
            search={search}
            onSearchChange={setSearch}
            placeholder={t("finance.invoices.searchPlaceholder")}
            searchLabel={t("finance.dues.searchLabel")}
            filterCount={null}
          />
        }
        header={header}
        countLabel={(n) => t("finance.dues.count", { count: n })}
        hasFilter={q.length > 0}
        onClearFilters={() => setSearch("")}
        emptyIcon={CircleCheck}
        emptyTitle={t("finance.dues.empty")}
        emptyBody={t("finance.dues.emptyBody")}
        onOpenWeb={() => openWeb(web.invoices)}
        onRefreshExtra={() => summaryQ.refetch()}
        footer={<NotPnlNote className="px-5 pt-3 text-center" />}
      />
      {record.sheet}
    </>
  );
}
