/**
 * Hostel Admin Dashboard (V2-PLAN §4 Admin tab 1, Phase 4.1; web
 * src/routes/_authenticated/admin.dashboard.tsx at parity, phone layout).
 *
 * 1. Plan-expiry banner (tenant subscription inside the 7-day window or ended).
 * 2. Greeting on the property clock + the active property (tap → switcher
 *    when the admin has more than one; the header pill does the same).
 * 3. KPI tiles (web DashboardStatCard × 4, plus dues and approvals):
 *    Occupancy · Residents (+ new this month) · Collections MTD (vs the same
 *    days last month) · Attendance today (pp vs yesterday) · Overdue dues ·
 *    Pending approvals. Each opens the screen that explains it.
 * 4. Needs your attention: open complaints, KYC, refunds, leave, move-outs.
 * 5. Today's operations: the Brief's gate / visitor reads (same keys) with
 *    "Open brief" into the Operations hub.
 * 6. Occupancy tower + per-block columns (the brand-gradient visual).
 * 7. Collections trend (this / last month; "collections only, not P&L").
 * 8. KYC approvals (web KycApprovalQueueCard, 3 rows → Approvals).
 * 9. Recent activity.
 *
 * Property switch: the body is keyed by the active property, so every read
 * re-keys (`staffKey(tenant, property, …)`) and local state (chart range)
 * resets; the provider drops the previous property's cache. Live: the shell
 * realtime channel (complaints, gate, attendance, students, invoices) +
 * focus refetch of stale reads (beds, documents, refunds, leave and the
 * subscription are not in the realtime publication) + pull to refresh.
 */
