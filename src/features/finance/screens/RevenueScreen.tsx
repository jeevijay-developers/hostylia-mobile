/**
 * Revenue & Collections (web /admin/finance/pnl RevenueWorkspace, phone
 * layout), role-agnostic and read-only. Titled "collections only, not P&L"
 * everywhere: there is no approved expense data, so nothing here is profit
 * and loss (CLAUDE.md money rules, V3).
 *
 * - Period presets (web FINANCE_PRESETS, property calendar): today, this
 *   week (Monday → today), this month, last month, this year.
 * - fn_collection_report (SECURITY INVOKER): billed, received, refunded,
 *   collected (net), collection rate, outstanding, overdue, all counted on
 *   invoices ISSUED in the period (invoice cohort, not cash by payment date).
 * - fn_collection_series: collected per day (≤ 366 days) or per month (this
 *   year), the same cohort.
 * - fn_aging_buckets: every unpaid balance by days overdue (all time).
 * - CSV summary export (web ExportButton). Approved refunds are paid out on
 *   this web page: a "Continue on web" hand-off for roles that may.
 */
import {
  CalendarClock,
  Coins,
  Download,
  ExternalLink,
  FileText,
  Percent,
  TriangleAlert,
  Undo2,
  Wallet,
  type LucideIcon,
} from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import { Banner, Button, Card, ChoiceChip, EmptyState, KeyValueRow, Reveal, Screen, SectionHeader, Skeleton, StatTile, Text } from "@/design";
import { useFeeDates } from "@/features/fees/components";
import { AGING_BUCKETS, AGING_VISUAL } from "@/features/staff/reports/model";
import { useAgingBuckets, useCollectionReport } from "@/features/staff/reports/queries";
import { useStaffRealtime } from "@/features/staff/shared/live";
import { useStaffToday } from "@/features/staff/shared/today";
import type { StatusTone } from "@/theme/status";

import { useFinance } from "../context";
import { exportRevenueCsv } from "../export";
import { DAILY_SERIES_MAX_DAYS, daySpan, pctText, REVENUE_PRESETS, revenueRange, type RevenuePreset } from "../model";
import { useCollectionSeries } from "../queries";
import { NotPnlNote } from "../components/FinanceBits";
import { useFinanceExport, useOpenFinanceWeb } from "../components/FinancePagedList";
import { RevenueSeriesChart } from "../components/RevenueSeriesChart";
import { FinanceNoProperty } from "./FinanceNoProperty";

export function RevenueScreen() {
  const { scope } = useFinance();
  if (!scope.propertyId) return <FinanceNoProperty />;
  return <Revenue key={scope.propertyId} propertyId={scope.propertyId} />;
}

