/**
 * Accountant Dashboard (`/accountant/dashboard`; web
 * src/components/accountant/dashboard/AccountantDashboardScreen.tsx at
 * parity, phone layout, READ-ONLY). Every section the accountant's bag denies
 * is left out, never shown as ₹0 (invoices_view / payments_view / refunds).
 *
 * 1. Greeting on the property clock + the assigned property.
 * 2. KPIs (web, same figures and links): Total outstanding (all-time
 *    fn_collection_report → Invoices "still owed"), Today's collection
 *    (+ this month → Payments "today"), Pending payments (owed, not yet due →
 *    Invoices ISSUED), Overdue invoices (→ Invoices OVERDUE).
 * 3. Refunds to follow up: waiting for a Hostel Admin (maker-checker lives
 *    with the admin) and approved ones the web pays out → Refunds tab.
 * 4. Collection performance: Days Sales Outstanding (owed now ÷ billed in the
 *    last 90 days × 90) and the all-time collection rate.
 * 5. Collection overview: today / this week (Monday start) / this month,
 *    successful payments by payment date.
 * 6. Dues by age (fn_aging_buckets): icon + label + amount + share bar.
 * 7. Recent payments and recent invoices (six each) → their details.
 *
 * "Collections only, not P&L" throughout (no expense data exists). Live:
 * the shell's invoices realtime channel, focus refetch of stale reads
 * (payments and refunds are not in the realtime publication) and pull to
 * refresh. No property assigned → web's "No property assigned yet" card.
 */
import { useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  CalendarClock,
  CircleAlert,
  CircleCheck,
  FileText,
  Gauge,
  Hourglass,
  Lock,
  Moon,
  Percent,
  ReceiptText,
  Sun,
  Sunrise,
  Sunset,
  Timer,
  TrendingUp,
  TriangleAlert,
  Undo2,
  Wallet,
  type LucideIcon,
} from "lucide-react-native";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Button,
  Card,
  EmptyState,
  IconWell,
  KeyValueRow,
  ListSeparator,
  Reveal,
  Screen,
  SectionHeader,
  Skeleton,
  SkeletonListRow,
  Text,
  useNotify,
} from "@/design";
import { AttentionCard, type AttentionItem } from "@/features/admin/dashboard/components/AttentionCard";
import { useFeeDates } from "@/features/fees/components";
import { minutesNowInTimezone } from "@/features/mess/model";
import { useRefundPendingCount } from "@/features/finance/refunds/queries";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { BriefKpiGrid, type BriefKpi } from "@/features/staff/brief/components/BriefKpiGrid";
import { greetingKey } from "@/features/staff/brief/model";
import { AGING_BUCKETS, AGING_VISUAL } from "@/features/staff/reports/model";
import { useAgingBuckets, useCollectionReport } from "@/features/staff/reports/queries";
import { useStaffRealtime } from "@/features/staff/shared/live";
import { useStaffToday } from "@/features/staff/shared/today";
import { useNow } from "@/hooks/use-now";
import { shiftDateKey } from "@/lib/property-time";
import { toneSpecs } from "@/theme/status";
import { useCSSColor } from "@/theme/use-theme-colors";

import { CardRows, FinanceInvoiceListRow, FinancePaymentListRow, NotPnlNote, TABULAR } from "../components/FinanceBits";
import { useFinance } from "../context";
import { formatInrCompact } from "../money";
import { FinanceNoProperty } from "../screens/FinanceNoProperty";
import { clampPct, daysSalesOutstanding, notYetDueCount, sharePercent } from "./model";
import { useApprovedRefundCount, useCollectionTotals, useRecentInvoices, useRecentPayments } from "./queries";

const GREETING_ICON: Record<string, LucideIcon> = {
  "studentHome.greeting.morning": Sunrise,
  "studentHome.greeting.afternoon": Sun,
  "studentHome.greeting.evening": Sunset,
  "studentHome.greeting.night": Moon,
};

type Refetchable = { refetch: () => Promise<unknown>; isStale: boolean; isEnabled: boolean; isFetching: boolean };

const isPending = (q: { isPending: boolean; fetchStatus: string }) => q.isPending && q.fetchStatus !== "idle";

