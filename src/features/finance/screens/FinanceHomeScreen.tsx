/**
 * Finance home (web /admin/finance FinanceWorkspace + FinanceSectionsCard,
 * phone layout), role-agnostic: every card the caller cannot read is left
 * out, never shown as ₹0 (web FinancePermissions).
 *
 * 1. Record payment (B12; hidden for read-only roles, web hand-off when B12
 *    is not deployed): opens the outstanding dues list to pick an invoice.
 * 2. KPIs: Collected (MTD, cash by payment date, vs the same days last
 *    month), Billed this month (fn_collection_report: invoices issued),
 *    Outstanding, Overdue, Due this week (open invoices with a balance) and
 *    Refunds (MTD). Each tile opens its list.
 * 3. Collections trend (shared with the Dashboard, same keys).
 * 4. Sections: Invoices, Payments, Outstanding dues, Revenue & Collections,
 *    Refunds, Deposit ledger, Fee templates (web).
 * 5. Recent transactions and the oldest outstanding dues.
 *
 * Everything is collections only: no expense data exists, so nothing here is
 * presented as profit and loss.
 */
import { useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  BarChart3,
  CalendarClock,
  CircleAlert,
  CircleCheck,
  Coins,
  ExternalLink,
  FileText,
  HandCoins,
  IndianRupee,
  PiggyBank,
  ReceiptIndianRupee,
  ReceiptText,
  TriangleAlert,
  Undo2,
  Wallet,
  type LucideIcon,
} from "lucide-react-native";
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Button,
  Card,
  EmptyState,
  IconWell,
  ListRow,
  ListSeparator,
  Reveal,
  Screen,
  SectionHeader,
  SkeletonListRow,
  Text,
  useNotify,
} from "@/design";
import { RefundStatusPill, useFeeDates } from "@/features/fees/components";
import { paymentModeKey, paymentVisual, refundVisual } from "@/features/fees/model";
import { BriefKpiGrid, type BriefKpi } from "@/features/staff/brief/components/BriefKpiGrid";
import { presetRange } from "@/features/staff/reports/model";
import { useCollectionReport } from "@/features/staff/reports/queries";
import { useStaffRealtime } from "@/features/staff/shared/live";
import { useStaffToday } from "@/features/staff/shared/today";
import { useNow } from "@/hooks/use-now";
import { useThemeColors } from "@/theme/use-theme-colors";

import { useCollectionsSummary, type CollectionsRange } from "../collections";
import { CollectionsTrendCard } from "../components/CollectionsTrendCard";
import { CardRows, FinanceDueListRow, FinanceErrorState, NotPnlNote, TABULAR } from "../components/FinanceBits";
import { useFinanceRecordPayment } from "../components/FinanceRecordPayment";
import { useFinance } from "../context";
import { DUES_PREVIEW } from "../model";
import { FinanceNoProperty } from "./FinanceNoProperty";
import { formatInrCompact, signedNumber } from "../money";
import { useDuesList, useDuesSummary, useRecentTransactions, useRefundsSummary } from "../queries";

type Refetchable = { refetch: () => Promise<unknown>; isStale: boolean; isEnabled: boolean; isFetching: boolean };

export function FinanceHomeScreen() {
  const { scope } = useFinance();
  if (!scope.propertyId) return <FinanceNoProperty />;
  // Remount per property: no range / sheet state leaks across properties.
  return <FinanceHome key={scope.propertyId} propertyId={scope.propertyId} />;
}