function Revenue({ propertyId }: { propertyId: string }) {
  const { t } = useTranslation();
  const { scope, permissions: p, nav, web } = useFinance();
  const day = useStaffToday(propertyId);
  const dates = useFeeDates(day.tz);
  const fmt = dates.fmt;
  const exporter = useFinanceExport();
  const openWeb = useOpenFinanceWeb();
  const [preset, setPreset] = useState<RevenuePreset>("thisMonth");
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  useStaffRealtime(propertyId);

  const range = revenueRange(preset, day.today);
  const granularity: "day" | "month" = preset === "thisYear" || daySpan(range) > DAILY_SERIES_MAX_DAYS ? "month" : "day";
  const enabled = p.canViewInvoices && day.isReady;
  const reportQ = useCollectionReport(scope, range, enabled);
  const seriesQ = useCollectionSeries(scope, range, granularity, enabled && preset !== "today");
  const agingQ = useAgingBuckets(scope, enabled);
  const c = reportQ.data;

  if (!p.canViewInvoices) {
    return (
      <Screen bottomInset="tabs">
        <EmptyState icon={Wallet} title={t("finance.revenue.noAccess")} description={t("finance.revenue.noAccessBody")} />
      </Screen>
    );
  }

  const isLoading = reportQ.isPending && reportQ.fetchStatus !== "idle";
  const money = (paise: number | undefined) => (reportQ.isError ? "—" : paise === undefined ? null : fmt.money(paise));
  const caption = (s: string) => (reportQ.isError ? t("staffReports.kpi.retry") : s);
  const tileBase = {
    isLoading: isLoading || !day.isReady,
    onPress: reportQ.isError ? () => void reportQ.refetch() : undefined,
    accessibilityHint: reportQ.isError ? t("staffReports.kpi.retryHint") : undefined,
    className: "flex-1",
  };
  type Tile = { key: string; icon: LucideIcon; tone: StatusTone; label: string; value: string | null; caption: string };
  const tiles: Tile[] = [
    {
      key: "billed",
      icon: FileText,
      tone: "brand",
      label: t("staffReports.collections.billed"),
      value: money(c?.billed_paise ?? (reportQ.isSuccess ? 0 : undefined)),
      caption: caption(t("staffReports.collections.billedSub", { count: c?.eligible_invoice_count ?? 0 })),
    },
    {
      key: "received",
      icon: Wallet,
      tone: "success",
      label: t("staffReports.collections.received"),
      value: money(c?.received_paise ?? (reportQ.isSuccess ? 0 : undefined)),
      caption: caption(t("staffReports.collections.receivedSub")),
    },
    {
      key: "refunded",
      icon: Undo2,
      tone: "neutral",
      label: t("staffReports.collections.refunded"),
      value: money(c?.refunded_paise ?? (reportQ.isSuccess ? 0 : undefined)),
      caption: caption(t("staffReports.collections.refundedSub")),
    },
    {
      key: "collected",
      icon: Coins,
      tone: "success",
      label: t("finance.revenue.collected"),
      value: money(c?.collected_paise ?? (reportQ.isSuccess ? 0 : undefined)),
      caption: caption(t("finance.revenue.collectedSub")),
    },
    {
      key: "rate",
      icon: Percent,
      tone: "info",
      label: t("staffReports.collections.rate"),
      value: reportQ.isError ? "—" : c ? pctText(c.collection_rate_pct) : reportQ.isSuccess ? pctText(0) : null,
      caption: caption(
        c && c.billed_paise > 0
          ? t("staffReports.collections.rateSub", { collected: fmt.money(c.collected_paise), billed: fmt.money(c.billed_paise) })
          : t("staffReports.collections.rateNone"),
      ),
    },
    {
      key: "pending",
      icon: CalendarClock,
      tone: "warning",
      label: t("finance.revenue.outstanding"),
      value: money(c?.pending_paise ?? (reportQ.isSuccess ? 0 : undefined)),
      caption: caption(t("finance.revenue.outstandingSub", { count: c?.due_unpaid_count ?? 0 })),
    },
    {
      key: "overdue",
      icon: TriangleAlert,
      tone: "danger",
      label: t("staffReports.collections.overdue"),
      value: money(c?.overdue_balance_paise ?? (reportQ.isSuccess ? 0 : undefined)),
      caption: caption(
        c && c.due_unpaid_count > 0
          ? t("finance.revenue.overdueSub", { count: c.overdue_count, pct: pctText(c.overdue_pct) })
          : t("staffReports.collections.overdueNone"),
      ),
    },
  ];
  const tileRows: Tile[][] = [];
  for (let i = 0; i < tiles.length; i += 2) tileRows.push(tiles.slice(i, i + 2));

  const onRefresh = () => {
    setPullRefreshing(true);
    void Promise.allSettled([reportQ.refetch(), seriesQ.refetch(), agingQ.refetch()]).finally(() => setPullRefreshing(false));
  };

  const series = seriesQ.data ?? [];
  const canExport = p.canExportSummaries && !!c && !!agingQ.data;

  return (
    <Screen bottomInset="tabs" refreshing={isPullRefreshing} onRefresh={onRefresh} contentClassName="gap-4">
      <Reveal index={0}>
        <Banner
          tone="info"
          icon={Wallet}
          title={t("finance.revenue.notPnlTitle")}
          description={t("staffReports.collections.notPnlBody")}
        />
      </Reveal>

      <Reveal index={1}>
        <View className="gap-2">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2 px-1"
            accessibilityRole="radiogroup"
            accessibilityLabel={t("staffReports.collections.periodLabel")}
          >
            {REVENUE_PRESETS.map((r) => (
              <ChoiceChip key={r} label={t(`finance.revenue.presets.${r}`)} isSelected={preset === r} onPress={() => setPreset(r)} />
            ))}
          </ScrollView>
          <Text variant="footnote" color="muted" className="px-1" accessibilityLiveRegion="polite">
            {t("staffReports.collections.period", { from: dates.day(range.from), to: dates.day(range.to) })}
          </Text>
        </View>
      </Reveal>

      <Reveal index={2}>
        <View className="gap-3">
          {tileRows.map((row) => (
            <View key={row.map((x) => x.key).join("-")} className="flex-row gap-3">
              {row.map((tile) => (
                <StatTile
                  key={tile.key}
                  {...tileBase}
                  icon={tile.icon}
                  tone={tile.tone}
                  label={tile.label}
                  value={tile.value}
                  caption={tile.caption}
                />
              ))}
              {row.length === 1 ? <View className="flex-1" /> : null}
            </View>
          ))}
        </View>
      </Reveal>

      {preset !== "today" ? (
        <Reveal index={3}>
          <Card className="gap-3">
            <View className="gap-0.5">
              <Text variant="headline" accessibilityRole="header">
                {granularity === "month" ? t("finance.revenue.seriesMonthly") : t("finance.revenue.seriesDaily")}
              </Text>
              <Text variant="footnote" color="muted">
                {t("finance.revenue.seriesSub")}
              </Text>
            </View>
            {seriesQ.isPending && seriesQ.fetchStatus !== "idle" ? (
              <Skeleton className="h-40 w-full rounded-xl" />
            ) : seriesQ.isError ? (
              <EmptyState
                icon={TriangleAlert}
                tone="danger"
                title={t("finance.loadError")}
                action={{ label: t("common.retry"), onPress: () => void seriesQ.refetch() }}
                isCompact
              />
            ) : series.length === 0 ? (
              <EmptyState icon={Coins} title={t("finance.revenue.seriesEmpty")} isCompact />
            ) : (
              <RevenueSeriesChart points={series} granularity={granularity} fmt={fmt} />
            )}
          </Card>
        </Reveal>
      ) : null}

      <Reveal index={4}>
        <Card padded={false}>
          <View className="gap-0.5 px-4 pb-2 pt-4">
            <Text variant="headline" accessibilityRole="header">
              {t("staffReports.collections.aging")}
            </Text>
            <Text variant="footnote" color="muted">
              {t("staffReports.collections.agingSub")}
            </Text>
          </View>
          <View className="px-4 pb-2">
            {agingQ.isPending && agingQ.fetchStatus !== "idle" ? (
              <View className="gap-3 py-2" accessible accessibilityLabel={t("common.loading")}>
                <Skeleton className="h-5 w-full" />
                <Skeleton className="h-5 w-4/5" />
              </View>
            ) : agingQ.isError ? (
              <EmptyState
                icon={TriangleAlert}
                tone="danger"
                title={t("finance.loadError")}
                action={{ label: t("common.retry"), onPress: () => void agingQ.refetch() }}
                isCompact
              />
            ) : (
              AGING_BUCKETS.map((b, i) => {
                const visual = AGING_VISUAL[b];
                const entry = agingQ.data?.[b];
                return (
                  <KeyValueRow
                    key={b}
                    icon={visual.icon}
                    label={t(`staffReports.collections.buckets.${b}`)}
                    value={`${fmt.money(entry?.paise ?? 0)} · ${t("staffReports.collections.invoices", { count: entry?.count ?? 0 })}`}
                    hasDivider={i > 0}
                  />
                );
              })
            )}
          </View>
          <View className="px-4 pb-4">
            <Button label={t("finance.revenue.openDues")} variant="secondary" isFullWidth onPress={() => nav.toDues()} />
          </View>
        </Card>
      </Reveal>

      {p.canExportSummaries ? (
        <Button
          label={t("finance.export.revenue.button")}
          icon={Download}
          variant="secondary"
          isFullWidth
          isLoading={exporter.isExporting}
          isDisabled={!canExport}
          accessibilityHint={t("finance.export.hint")}
          onPress={() => {
            if (!c || !agingQ.data) return;
            const aging = agingQ.data;
            void exporter.run(() =>
              exportRevenueCsv({
                data: { range, report: c, aging },
                day: dates.day,
                fmt,
                t,
              }),
            );
          }}
        />
      ) : null}

      {p.canManageOnWeb ? (
        <View className="gap-2">
          <SectionHeader title={t("finance.revenue.webTitle")} />
          <Banner
            tone="neutral"
            icon={ExternalLink}
            description={t("finance.revenue.webBody")}
            action={{ label: t("shell.continueOnWeb"), onPress: () => openWeb(web.revenue) }}
          />
        </View>
      ) : null}

      <NotPnlNote className="px-1 text-center" />
      <Text variant="caption1" color="muted" className="px-1">
        {t("finance.revenue.footnote")}
      </Text>
    </Screen>
  );
}