export function AccountantDashboardScreen() {
  const { scope, permissions: p } = useFinance();
  if (!scope.propertyId) return <FinanceNoProperty />;
  if (!p.canViewInvoices && !p.canViewPayments && !p.canViewRefunds) return <NothingToShow />;
  return <Dashboard key={scope.propertyId} propertyId={scope.propertyId} />;
}

function NothingToShow() {
  const { t } = useTranslation();
  return (
    <Screen bottomInset="tabs">
      <EmptyState icon={Lock} title={t("accountantPortal.noAccess.title")} description={t("accountantPortal.dashboard.noModules")} />
    </Screen>
  );
}

/** A titled card with an icon well (web BriefPanel). */
function Panel({
  icon,
  tone,
  title,
  subtitle,
  children,
}: {
  icon: LucideIcon;
  tone: "success" | "warning" | "brand" | "info";
  title: string;
  subtitle?: string;
  children: ReactNode;
}) {
  return (
    <Card padded={false}>
      <View className="flex-row items-center gap-3 px-4 pb-2 pt-4">
        <IconWell icon={icon} tone={tone} size={36} />
        <View className="min-w-0 flex-1">
          <Text variant="headline" accessibilityRole="header">
            {title}
          </Text>
          {subtitle ? (
            <Text variant="footnote" color="muted">
              {subtitle}
            </Text>
          ) : null}
        </View>
      </View>
      <View className="px-4 pb-4">{children}</View>
    </Card>
  );
}

function RetryState({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={CircleAlert}
      tone="danger"
      title={t("finance.loadError")}
      action={{ label: t("common.retry"), onPress: onRetry }}
      isCompact
    />
  );
}

/** A thin decorative share bar (the figure next to it carries the meaning). */
function ShareBar({ pct, solidClass }: { pct: number; solidClass: string }) {
  return (
    <View className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-secondary" accessible={false} importantForAccessibility="no">
      <View className={`h-1.5 rounded-full ${solidClass}`} style={{ width: `${clampPct(pct)}%` }} />
    </View>
  );
}