import { useFocusEffect, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  AlarmClock,
  BedDouble,
  Bell,
  Building2,
  CalendarCheck,
  ChevronRight,
  CircleAlert,
  ClipboardCheck,
  DoorOpen,
  IdCard,
  IndianRupee,
  Moon,
  ReceiptIndianRupee,
  Sun,
  Sunrise,
  Sunset,
  TriangleAlert,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react-native";
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import { Card, EmptyState, Reveal, Screen, SectionHeader, Text, useNotify } from "@/design";
import { useRefundPendingCount } from "@/features/finance/refunds/queries";
import { useNotificationPresenter } from "@/features/notifications/present";
import { useAdminProperty } from "@/features/shell/admin-property";
import { useNow } from "@/hooks/use-now";
import { useFormatters } from "@/lib/format";
import { adminStack, adminTab } from "@/lib/routes";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { useShellNavigate } from "@/lib/shell-navigation";
import { useCSSColor } from "@/theme/use-theme-colors";

import { minutesNowInTimezone } from "@/features/mess/model";
import { formatInrCompact, signedNumber } from "@/features/finance/money";
import { BriefKpiGrid, type BriefKpi } from "@/features/staff/brief/components/BriefKpiGrid";
import { greetingKey } from "@/features/staff/brief/model";
import {
  useBriefLateReturns,
  useBriefOutPasses,
  useBriefPendingComplaints,
  useBriefPendingPasses,
  useBriefStudentCount,
  useBriefVisitorsToday,
} from "@/features/staff/brief/queries";
import { KycQueueList } from "@/features/staff/kyc/KycQueueList";
import { useKycPendingCount } from "@/features/staff/kyc/queries";
import { useLeavePendingCount } from "@/features/staff/leave/queries";
import { propertyOccupancyTotal } from "@/features/staff/reports/model";
import { useAgingBuckets, useOccupancyReport } from "@/features/staff/reports/queries";
import { useStaffRealtime } from "@/features/staff/shared/live";
import { useStaffToday } from "@/features/staff/shared/today";
import { useStaffNavigator } from "@/features/staff/staff-navigator";
import { useStaffScope } from "@/features/staff/staff-scope";
import { useMoveOutCount } from "@/features/staff/students/queries";

import { AttentionCard, type AttentionItem } from "./components/AttentionCard";
import { CollectionsTrendCard } from "@/features/finance/components/CollectionsTrendCard";
import { OccupancyTowerCard } from "./components/OccupancyTowerCard";
import { PlanExpiryBanner } from "./components/PlanExpiryBanner";
import { RecentActivityCard } from "./components/RecentActivityCard";
import { duesSummary, type AdminActivityItem, type CollectionsRange } from "./model";
import {
  useAdminRecentActivity,
  useAttendanceRate,
  useCollectionsSummary,
  useNewResidentsThisMonth,
  usePlanExpiry,
} from "./queries";

type Refetchable = { refetch: () => Promise<unknown>; isStale: boolean; isEnabled: boolean; isFetching: boolean };

const GREETING_ICON: Record<string, LucideIcon> = {
  "studentHome.greeting.morning": Sunrise,
  "studentHome.greeting.afternoon": Sun,
  "studentHome.greeting.evening": Sunset,
  "studentHome.greeting.night": Moon,
};

function placeOf(city: string, state: string): string {
  return [city, state].filter((v) => v && v !== "TBD").join(", ");
}

function useOpenWeb() {
  const { t } = useTranslation();
  const notify = useNotify();
  return useCallback(
    (path: string) => {
      void WebBrowser.openBrowserAsync(`${WEB_APP_ORIGIN}${path}`).catch(() => notify.error(t("adminDashboard.webFailed")));
    },
    [notify, t],
  );
}

export function AdminDashboardScreen() {
  const { t } = useTranslation();
  const { tenantId } = useStaffScope();
  const { active } = useAdminProperty();
  const planQ = usePlanExpiry(tenantId);
  const openWeb = useOpenWeb();
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  if (!active) {
    // Web: "Add your first property" → /admin/properties (setup stays on web, §9).
    return (
      <Screen
        refreshing={isPullRefreshing}
        onRefresh={() => {
          setPullRefreshing(true);
          void planQ.refetch().finally(() => setPullRefreshing(false));
        }}
      >
        {planQ.data ? <PlanExpiryBanner expiry={planQ.data} /> : null}
        <Card padded={false}>
          <EmptyState
            icon={Building2}
            tone="brand"
            title={t("adminDashboard.noProperty.title")}
            description={t("adminDashboard.noProperty.body")}
            action={{ label: t("shell.continueOnWeb"), onPress: () => openWeb("/admin/properties") }}
          />
        </Card>
      </Screen>
    );
  }

  // Keyed: a property switch starts a fresh body (queries re-key, chart range resets).
  return <PropertyDashboard key={active.id} propertyId={active.id} />;
}

function PropertyDashboard({ propertyId }: { propertyId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const shellNavigate = useShellNavigate();
  const nav = useStaffNavigator();
  const openWeb = useOpenWeb();
  const { tenantId } = useStaffScope();
  const { active, properties } = useAdminProperty();
  const now = useNow(30_000);
  const day = useStaffToday(propertyId, now);
  const fmt = useFormatters(day.tz);
  const { relativeTime } = useNotificationPresenter();
  const primary = useCSSColor("primary");
  const scope = { tenantId, propertyId };
  const [range, setRange] = useState<CollectionsRange>("this-month");
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  // ─── Reads (shared keys where another module already reads the same) ────
  const planQ = usePlanExpiry(tenantId);
  const occupancyQ = useOccupancyReport(scope);
  const studentsQ = useBriefStudentCount({ ...scope, enabled: true });
  const newStudentsQ = useNewResidentsThisMonth(scope, day);
  const mtdQ = useCollectionsSummary(scope, "this-month", day);
  const chartQ = useCollectionsSummary(scope, range, day);
  const attendanceQ = useAttendanceRate(scope, day);
  const agingQ = useAgingBuckets(scope);
  const complaintsQ = useBriefPendingComplaints({ ...scope, enabled: true });
  const kycQ = useKycPendingCount(tenantId, propertyId);
  const refundsQ = useRefundPendingCount({ tenantId, propertyId });
  const leaveQ = useLeavePendingCount(tenantId, propertyId);
  const moveOutQ = useMoveOutCount(scope, true);
  const passesQ = useBriefPendingPasses({ ...scope, enabled: true });
  const outQ = useBriefOutPasses({ ...scope, enabled: true });
  const visitorsQ = useBriefVisitorsToday({ ...scope, enabled: true }, day);
  const lateQ = useBriefLateReturns({ ...scope, enabled: true }, day);
  const activityQ = useAdminRecentActivity(scope);
  useStaffRealtime(propertyId);

  const all: Refetchable[] = [
    planQ, occupancyQ, studentsQ, newStudentsQ, mtdQ, chartQ, attendanceQ, agingQ, complaintsQ,
    kycQ, refundsQ, leaveQ, moveOutQ, passesQ, outQ, visitorsQ, lateQ, activityQ,
  ];
  const allRef = useRef(all);
  allRef.current = all;

  // Coming back to the tab refreshes what realtime does not cover (beds,
  // documents, refunds, leave, subscription, activity). Fresh reads are skipped.
  useFocusEffect(
    useCallback(() => {
      // Only enabled reads (refetch() would also run a disabled one, e.g. before the
      // property timezone is known) and never on top of a fetch already in flight.
      for (const q of allRef.current) if (q.isEnabled && q.isStale && !q.isFetching) void q.refetch();
    }, []),
  );

  const onRefresh = () => {
    setPullRefreshing(true);
    const runs = allRef.current.filter((q) => q.isEnabled).map((q) => q.refetch());
    void Promise.allSettled(runs).finally(() => setPullRefreshing(false));
  };

  const isPending = (q: { isPending: boolean; fetchStatus: string }) => q.isPending && q.fetchStatus !== "idle";
  const dayPending = !day.isReady;

  // ─── KPIs ────────────────────────────────────────────────────────────────
  const occTotal = occupancyQ.data ? propertyOccupancyTotal(occupancyQ.data) : null;
  const occPct = occTotal ? Math.round(occTotal.occupancy_pct) : null;
  const occupiable = occTotal ? occTotal.occupied_beds + occTotal.vacant_beds : 0;
  const mtd = mtdQ.data;
  const att = attendanceQ.data;
  const dues = agingQ.data ? duesSummary(agingQ.data) : null;
  const newResidents = newStudentsQ.data ?? 0;
  // Same three queues (and keys) as the Approvals tab badge.
  const approvalsTotal = (kycQ.data ?? 0) + (refundsQ.data ?? 0) + (leaveQ.data ?? 0);

  const kpis: BriefKpi[] = [
    {
      key: "occupancy",
      icon: BedDouble,
      tone: "brand",
      label: t("adminDashboard.kpi.occupancy"),
      value: occPct === null ? null : `${occPct}%`,
      caption: occTotal
        ? t("adminDashboard.kpi.occupancyCaption", { occupied: fmt.count(occTotal.occupied_beds), total: fmt.count(occupiable) })
        : "",
      isLoading: isPending(occupancyQ),
      isError: occupancyQ.isError,
      onRetry: () => void occupancyQ.refetch(),
      onPress: () => nav.toVacancy(),
      hint: t("adminDashboard.kpi.occupancyHint"),
    },
    {
      key: "residents",
      icon: Users,
      tone: "info",
      label: t("adminDashboard.kpi.residents"),
      value: studentsQ.data ?? 0,
      caption: t("adminDashboard.kpi.residentsCaption"),
      trend:
        newStudentsQ.data !== undefined && newResidents > 0
          ? { direction: "up", label: t("adminDashboard.kpi.residentsNew", { count: newResidents, value: signedNumber(newResidents) }) }
          : undefined,
      isLoading: isPending(studentsQ),
      isError: studentsQ.isError,
      onRetry: () => void studentsQ.refetch(),
      onPress: () => nav.toStudents({ status: "ACTIVE" }),
      hint: t("adminDashboard.kpi.residentsHint"),
    },
    {
      key: "collections",
      icon: IndianRupee,
      tone: "success",
      label: t("adminDashboard.kpi.collections"),
      value: mtd ? formatInrCompact(mtd.totalPaise) : null,
      caption: !mtd
        ? ""
        : mtd.deltaPct === null
          ? t(mtd.totalPaise === 0 ? "adminDashboard.kpi.collectionsNone" : "adminDashboard.kpi.collectionsNoCompare")
          : mtd.deltaPct === 0
            ? t("adminDashboard.kpi.collectionsFlat")
            : "",
      trend:
        mtd && mtd.deltaPct !== null && mtd.deltaPct !== 0
          ? {
              direction: mtd.deltaPct > 0 ? "up" : "down",
              label: t("adminDashboard.kpi.collectionsTrend", { value: `${signedNumber(mtd.deltaPct)}%` }),
            }
          : undefined,
      isLoading: isPending(mtdQ) || dayPending,
      isError: mtdQ.isError,
      onRetry: () => void mtdQ.refetch(),
      // Revenue & Collections lives in Finance (web /admin/finance/pnl).
      onPress: () => shellNavigate(adminTab.finance),
      hint: mtd ? `${fmt.money(mtd.totalPaise)}. ${t("adminDashboard.kpi.collectionsHint")}` : t("adminDashboard.kpi.collectionsHint"),
    },
    {
      key: "attendance",
      icon: CalendarCheck,
      tone: "success",
      label: t("adminDashboard.kpi.attendance"),
      value: att?.pct === null || att?.pct === undefined ? null : `${att.pct}%`,
      caption: att?.pct === null || att?.pct === undefined
        ? t("adminDashboard.kpi.attendanceNotMarked")
        : att.deltaPp === 0
          ? t("adminDashboard.kpi.attendanceFlat")
          : t("adminDashboard.kpi.attendanceCaption"),
      trend:
        att && att.deltaPp !== null && att.deltaPp !== 0
          ? {
              direction: att.deltaPp > 0 ? "up" : "down",
              label: t("adminDashboard.kpi.attendanceTrend", { value: signedNumber(att.deltaPp) }),
            }
          : undefined,
      isLoading: isPending(attendanceQ) || dayPending,
      isError: attendanceQ.isError,
      onRetry: () => void attendanceQ.refetch(),
      onPress: () => nav.toAttendance(),
      hint: t("adminDashboard.kpi.attendanceHint"),
    },
    {
      key: "dues",
      icon: ReceiptIndianRupee,
      tone: dues && dues.overduePaise > 0 ? "danger" : "neutral",
      label: t("adminDashboard.kpi.dues"),
      value: dues ? formatInrCompact(dues.overduePaise) : null,
      caption: !dues
        ? ""
        : dues.overdueCount > 0
          ? t("adminDashboard.kpi.duesCaption", { count: dues.overdueCount, value: fmt.count(dues.overdueCount), outstanding: formatInrCompact(dues.outstandingPaise) })
          : t("adminDashboard.kpi.duesNone"),
      isLoading: isPending(agingQ),
      isError: agingQ.isError,
      onRetry: () => void agingQ.refetch(),
      onPress: () => nav.toReports("collections"),
      hint: dues ? `${fmt.money(dues.overduePaise)}. ${t("adminDashboard.kpi.duesHint")}` : t("adminDashboard.kpi.duesHint"),
    },
    {
      key: "approvals",
      icon: ClipboardCheck,
      tone: approvalsTotal > 0 ? "warning" : "success",
      label: t("adminDashboard.kpi.approvals"),
      value: approvalsTotal,
      caption: t("adminDashboard.kpi.approvalsCaption"),
      isLoading: isPending(kycQ) || isPending(refundsQ) || isPending(leaveQ),
      isError: kycQ.isError || refundsQ.isError || leaveQ.isError,
      onRetry: () => {
        if (kycQ.isError) void kycQ.refetch();
        if (refundsQ.isError) void refundsQ.refetch();
        if (leaveQ.isError) void leaveQ.refetch();
      },
      onPress: () => shellNavigate(adminTab.approvals),
      hint: t("adminDashboard.kpi.approvalsHint"),
    },
  ];

  // ─── Attention ───────────────────────────────────────────────────────────
  const attention: AttentionItem[] = [
    {
      key: "complaints",
      icon: CircleAlert,
      tone: "danger",
      label: t("adminDashboard.attention.complaints"),
      description: t("adminDashboard.attention.complaintsSub"),
      count: complaintsQ.data?.total,
      isLoading: isPending(complaintsQ),
      isError: complaintsQ.isError,
      onRetry: () => void complaintsQ.refetch(),
      onPress: () => nav.toComplaints({ status: "PENDING" }),
      hint: t("adminDashboard.attention.complaintsHint"),
    },
    {
      key: "kyc",
      icon: IdCard,
      tone: "warning",
      label: t("adminDashboard.attention.kyc"),
      description: t("adminDashboard.attention.kycSub"),
      count: kycQ.data,
      isLoading: isPending(kycQ),
      isError: kycQ.isError,
      onRetry: () => void kycQ.refetch(),
      onPress: () => nav.toKycQueue(),
      hint: t("adminDashboard.attention.kycHint"),
    },
    {
      key: "refunds",
      icon: IndianRupee,
      tone: "warning",
      label: t("adminDashboard.attention.refunds"),
      description: t("adminDashboard.attention.refundsSub"),
      count: refundsQ.data,
      isLoading: isPending(refundsQ),
      isError: refundsQ.isError,
      onRetry: () => void refundsQ.refetch(),
      onPress: () => shellNavigate({ pathname: adminTab.approvals, params: { segment: "refunds" } }),
      hint: t("adminDashboard.attention.refundsHint"),
    },
    {
      key: "leave",
      icon: CalendarCheck,
      tone: "info",
      label: t("adminDashboard.attention.leave"),
      description: t("adminDashboard.attention.leaveSub"),
      count: leaveQ.data,
      isLoading: isPending(leaveQ),
      isError: leaveQ.isError,
      onRetry: () => void leaveQ.refetch(),
      onPress: () => nav.toLeaveReview(),
      hint: t("adminDashboard.attention.leaveHint"),
    },
    {
      key: "moveOuts",
      icon: Bell,
      tone: "info",
      label: t("adminDashboard.attention.moveOuts"),
      description: t("adminDashboard.attention.moveOutsSub"),
      count: moveOutQ.data,
      isLoading: isPending(moveOutQ),
      isError: moveOutQ.isError,
      onRetry: () => void moveOutQ.refetch(),
      onPress: () => nav.toStudentsView("moveouts"),
      hint: t("adminDashboard.attention.moveOutsHint"),
    },
  ];

  // ─── Today's operations (the Brief's reads) ─────────────────────────────
  const overdue = outQ.data?.overdueTotal ?? 0;
  const late = lateQ.data?.total ?? 0;
  const today: BriefKpi[] = [
    {
      key: "passes",
      icon: DoorOpen,
      tone: (passesQ.data?.waiting ?? 0) > 0 ? "warning" : "neutral",
      label: t("adminDashboard.today.passes"),
      value: passesQ.data?.waiting ?? 0,
      caption: t("adminDashboard.today.passesCaption"),
      isLoading: isPending(passesQ),
      isError: passesQ.isError,
      onRetry: () => void passesQ.refetch(),
      onPress: () => nav.toGate("approvals"),
      hint: t("adminDashboard.today.passesHint"),
    },
    {
      key: "out",
      icon: overdue > 0 ? TriangleAlert : DoorOpen,
      tone: overdue > 0 ? "danger" : "info",
      label: t("adminDashboard.today.out"),
      value: outQ.data?.outTotal ?? 0,
      caption: overdue > 0 ? t("adminDashboard.today.outOverdue", { count: overdue, value: fmt.count(overdue) }) : t("adminDashboard.today.outNone"),
      isLoading: isPending(outQ),
      isError: outQ.isError,
      onRetry: () => void outQ.refetch(),
      onPress: () => nav.toGate("scan"),
      hint: t("adminDashboard.today.outHint"),
    },
    {
      key: "visitors",
      icon: UserPlus,
      tone: "info",
      label: t("adminDashboard.today.visitors"),
      value: visitorsQ.data?.total ?? 0,
      caption: t("adminDashboard.today.visitorsCaption"),
      isLoading: isPending(visitorsQ) || dayPending,
      isError: visitorsQ.isError,
      onRetry: () => void visitorsQ.refetch(),
      onPress: () => nav.toGate("visitors"),
      hint: t("adminDashboard.today.visitorsHint"),
    },
    {
      key: "late",
      icon: AlarmClock,
      tone: late > 0 ? "warning" : "neutral",
      label: t("adminDashboard.today.late"),
      value: late,
      caption: t("adminDashboard.today.lateCaption"),
      isLoading: isPending(lateQ) || dayPending,
      isError: lateQ.isError,
      onRetry: () => void lateQ.refetch(),
      onPress: () => nav.toGate("feed", "late-today"),
      hint: t("adminDashboard.today.lateHint"),
    },
  ];

  // ─── Header ──────────────────────────────────────────────────────────────
  const gKey = greetingKey(Math.floor(minutesNowInTimezone(day.tz, new Date(now)) / 60));
  const GreetingIcon = GREETING_ICON[gKey] ?? Sun;
  const place = active ? placeOf(active.city, active.state) : "";
  const canSwitch = properties.length > 1;
  const dateLine = t("adminDashboard.header.dateTime", {
    date: fmt.weekdayDayMonth(new Date(now)),
    time: fmt.time(new Date(now)),
  });

  const openActivity = (item: AdminActivityItem): (() => void) | undefined => {
    const id = item.targetId;
    if (!id) return undefined;
    switch (item.kind) {
      case "student":
        return () => nav.toStudentDetail({ id, name: item.primary ?? "" });
      case "complaintCreated":
      case "complaintResolved":
        return () => nav.toComplaintDetail(id);
      case "notice":
        return () => nav.toNoticeDetail(id);
      default:
        return undefined;
    }
  };

  return (
    <Screen refreshing={isPullRefreshing} onRefresh={onRefresh}>
      {planQ.data ? (
        <Reveal index={0}>
          <PlanExpiryBanner expiry={planQ.data} />
        </Reveal>
      ) : null}

      <Reveal index={0}>
        <Pressable
          onPress={canSwitch ? () => router.push(adminStack.switchProperty) : undefined}
          disabled={!canSwitch}
          accessibilityRole={canSwitch ? "button" : "header"}
          accessibilityLabel={[t(gKey), active?.name, place, dateLine].filter(Boolean).join(". ")}
          accessibilityHint={canSwitch ? t("shell.property.pillHint") : undefined}
          className="flex-row items-center gap-3 px-1 active:opacity-70"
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
            <Text variant="subhead" color="muted" numberOfLines={1}>
              {[active?.name, place].filter(Boolean).join(" · ")}
            </Text>
          </View>
          {canSwitch ? <ChevronRight size={18} color={primary} strokeWidth={2.4} /> : null}
        </Pressable>
      </Reveal>

      <Reveal index={1}>
        <View className="gap-2">
          <SectionHeader title={t("adminDashboard.kpi.title")} />
          <BriefKpiGrid kpis={kpis} />
        </View>
      </Reveal>

      <Reveal index={2}>
        <AttentionCard items={attention} fmt={fmt} />
      </Reveal>

      <Reveal index={3}>
        <View className="gap-2">
          <SectionHeader
            title={t("adminDashboard.today.title")}
            subtitle={t("adminDashboard.today.subtitle")}
            actionLabel={t("adminDashboard.today.openBrief")}
            onAction={() => shellNavigate({ pathname: adminTab.operations, params: { segment: "brief" } })}
            actionAccessibilityLabel={t("adminDashboard.today.openBriefA11y")}
          />
          <BriefKpiGrid kpis={today} />
        </View>
      </Reveal>

      <Reveal index={4}>
        <OccupancyTowerCard
          total={occTotal}
          blocks={occupancyQ.data ?? []}
          isLoading={isPending(occupancyQ)}
          isError={occupancyQ.isError}
          onRetry={() => void occupancyQ.refetch()}
          onOpen={() => nav.toVacancy()}
          onSetUpOnWeb={() => openWeb("/admin/properties")}
          fmt={fmt}
        />
      </Reveal>

      <Reveal index={5}>
        <CollectionsTrendCard
          range={range}
          onRangeChange={setRange}
          data={chartQ.data}
          isLoading={isPending(chartQ) || dayPending}
          error={chartQ.error}
          onRetry={() => void chartQ.refetch()}
          onOpenWeb={() => openWeb("/admin/finance/pnl")}
          fmt={fmt}
        />
      </Reveal>

      <Reveal index={6}>
        <View className="gap-3">
          <SectionHeader title={t("adminDashboard.kyc.title")} subtitle={t("adminDashboard.kyc.subtitle")} />
          <KycQueueList
            tenantId={tenantId}
            propertyId={propertyId}
            canReview
            layout="embedded"
            maxRows={3}
            onSeeAll={() => nav.toKycQueue()}
          />
        </View>
      </Reveal>

      <Reveal index={7}>
        <RecentActivityCard
          items={activityQ.data ?? []}
          isLoading={isPending(activityQ)}
          isError={activityQ.isError}
          onRetry={() => void activityQ.refetch()}
          onOpen={openActivity}
          fmt={fmt}
          relative={(iso) => relativeTime(iso, now)}
        />
      </Reveal>
    </Screen>
  );
}