function FinanceHome({ propertyId }: { propertyId: string }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const { scope, permissions: p, nav, web } = useFinance();
  const now = useNow(60_000);
  const day = useStaffToday(propertyId, now);
  const dates = useFeeDates(day.tz);
  const fmt = dates.fmt;
  const record = useFinanceRecordPayment();
  const colors = useThemeColors();
  const [range, setRange] = useState<CollectionsRange>("this-month");
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  useStaffRealtime(propertyId);

  const monthRange = presetRange("thisMonth", day.today);
  const mtdQ = useCollectionsSummary(scope, "this-month", day);
  const chartQ = useCollectionsSummary(scope, range, day);
  const billedQ = useCollectionReport(scope, monthRange, p.canViewInvoices && day.isReady);
  const duesQ = useDuesSummary(scope, day, p.canViewInvoices);
  const refundsQ = useRefundsSummary(scope, day, p.canViewRefunds);
  const txQ = useRecentTransactions(scope, { payments: p.canViewPayments, refunds: p.canViewRefunds });
  const duesListQ = useDuesList(scope, "", p.canViewInvoices);

  const all: Refetchable[] = [mtdQ, chartQ, billedQ, duesQ, refundsQ, txQ, duesListQ];
  const allRef = useRef(all);
  allRef.current = all;

  // Coming back refreshes what realtime does not cover (refunds, payments without an invoice change).
  useFocusEffect(
    useCallback(() => {
      for (const q of allRef.current) if (q.isEnabled && q.isStale && !q.isFetching) void q.refetch();
    }, []),
  );

  const onRefresh = () => {
    setPullRefreshing(true);
    const runs = allRef.current.filter((q) => q.isEnabled).map((q) => q.refetch());
    void Promise.allSettled(runs).finally(() => setPullRefreshing(false));
  };

  const openWeb = (url: string) => {
    void WebBrowser.openBrowserAsync(url).catch(() => notify.error(t("finance.webFailed")));
  };

  const isPending = (q: { isPending: boolean; fetchStatus: string }) => q.isPending && q.fetchStatus !== "idle";
  const dayPending = !day.isReady;

  // ─── KPIs ────────────────────────────────────────────────────────────────
  const mtd = mtdQ.data;
  const dues = duesQ.data;
  const refunds = refundsQ.data;
  const billed = billedQ.data;
  const kpis: BriefKpi[] = [];
  if (p.canViewPayments) {
    kpis.push({
      key: "collected",
      icon: Coins,
      tone: "success",
      label: t("finance.kpi.collected"),
      value: mtd ? formatInrCompact(mtd.totalPaise) : null,
      caption: !mtd
        ? ""
        : mtd.deltaPct === null
          ? t("finance.kpi.collectedNoCompare")
          : t("finance.kpi.collectedVs", { amount: formatInrCompact(mtd.previousPaise) }),
      trend:
        mtd && mtd.deltaPct !== null && mtd.deltaPct !== 0
          ? { direction: mtd.deltaPct > 0 ? "up" : "down", label: `${signedNumber(mtd.deltaPct)}%` }
          : undefined,
      isLoading: isPending(mtdQ) || dayPending,
      isError: mtdQ.isError,
      onRetry: () => void mtdQ.refetch(),
      onPress: () => nav.toPayments(),
      hint: mtd ? `${fmt.money(mtd.totalPaise)}. ${t("finance.kpi.collectedHint")}` : t("finance.kpi.collectedHint"),
    });
  }
  if (p.canViewInvoices) {
    kpis.push(
      {
        key: "billed",
        icon: FileText,
        tone: "brand",
        label: t("finance.kpi.billed"),
        value: billed ? formatInrCompact(billed.billed_paise) : billedQ.isSuccess ? formatInrCompact(0) : null,
        caption: t("finance.kpi.billedCaption", { count: billed?.eligible_invoice_count ?? 0 }),
        isLoading: isPending(billedQ) || dayPending,
        isError: billedQ.isError,
        onRetry: () => void billedQ.refetch(),
        onPress: () => nav.toRevenue(),
        hint: billed ? `${fmt.money(billed.billed_paise)}. ${t("finance.kpi.billedHint")}` : t("finance.kpi.billedHint"),
      },
      {
        key: "outstanding",
        icon: Wallet,
        tone: dues && dues.pendingPaise > 0 ? "warning" : "neutral",
        label: t("finance.kpi.outstanding"),
        value: dues ? formatInrCompact(dues.pendingPaise) : null,
        caption: dues
          ? t("finance.kpi.outstandingCaption", { residents: dues.pendingResidents, count: dues.openInvoices })
          : "",
        isLoading: isPending(duesQ) || dayPending,
        isError: duesQ.isError,
        onRetry: () => void duesQ.refetch(),
        onPress: () => nav.toInvoices({ status: "OUTSTANDING" }),
        hint: dues ? `${fmt.money(dues.pendingPaise)}. ${t("finance.kpi.outstandingHint")}` : t("finance.kpi.outstandingHint"),
      },
      {
        key: "overdue",
        icon: TriangleAlert,
        tone: dues && dues.overduePaise > 0 ? "danger" : "neutral",
        label: t("finance.kpi.overdue"),
        value: dues ? formatInrCompact(dues.overduePaise) : null,
        caption: dues ? t("finance.kpi.overdueCaption", { count: dues.overdueInvoices }) : "",
        isLoading: isPending(duesQ) || dayPending,
        isError: duesQ.isError,
        onRetry: () => void duesQ.refetch(),
        onPress: () => nav.toDues(),
        hint: dues ? `${fmt.money(dues.overduePaise)}. ${t("finance.kpi.overdueHint")}` : t("finance.kpi.overdueHint"),
      },
      {
        key: "week",
        icon: CalendarClock,
        tone: "info",
        label: t("finance.kpi.week"),
        value: dues ? formatInrCompact(dues.weekPaise) : null,
        caption: dues ? t("finance.kpi.weekCaption", { date: dates.day(dues.weekEnd) }) : "",
        isLoading: isPending(duesQ) || dayPending,
        isError: duesQ.isError,
        onRetry: () => void duesQ.refetch(),
        onPress: () => nav.toDues(),
        hint: dues ? `${fmt.money(dues.weekPaise)}. ${t("finance.kpi.weekHint")}` : t("finance.kpi.weekHint"),
      },
    );
  }
  if (p.canViewRefunds) {
    kpis.push({
      key: "refunds",
      icon: Undo2,
      tone: "neutral",
      label: t("finance.kpi.refunds"),
      value: refunds ? formatInrCompact(refunds.paise) : null,
      caption: !refunds
        ? ""
        : refunds.requests > 0
          ? t("finance.kpi.refundsCaption", { completed: refunds.completed, awaiting: refunds.awaitingApproval })
          : t("finance.kpi.refundsNone"),
      isLoading: isPending(refundsQ) || dayPending,
      isError: refundsQ.isError,
      onRetry: () => void refundsQ.refetch(),
      onPress: () => nav.toRefunds(),
      hint: refunds ? `${fmt.money(refunds.paise)}. ${t("finance.kpi.refundsHint")}` : t("finance.kpi.refundsHint"),
    });
  }

  // ─── Sections ────────────────────────────────────────────────────────────
  type Section = { key: string; icon: LucideIcon; title: string; subtitle: string; onPress: () => void; isWeb?: boolean };
  const sections: Section[] = [];
  if (p.canViewInvoices) {
    sections.push({ key: "invoices", icon: ReceiptText, title: t("finance.sections.invoices"), subtitle: t("finance.sections.invoicesSub"), onPress: () => nav.toInvoices() });
  }
  if (p.canViewPayments) {
    sections.push({ key: "payments", icon: Wallet, title: t("finance.sections.payments"), subtitle: t("finance.sections.paymentsSub"), onPress: () => nav.toPayments() });
  }
  if (p.canViewInvoices) {
    sections.push(
      { key: "dues", icon: CalendarClock, title: t("finance.sections.dues"), subtitle: t("finance.sections.duesSub"), onPress: () => nav.toDues() },
      { key: "revenue", icon: BarChart3, title: t("finance.sections.revenue"), subtitle: t("finance.sections.revenueSub"), onPress: () => nav.toRevenue() },
    );
  }
  if (p.canViewRefunds) {
    sections.push({ key: "refunds", icon: HandCoins, title: t("finance.sections.refunds"), subtitle: t("finance.sections.refundsSub"), onPress: () => nav.toRefunds() });
  }
  if (p.canViewPayments) {
    sections.push({ key: "ledger", icon: PiggyBank, title: t("finance.sections.ledger"), subtitle: t("finance.sections.ledgerSub"), onPress: () => nav.toDepositLedger() });
  }
  sections.push({
    key: "feePlans",
    icon: ReceiptIndianRupee,
    title: t("finance.sections.feePlans"),
    subtitle: t("finance.sections.feePlansSub"),
    onPress: () => openWeb(web.feePlans),
    isWeb: true,
  });

  const duesRows = (duesListQ.data?.pages[0]?.rows ?? []).slice(0, DUES_PREVIEW);
  const duesTotal = duesListQ.data?.pages[0]?.total ?? 0;
  const tx = txQ.data ?? [];

  let reveal = 0;
  return (
    <Screen bottomInset="tabs" refreshing={isPullRefreshing} onRefresh={onRefresh} contentClassName="gap-5">
      <Reveal index={reveal++}>
        <View className="gap-1 px-1">
          <Text variant="subhead" color="muted">
            {t("finance.home.subtitle")}
          </Text>
          <NotPnlNote />
        </View>
      </Reveal>

      {record.mode === "app" || record.mode === "web" ? (
        <Reveal index={reveal++}>
          <Button
            label={record.mode === "app" ? t("finance.record.cta") : t("finance.record.ctaWeb")}
            icon={record.mode === "app" ? IndianRupee : ExternalLink}
            size="lg"
            variant={record.mode === "app" ? "primary" : "secondary"}
            isFullWidth
            accessibilityHint={record.mode === "app" ? t("finance.record.ctaHint") : t("finance.record.ctaWebHint")}
            onPress={() => (record.mode === "app" ? nav.toDues({ pick: true }) : record.openWeb())}
          />
        </Reveal>
      ) : null}

      {kpis.length > 0 ? (
        <Reveal index={reveal++}>
          <View className="gap-2">
            <SectionHeader title={t("finance.kpi.title")} subtitle={t("finance.kpi.subtitle")} />
            <BriefKpiGrid kpis={kpis} />
          </View>
        </Reveal>
      ) : null}

      {p.canViewPayments ? (
        <Reveal index={reveal++}>
          <CollectionsTrendCard
            range={range}
            onRangeChange={setRange}
            data={chartQ.data}
            isLoading={isPending(chartQ) || dayPending}
            error={chartQ.error}
            onRetry={() => void chartQ.refetch()}
            onOpenWeb={() => openWeb(web.revenue)}
            fmt={fmt}
          />
        </Reveal>
      ) : null}

      <Reveal index={reveal++}>
        <View className="gap-2">
          <SectionHeader title={t("finance.sections.title")} />
          <Card padded={false}>
            {sections.map((s, i) => (
              <View key={s.key}>
                {i > 0 ? <ListSeparator isInset /> : null}
                <ListRow
                  title={s.title}
                  subtitle={s.subtitle}
                  leading={<IconWell icon={s.icon} tone="brand" size={36} />}
                  trailing={s.isWeb ? <ExternalLink size={16} color={colors.mutedForeground} /> : undefined}
                  hasChevron={!s.isWeb}
                  onPress={s.onPress}
                  accessibilityHint={s.isWeb ? t("finance.webHint") : undefined}
                />
              </View>
            ))}
          </Card>
        </View>
      </Reveal>

      {p.canViewPayments || p.canViewRefunds ? (
        <Reveal index={reveal++}>
          <View className="gap-2">
            <SectionHeader
              title={t("finance.recent.title")}
              actionLabel={p.canViewPayments ? t("finance.seeAll") : undefined}
              onAction={p.canViewPayments ? () => nav.toPayments() : undefined}
              actionAccessibilityLabel={t("finance.recent.seeAllA11y")}
            />
            <Card padded={false}>
              {txQ.isPending && txQ.fetchStatus !== "idle" ? (
                <View accessible accessibilityLabel={t("common.loading")}>
                  <SkeletonListRow />
                  <ListSeparator isInset />
                  <SkeletonListRow />
                </View>
              ) : txQ.isError ? (
                <FinanceErrorState error={txQ.error} onRetry={() => void txQ.refetch()} onOpenWeb={() => openWeb(web.payments)} />
              ) : tx.length === 0 ? (
                <EmptyState icon={Wallet} title={t("finance.recent.empty")} description={t("finance.recent.emptyBody")} isCompact />
              ) : (
                <CardRows
                  rows={tx}
                  keyOf={(r) => r.key}
                  render={(r) => {
                    const isRefund = r.kind === "REFUND";
                    const v = isRefund ? refundVisual(r.status) : paymentVisual(r.status);
                    const amount = fmt.money(r.amountPaise);
                    const type = isRefund
                      ? t("finance.recent.refund")
                      : (r.planName ?? (r.hasInvoice ? t("finance.invoices.oneOff") : t("finance.recent.payment")));
                    return (
                      <ListRow
                        title={r.name ?? t("finance.unknownResident")}
                        subtitle={[r.number, type, r.mode ? t(paymentModeKey(r.mode)) : null].filter(Boolean).join(" · ")}
                        meta={fmt.dateTime(r.at)}
                        leading={<IconWell icon={isRefund ? Undo2 : v.icon} tone={isRefund ? "info" : v.tone} size={40} shape="circle" />}
                        trailing={
                          <View className="items-end gap-1">
                            <Text variant="headline" style={TABULAR}>
                              {isRefund ? `− ${amount}` : amount}
                            </Text>
                            {isRefund ? <RefundStatusPill status={r.status} /> : null}
                          </View>
                        }
                        trailingAccessibilityLabel={`${isRefund ? t("finance.recent.refundA11y", { amount }) : amount}, ${t(v.labelKey)}`}
                        onPress={() => (isRefund ? nav.toRefund(r.id) : nav.toPayment(r.id))}
                      />
                    );
                  }}
                />
              )}
            </Card>
          </View>
        </Reveal>
      ) : null}

      {p.canViewInvoices ? (
        <Reveal index={reveal++}>
          <View className="gap-2">
            <SectionHeader
              title={t("finance.dues.title")}
              subtitle={duesTotal > 0 ? t("finance.dues.count", { count: duesTotal }) : undefined}
              actionLabel={duesTotal > DUES_PREVIEW ? t("finance.seeAll") : undefined}
              onAction={duesTotal > DUES_PREVIEW ? () => nav.toDues() : undefined}
              actionAccessibilityLabel={t("finance.dues.seeAllA11y")}
            />
            <Card padded={false}>
              {duesListQ.isPending && duesListQ.fetchStatus !== "idle" ? (
                <View accessible accessibilityLabel={t("common.loading")}>
                  <SkeletonListRow />
                  <ListSeparator isInset />
                  <SkeletonListRow />
                </View>
              ) : duesListQ.isError ? (
                <EmptyState
                  icon={CircleAlert}
                  tone="danger"
                  title={t("finance.loadError")}
                  action={{ label: t("common.retry"), onPress: () => void duesListQ.refetch() }}
                  isCompact
                />
              ) : duesRows.length === 0 ? (
                <EmptyState icon={CircleCheck} tone="success" title={t("finance.dues.empty")} description={t("finance.dues.emptyBody")} isCompact />
              ) : (
                <CardRows
                  rows={duesRows}
                  keyOf={(r) => r.id}
                  render={(r) => (
                    <FinanceDueListRow
                      row={r}
                      today={day.today}
                      day={dates.day}
                      fmt={fmt}
                      onPress={() => nav.toInvoice(r.id)}
                      accessibilityHint={t("finance.invoices.openHint")}
                    />
                  )}
                />
              )}
            </Card>
          </View>
        </Reveal>
      ) : null}

      <NotPnlNote className="px-1 text-center" />
    </Screen>
  );
}