function Dashboard({ propertyId }: { propertyId: string }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const { scope, permissions: p, nav, web } = useFinance();
  const { workspace } = useShellWorkspace();
  const now = useNow(60_000);
  const day = useStaffToday(propertyId, now);
  const dates = useFeeDates(day.tz);
  const fmt = dates.fmt;
  const primary = useCSSColor("primary");
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  useStaffRealtime(propertyId);

  const canInv = p.canViewInvoices;
  const canPay = p.canViewPayments;
  const canRef = p.canViewRefunds;
  // fn_collection_report is SECURITY INVOKER: its received / refunded sums
  // read `payments` and `refunds` under the caller's RLS. Without both, the
  // rate is silently wrong (0% or overstated), so it is shown as "—".
  // DSO, outstanding, overdue and aging use invoices only.
  const canRate = canInv && canPay && canRef;

  // All-time cohort (every live invoice) + the last 90 days (DSO denominator), property calendar.
  const last90 = { from: shiftDateKey(day.today, -89), to: day.today };
  const allTimeQ = useCollectionReport(scope, null, canInv);
  const last90Q = useCollectionReport(scope, last90, canInv && day.isReady);
  const agingQ = useAgingBuckets(scope, canInv);
  const totalsQ = useCollectionTotals(scope, day, canPay);
  const paymentsQ = useRecentPayments(scope, canPay);
  const invoicesQ = useRecentInvoices(scope, canInv);
  const pendingRefundsQ = useRefundPendingCount(scope, canRef);
  const approvedRefundsQ = useApprovedRefundCount(scope, canRef);

  const all: Refetchable[] = [allTimeQ, last90Q, agingQ, totalsQ, paymentsQ, invoicesQ, pendingRefundsQ, approvedRefundsQ];
  const allRef = useRef(all);
  allRef.current = all;

  // Coming back refreshes what realtime does not cover (payments, refunds).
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

  // ─── KPIs ────────────────────────────────────────────────────────────────
  const report = allTimeQ.data;
  const reportLoading = isPending(allTimeQ);
  const overdueCount = report?.overdue_count ?? 0;
  const pendingCount = report ? notYetDueCount(report.due_unpaid_count, report.overdue_count) : 0;
  const totals = totalsQ.data;
  const kpis: BriefKpi[] = [];
  if (canInv) {
    kpis.push({
      key: "outstanding",
      icon: Wallet,
      tone: "info",
      label: t("accountantPortal.kpi.outstanding"),
      value: report ? formatInrCompact(report.pending_paise) : allTimeQ.isSuccess ? formatInrCompact(0) : null,
      caption: t("accountantPortal.kpi.outstandingCaption"),
      isLoading: reportLoading,
      isError: allTimeQ.isError,
      onRetry: () => void allTimeQ.refetch(),
      onPress: () => nav.toInvoices({ status: "OUTSTANDING" }),
      hint: report
        ? `${fmt.money(report.pending_paise)}. ${t("accountantPortal.kpi.outstandingHint")}`
        : t("accountantPortal.kpi.outstandingHint"),
    });
  }
  if (canPay) {
    kpis.push({
      key: "today",
      icon: TrendingUp,
      tone: "success",
      label: t("accountantPortal.kpi.today"),
      value: totals ? formatInrCompact(totals.today) : null,
      caption: totals
        ? t("accountantPortal.kpi.todayCaption", { amount: formatInrCompact(totals.month) })
        : t("accountantPortal.kpi.todayCaptionEmpty"),
      isLoading: isPending(totalsQ) || !day.isReady,
      isError: totalsQ.isError,
      onRetry: () => void totalsQ.refetch(),
      onPress: () => nav.toPayments({ today: true }),
      hint: totals ? `${fmt.money(totals.today)}. ${t("accountantPortal.kpi.todayHint")}` : t("accountantPortal.kpi.todayHint"),
    });
  }
  if (canInv) {
    kpis.push(
      {
        key: "pending",
        icon: Hourglass,
        tone: pendingCount > 0 ? "warning" : "neutral",
        label: t("accountantPortal.kpi.pending"),
        value: report ? fmt.count(pendingCount) : null,
        caption: t("accountantPortal.kpi.pendingCaption"),
        isLoading: reportLoading,
        isError: allTimeQ.isError,
        onRetry: () => void allTimeQ.refetch(),
        onPress: () => nav.toInvoices({ status: "ISSUED" }),
        hint: t("accountantPortal.kpi.pendingHint"),
      },
      {
        key: "overdue",
        icon: TriangleAlert,
        tone: overdueCount > 0 ? "danger" : "neutral",
        label: t("accountantPortal.kpi.overdue"),
        value: report ? fmt.count(overdueCount) : null,
        caption: report
          ? t("accountantPortal.kpi.overdueCaption", { amount: formatInrCompact(report.overdue_balance_paise) })
          : t("accountantPortal.kpi.overdueCaptionEmpty"),
        isLoading: reportLoading,
        isError: allTimeQ.isError,
        onRetry: () => void allTimeQ.refetch(),
        onPress: () => nav.toInvoices({ status: "OVERDUE" }),
        hint: t("accountantPortal.kpi.overdueHint"),
      },
    );
  }

  // ─── Refunds to follow up ────────────────────────────────────────────────
  const refundItems: AttentionItem[] = canRef
    ? [
        {
          key: "pending",
          icon: Hourglass,
          tone: "warning",
          label: t("accountantPortal.refunds.awaiting"),
          description: t("accountantPortal.refunds.awaitingSub"),
          count: pendingRefundsQ.data,
          isLoading: isPending(pendingRefundsQ),
          isError: pendingRefundsQ.isError,
          onRetry: () => void pendingRefundsQ.refetch(),
          onPress: () => nav.toRefunds({ view: "pending" }),
          hint: t("accountantPortal.refunds.awaitingHint"),
        },
        {
          key: "approved",
          icon: Undo2,
          tone: "info",
          label: t("accountantPortal.refunds.approved"),
          description: t("accountantPortal.refunds.approvedSub"),
          count: approvedRefundsQ.data,
          isLoading: isPending(approvedRefundsQ),
          isError: approvedRefundsQ.isError,
          onRetry: () => void approvedRefundsQ.refetch(),
          // APPROVED refunds live in History (Pending = PENDING_APPROVAL only).
          onPress: () => nav.toRefunds({ view: "history" }),
          hint: t("accountantPortal.refunds.approvedHint"),
        },
      ]
    : [];

  // ─── Derived panels ──────────────────────────────────────────────────────
  const noInvoices = canInv && allTimeQ.isSuccess && (report?.eligible_invoice_count ?? 0) === 0;
  const dso = report && last90Q.data ? daysSalesOutstanding(report.pending_paise, last90Q.data.billed_paise) : null;
  const rate = report?.collection_rate_pct ?? 0;
  const aging = agingQ.data;
  const agingTotal = AGING_BUCKETS.reduce((s, b) => s + (aging?.[b]?.paise ?? 0), 0);

  const gKey = greetingKey(Math.floor(minutesNowInTimezone(day.tz, new Date(now)) / 60));
  const GreetingIcon = GREETING_ICON[gKey] ?? Sun;
  const dateLine = fmt.weekdayDayMonth(new Date(now));
  const place = workspace.propertyName ?? "";

  let reveal = 0;
  return (
    <Screen bottomInset="tabs" refreshing={isPullRefreshing} onRefresh={onRefresh} contentClassName="gap-5">
      <Reveal index={reveal++}>
        <View
          accessible
          accessibilityRole="header"
          accessibilityLabel={[t(gKey), place, dateLine].filter(Boolean).join(". ")}
          className="flex-row items-center gap-3 px-1"
          style={{ minHeight: 44 }}
        >
          <View className="h-12 w-12 items-center justify-center rounded-2xl bg-tone-brand-bg" style={{ borderCurve: "continuous" }}>
            <GreetingIcon size={24} color={primary} strokeWidth={2} />
          </View>
          <View className="min-w-0 flex-1">
            <Text variant="footnote" color="muted" numberOfLines={1}>
              {dateLine}
            </Text>
            <Text variant="title2" numberOfLines={1}>
              {t(gKey)}
            </Text>
            {place ? (
              <Text variant="subhead" color="muted" numberOfLines={1}>
                {[place, workspace.tenantName].filter(Boolean).join(" · ")}
              </Text>
            ) : null}
          </View>
        </View>
      </Reveal>

      {kpis.length > 0 ? (
        <Reveal index={reveal++}>
          <View className="gap-2">
            <SectionHeader title={t("accountantPortal.kpi.title")} subtitle={t("accountantPortal.kpi.subtitle")} />
            <BriefKpiGrid kpis={kpis} />
          </View>
        </Reveal>
      ) : null}

      {canRef ? (
        <Reveal index={reveal++}>
          <AttentionCard
            items={refundItems}
            fmt={fmt}
            title={t("accountantPortal.refunds.title")}
            subtitle={t("accountantPortal.refunds.cardSubtitle")}
            allClear={t("accountantPortal.refunds.allClear")}
          />
        </Reveal>
      ) : null}

      {noInvoices ? (
        <Reveal index={reveal++}>
          <Card>
            <EmptyState icon={FileText} title={t("accountantPortal.dashboard.noInvoices")} description={t("accountantPortal.dashboard.noInvoicesBody")} isCompact />
          </Card>
        </Reveal>
      ) : null}

      {canInv && !noInvoices ? (
        <Reveal index={reveal++}>
          <Panel icon={Gauge} tone="brand" title={t("accountantPortal.performance.title")}>
            {allTimeQ.isError ? (
              <RetryState onRetry={() => void allTimeQ.refetch()} />
            ) : (
              <View className="gap-4">
                <View className="flex-row items-center gap-3">
                  <IconWell icon={Timer} tone="brand" size={36} shape="circle" />
                  <View className="min-w-0 flex-1">
                    <Text variant="footnote" color="muted">
                      {t("accountantPortal.performance.dso")}
                    </Text>
                    {reportLoading || isPending(last90Q) ? (
                      <Skeleton className="mt-1 h-6 w-20" />
                    ) : last90Q.isError ? (
                      <View className="flex-row items-center gap-2">
                        <Text variant="title3" color="muted">
                          —
                        </Text>
                        <Button
                          label={t("common.retry")}
                          size="sm"
                          variant="danger-soft"
                          onPress={() => void last90Q.refetch()}
                          accessibilityHint={t("accountantPortal.performance.dsoRetryHint")}
                        />
                      </View>
                    ) : (
                      <Text variant="title3" style={TABULAR}>
                        {dso === null ? "—" : t("accountantPortal.performance.days", { count: dso, value: fmt.count(dso) })}
                      </Text>
                    )}
                    {!reportLoading && !last90Q.isError && dso === null && last90Q.isSuccess ? (
                      <Text variant="caption1" color="muted">
                        {t("accountantPortal.performance.dsoNone")}
                      </Text>
                    ) : null}
                  </View>
                </View>
                <View className="gap-1.5">
                  <View className="flex-row items-center justify-between gap-2">
                    <View className="flex-row items-center gap-1">
                      <Percent size={14} color={primary} />
                      <Text variant="footnote" color="muted">
                        {t("accountantPortal.performance.rate")}
                      </Text>
                    </View>
                    {!canRate ? (
                      <Text variant="subhead" color="muted" style={TABULAR}>
                        —
                      </Text>
                    ) : reportLoading ? (
                      <Skeleton className="h-4 w-12" />
                    ) : (
                      <Text variant="subhead" className="font-semibold text-tone-success" style={TABULAR}>
                        {`${rate.toFixed(1)}%`}
                      </Text>
                    )}
                  </View>
                  {canRate ? (
                    <View className="flex-row">
                      <ShareBar pct={reportLoading ? 0 : rate} solidClass={toneSpecs.success.className.solid} />
                    </View>
                  ) : null}
                  <Text variant="caption1" color="muted">
                    {canRate ? t("accountantPortal.performance.rateCaption") : t("accountantPortal.performance.rateNeedsAccess")}
                  </Text>
                </View>
              </View>
            )}
          </Panel>
        </Reveal>
      ) : null}

      {canPay ? (
        <Reveal index={reveal++}>
          <Panel icon={TrendingUp} tone="success" title={t("accountantPortal.overview.title")} subtitle={t("accountantPortal.overview.subtitle")}>
            {isPending(totalsQ) || !day.isReady ? (
              <View className="gap-3 py-2" accessible accessibilityLabel={t("common.loading")}>
                <Skeleton className="h-5 w-full" />
                <Skeleton className="h-5 w-4/5" />
                <Skeleton className="h-5 w-3/5" />
              </View>
            ) : totalsQ.isError || !totals ? (
              <RetryState onRetry={() => void totalsQ.refetch()} />
            ) : (
              <View>
                <KeyValueRow label={t("accountantPortal.overview.today")} value={fmt.money(totals.today)} valueAlign="right" />
                <KeyValueRow label={t("accountantPortal.overview.week")} value={fmt.money(totals.week)} valueAlign="right" hasDivider />
                <KeyValueRow label={t("accountantPortal.overview.month")} value={fmt.money(totals.month)} valueAlign="right" isStrong hasDivider />
                <View className="pt-3">
                  <Button
                    label={t("accountantPortal.overview.seePayments")}
                    icon={Wallet}
                    variant="secondary"
                    isFullWidth
                    onPress={() => nav.toPayments()}
                  />
                </View>
              </View>
            )}
          </Panel>
        </Reveal>
      ) : null}

      {canInv && !noInvoices ? (
        <Reveal index={reveal++}>
          <Panel icon={CalendarClock} tone="warning" title={t("accountantPortal.aging.title")} subtitle={t("accountantPortal.aging.subtitle")}>
            {isPending(agingQ) ? (
              <View className="gap-3 py-2" accessible accessibilityLabel={t("common.loading")}>
                <Skeleton className="h-5 w-full" />
                <Skeleton className="h-5 w-4/5" />
              </View>
            ) : agingQ.isError || !aging ? (
              <RetryState onRetry={() => void agingQ.refetch()} />
            ) : (
              <View>
                {AGING_BUCKETS.map((b, i) => {
                  const visual = AGING_VISUAL[b];
                  const paise = aging[b]?.paise ?? 0;
                  const share = sharePercent(paise, agingTotal);
                  const label = t(`staffReports.collections.buckets.${b}`);
                  return (
                    <View key={b}>
                      {i > 0 ? <ListSeparator /> : null}
                      <View
                        className="flex-row items-center gap-3 py-2.5"
                        accessible
                        accessibilityLabel={t("accountantPortal.aging.rowA11y", { label, amount: fmt.money(paise), share })}
                      >
                        <IconWell icon={visual.icon} tone={visual.tone} size={32} shape="circle" />
                        <View className="min-w-0 flex-1 gap-1.5">
                          <View className="flex-row items-baseline justify-between gap-3">
                            <Text variant="subhead" numberOfLines={1} className="flex-1">
                              {label}
                            </Text>
                            <Text variant="subhead" className="font-semibold" style={TABULAR}>
                              {fmt.money(paise)}
                            </Text>
                          </View>
                          <View className="flex-row items-center gap-2">
                            <ShareBar pct={share} solidClass={toneSpecs[visual.tone].className.solid} />
                            <Text variant="caption1" color="muted" style={TABULAR}>
                              {`${share}%`}
                            </Text>
                          </View>
                        </View>
                      </View>
                    </View>
                  );
                })}
                <View className="pt-3">
                  <Button
                    label={t("accountantPortal.aging.seeOwed")}
                    icon={ReceiptText}
                    variant="secondary"
                    isFullWidth
                    onPress={() => nav.toInvoices({ status: "OUTSTANDING" })}
                  />
                </View>
              </View>
            )}
          </Panel>
        </Reveal>
      ) : null}

      {canPay ? (
        <Reveal index={reveal++}>
          <View className="gap-2">
            <SectionHeader
              title={t("accountantPortal.recent.payments")}
              actionLabel={t("finance.seeAll")}
              onAction={() => nav.toPayments()}
              actionAccessibilityLabel={t("accountantPortal.recent.paymentsSeeAll")}
            />
            <Card padded={false}>
              {isPending(paymentsQ) ? (
                <View accessible accessibilityLabel={t("common.loading")}>
                  <SkeletonListRow />
                  <ListSeparator isInset />
                  <SkeletonListRow />
                </View>
              ) : paymentsQ.isError ? (
                <RetryState onRetry={() => void paymentsQ.refetch()} />
              ) : (paymentsQ.data ?? []).length === 0 ? (
                <EmptyState icon={Wallet} title={t("finance.recent.empty")} description={t("finance.recent.emptyBody")} isCompact />
              ) : (
                <CardRows
                  rows={paymentsQ.data ?? []}
                  keyOf={(r) => r.id}
                  render={(r) => <FinancePaymentListRow row={r} fmt={fmt} onPress={() => nav.toPayment(r.id)} />}
                />
              )}
            </Card>
          </View>
        </Reveal>
      ) : null}

      {canInv && !noInvoices ? (
        <Reveal index={reveal++}>
          <View className="gap-2">
            <SectionHeader
              title={t("accountantPortal.recent.invoices")}
              actionLabel={t("finance.seeAll")}
              onAction={() => nav.toInvoices()}
              actionAccessibilityLabel={t("accountantPortal.recent.invoicesSeeAll")}
            />
            <Card padded={false}>
              {isPending(invoicesQ) ? (
                <View accessible accessibilityLabel={t("common.loading")}>
                  <SkeletonListRow />
                  <ListSeparator isInset />
                  <SkeletonListRow />
                </View>
              ) : invoicesQ.isError ? (
                <RetryState onRetry={() => void invoicesQ.refetch()} />
              ) : (invoicesQ.data ?? []).length === 0 ? (
                <EmptyState icon={CircleCheck} title={t("finance.invoices.empty")} isCompact />
              ) : (
                <CardRows
                  rows={invoicesQ.data ?? []}
                  keyOf={(r) => r.id}
                  render={(r) => (
                    <FinanceInvoiceListRow row={r} today={day.today} day={dates.day} fmt={fmt} onPress={() => nav.toInvoice(r.id)} />
                  )}
                />
              )}
            </Card>
          </View>
        </Reveal>
      ) : null}

      <Button
        label={t("accountantPortal.dashboard.moreOnWeb")}
        variant="ghost"
        isFullWidth
        accessibilityHint={t("finance.webHint")}
        onPress={() => openWeb(web.home)}
      />
      <NotPnlNote className="px-1 text-center" />
    </Screen>
  );
}
