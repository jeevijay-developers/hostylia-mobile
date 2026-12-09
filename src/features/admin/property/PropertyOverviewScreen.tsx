/**
 * Property overview (`/admin/operations/property`; web
 * /admin/properties/{slug} Overview tab, phone layout).
 *
 * 1. Hero: name, status (colour + icon, web labels), place, blocks · beds ·
 *    residents, "Manage on web" (structure, settings and the other tabs).
 * 2. KPIs (web OverviewKpis): Residents (net this month) · Allotted beds ·
 *    Vacant beds · New this month · Leaving this month · On duty today; each
 *    opens the screen that explains it.
 * 3. Occupancy tower + per-block columns (the one brand-gradient visual,
 *    shared with the Dashboard) → Rooms & beds (blocks, floors, rooms, beds
 *    with status in the Vacancy module).
 * 4. Students trend (30 d / 90 d / 12 m), students per block, gender split.
 * 5. Staff on duty today (property_staff + today's property_staff_attendance
 *    under RLS; the roster's cache entry) → Staff roster.
 * 6. Quick links: Rooms & beds, Staff, Reports, Students, All properties, web.
 *
 * Every read runs with the admin's own session (RLS), as web's server
 * functions run with the admin's JWT. The body is keyed by the active
 * property, so a switch re-keys every read and resets the trend range.
 * Live: focus refetch of stale reads + pull to refresh.
 */
import { useFocusEffect } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  BedDouble,
  BedSingle,
  Building2,
  CalendarCheck,
  ChartColumn,
  DoorOpen,
  ExternalLink,
  MapPin,
  UserCog,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react-native";
import { Fragment, useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, IconWell, ListRow, ListSeparator, Reveal, Screen, SectionHeader, Skeleton, Text, TonePill, useNotify } from "@/design";
import { useFormatters } from "@/lib/format";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { useCSSColor } from "@/theme/use-theme-colors";

import { OccupancyTowerCard } from "@/features/admin/dashboard/components/OccupancyTowerCard";
import { signedNumber } from "@/features/finance/money";
import { useAdminProperty } from "@/features/shell/admin-property";
import { BriefKpiGrid, type BriefKpi } from "@/features/staff/brief/components/BriefKpiGrid";
import { StaffNoProperty } from "@/features/staff/components/StaffModuleGuard";
import { propertyOccupancyTotal } from "@/features/staff/reports/model";
import { useOccupancyReport } from "@/features/staff/reports/queries";
import { staffKpis } from "@/features/staff/roster/model";
import { useStaffSummary } from "@/features/staff/roster/queries";
import { useStaffToday } from "@/features/staff/shared/today";
import { useStaffNavigator } from "@/features/staff/staff-navigator";
import type { StaffModuleProps } from "@/features/staff/staff-scope";

import { BlockwiseStudentsCard, StudentDistributionCard, StudentTrendCard } from "./components/PropertyCharts";
import { StaffOnDutyCard } from "./components/StaffOnDutyCard";
import { placeOf, type StudentTrendRange } from "./model";
import { propertyStatusKey, propertyStatusVisual } from "./status";
import { usePropertyMeta, usePropertyOverviewStats, usePropertyStudentTrend } from "./queries";

type Refetchable = { refetch: () => Promise<unknown>; isStale: boolean; isEnabled: boolean; isFetching: boolean };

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

export function PropertyOverviewScreen(props: StaffModuleProps) {
  if (!props.propertyId) return <StaffNoProperty />;
  // Keyed: a property switch starts a fresh body (queries re-key, trend range resets).
  return <PropertyOverviewBody key={props.propertyId} tenantId={props.tenantId} propertyId={props.propertyId} />;
}

function PropertyOverviewBody({ tenantId, propertyId }: { tenantId: string | null; propertyId: string }) {
  const { t } = useTranslation();
  const nav = useStaffNavigator();
  const openWeb = useOpenWeb();
  const { active } = useAdminProperty();
  const day = useStaffToday(propertyId);
  const fmt = useFormatters(day.tz);
  const scope = { tenantId, propertyId };
  const [range, setRange] = useState<StudentTrendRange>("30d");
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  const mutedColor = useCSSColor("mutedForeground");

  const metaQ = usePropertyMeta(scope);
  const statsQ = usePropertyOverviewStats(scope, day);
  const trendQ = usePropertyStudentTrend(scope, day, range);
  const occupancyQ = useOccupancyReport(scope);
  const staffQ = useStaffSummary(scope, day.today, day.isReady);

  const all: Refetchable[] = [metaQ, statsQ, trendQ, occupancyQ, staffQ];
  const allRef = useRef(all);
  allRef.current = all;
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

  const isPending = (q: { isPending: boolean; fetchStatus: string }) => q.isPending && q.fetchStatus !== "idle";
  const dayPending = !day.isReady;

  const meta = metaQ.data;
  const stats = statsQ.data;
  const staff = staffQ.data ? staffKpis(staffQ.data) : null;
  const occTotal = occupancyQ.data ? propertyOccupancyTotal(occupancyQ.data) : null;
  const webPropertyPath = meta ? `/admin/properties/${meta.slug}` : "/admin/properties";
  const name = meta?.name ?? active?.name ?? "";
  const place = placeOf(meta?.city ?? active?.city, meta?.state ?? active?.state);
  const statusVisual = meta ? propertyStatusVisual(meta.status) : null;
  const statusLabel = meta ? t(propertyStatusKey(meta.status)) : "";

  // ─── KPIs (web OverviewKpis) ─────────────────────────────────────────────
  const statsLoading = isPending(statsQ) || dayPending;
  const net = stats ? stats.newThisMonth - stats.movedOutThisMonth : 0;
  const statsKpi = {
    isLoading: statsLoading,
    isError: statsQ.isError,
    onRetry: () => void statsQ.refetch(),
  };
  const kpis: BriefKpi[] = [
    {
      key: "residents",
      icon: Users,
      tone: "info",
      label: t("propertyOverview.kpi.residents"),
      value: stats ? fmt.count(stats.residents) : null,
      caption: stats && net === 0 ? t("propertyOverview.kpi.residentsFlat") : t("propertyOverview.kpi.residentsCaption"),
      trend:
        stats && net !== 0
          ? { direction: net > 0 ? "up" : "down", label: t("propertyOverview.kpi.residentsNet", { value: signedNumber(net) }) }
          : undefined,
      ...statsKpi,
      onPress: () => nav.toStudents({ status: "ACTIVE" }),
      hint: t("propertyOverview.kpi.residentsHint"),
    },
    {
      key: "allotted",
      icon: BedDouble,
      tone: "brand",
      label: t("propertyOverview.kpi.allotted"),
      value: stats ? fmt.count(stats.beds.occupied) : null,
      caption: stats ? t("propertyOverview.kpi.allottedCaption", { pct: stats.beds.occupancyPct, total: fmt.count(stats.beds.total) }) : "",
      ...statsKpi,
      onPress: () => nav.toVacancy(),
      hint: t("propertyOverview.kpi.bedsHint"),
    },
    {
      key: "vacant",
      icon: BedSingle,
      tone: stats && stats.beds.vacant > 0 ? "success" : "neutral",
      label: t("propertyOverview.kpi.vacant"),
      value: stats ? fmt.count(stats.beds.vacant) : null,
      caption: stats ? t("propertyOverview.kpi.vacantCaption", { pct: stats.beds.vacantPct }) : "",
      ...statsKpi,
      onPress: () => nav.toVacancy(),
      hint: t("propertyOverview.kpi.bedsHint"),
    },
    {
      key: "new",
      icon: UserPlus,
      tone: "success",
      label: t("propertyOverview.kpi.newThisMonth"),
      value: stats ? fmt.count(stats.newThisMonth) : null,
      caption: t("propertyOverview.kpi.newCaption"),
      ...statsKpi,
      onPress: () => nav.toStudents({ status: "ACTIVE" }),
      hint: t("propertyOverview.kpi.residentsHint"),
    },
    {
      key: "leaving",
      icon: DoorOpen,
      tone: stats && stats.leavingThisMonth > 0 ? "warning" : "neutral",
      label: t("propertyOverview.kpi.leaving"),
      value: stats ? fmt.count(stats.leavingThisMonth) : null,
      caption: stats
        ? t("propertyOverview.kpi.leavingCaption", { count: stats.movedOutThisMonth, value: fmt.count(stats.movedOutThisMonth) })
        : "",
      ...statsKpi,
      onPress: () => nav.toStudentsView("moveouts"),
      hint: t("propertyOverview.kpi.leavingHint"),
    },
    {
      key: "duty",
      icon: CalendarCheck,
      tone: "info",
      label: t("propertyOverview.kpi.onDuty"),
      value: staff ? fmt.count(staff.onDutyToday) : null,
      caption: staff ? t("propertyOverview.kpi.onDutyCaption", { count: staff.total, value: fmt.count(staff.total) }) : "",
      isLoading: isPending(staffQ) || dayPending,
      isError: staffQ.isError,
      onRetry: () => void staffQ.refetch(),
      onPress: () => nav.toStaffRoster(),
      hint: t("propertyOverview.kpi.onDutyHint"),
    },
  ];

  const links: Array<{ key: string; icon: LucideIcon; title: string; subtitle: string; onPress: () => void; isWeb?: boolean }> = [
    { key: "vacancy", icon: BedDouble, title: t("staff.modules.vacancy"), subtitle: t("propertyOverview.links.vacancySub"), onPress: () => nav.toVacancy() },
    { key: "staff", icon: UserCog, title: t("staff.modules.staff"), subtitle: t("staff.modules.staffSub"), onPress: () => nav.toStaffRoster() },
    { key: "reports", icon: ChartColumn, title: t("staff.modules.reports"), subtitle: t("staff.modules.reportsSub"), onPress: () => nav.toReports("occupancy") },
    { key: "students", icon: Users, title: t("propertyOverview.links.students"), subtitle: t("propertyOverview.links.studentsSub"), onPress: () => nav.toStudents() },
    { key: "properties", icon: Building2, title: t("adminProperties.module"), subtitle: t("adminProperties.moduleSub"), onPress: () => nav.toProperties() },
    {
      key: "web",
      icon: ExternalLink,
      title: t("propertyOverview.links.web"),
      subtitle: t("propertyOverview.links.webSub"),
      onPress: () => openWeb(webPropertyPath),
      isWeb: true,
    },
  ];

  return (
    <Screen refreshing={isPullRefreshing} onRefresh={onRefresh} bottomInset="safe" contentClassName="gap-5 pt-3">
      <Reveal index={0}>
        <Card className="gap-3">
          <View className="flex-row items-start gap-3">
            <IconWell icon={Building2} tone="brand" size={44} />
            <View className="min-w-0 flex-1 gap-1">
              {name ? (
                <Text variant="title3" accessibilityRole="header" numberOfLines={2}>
                  {name}
                </Text>
              ) : (
                <Skeleton className="h-6 w-40 rounded-md" />
              )}
              {place ? (
                <View className="flex-row items-center gap-1">
                  <MapPin size={14} strokeWidth={2} color={mutedColor} />
                  <Text variant="footnote" color="muted" numberOfLines={1}>
                    {place}
                  </Text>
                </View>
              ) : null}
            </View>
            {statusVisual ? <TonePill tone={statusVisual.tone} icon={statusVisual.icon} label={statusLabel} size="sm" /> : null}
          </View>
          {stats ? (
            <Text variant="callout" color="muted">
              {t("propertyOverview.hero.facts", {
                blocks: t("propertyOverview.hero.blocks", { count: stats.blocksCount, value: fmt.count(stats.blocksCount) }),
                beds: t("propertyOverview.hero.beds", { count: stats.beds.total, value: fmt.count(stats.beds.total) }),
                students: t("propertyOverview.hero.residents", { count: stats.residents, value: fmt.count(stats.residents) }),
              })}
            </Text>
          ) : statsLoading ? (
            <Skeleton className="h-4 w-56 rounded-md" />
          ) : null}
          <Button
            label={t("propertyOverview.hero.manageOnWeb")}
            variant="tertiary"
            size="sm"
            icon={ExternalLink}
            accessibilityHint={t("propertyOverview.hero.manageOnWebHint")}
            onPress={() => openWeb(webPropertyPath)}
          />
        </Card>
      </Reveal>

      <Reveal index={1}>
        <View className="gap-3">
          <SectionHeader title={t("propertyOverview.kpi.title")} subtitle={t("propertyOverview.kpi.subtitle")} />
          <BriefKpiGrid kpis={kpis} />
        </View>
      </Reveal>

      <Reveal index={2}>
        <OccupancyTowerCard
          total={occTotal}
          blocks={occupancyQ.data ?? []}
          isLoading={isPending(occupancyQ)}
          isError={occupancyQ.isError}
          onRetry={() => void occupancyQ.refetch()}
          onOpen={() => nav.toVacancy()}
          onSetUpOnWeb={() => openWeb(webPropertyPath)}
          fmt={fmt}
        />
      </Reveal>

      <Reveal index={3}>
        <StudentTrendCard
          range={range}
          onRangeChange={setRange}
          points={trendQ.data}
          isLoading={isPending(trendQ) || dayPending}
          error={trendQ.error}
          onRetry={() => void trendQ.refetch()}
          onOpenWeb={() => openWeb(webPropertyPath)}
          fmt={fmt}
        />
      </Reveal>

      <Reveal index={4}>
        <BlockwiseStudentsCard
          rows={stats?.blockwise}
          isLoading={statsLoading}
          error={statsQ.error}
          onRetry={() => void statsQ.refetch()}
          onOpenWeb={() => openWeb(webPropertyPath)}
          fmt={fmt}
        />
      </Reveal>

      <Reveal index={5}>
        <StudentDistributionCard
          gender={stats?.gender}
          isLoading={statsLoading}
          error={statsQ.error}
          onRetry={() => void statsQ.refetch()}
          onOpenWeb={() => openWeb(webPropertyPath)}
          fmt={fmt}
        />
      </Reveal>

      <Reveal index={6}>
        <StaffOnDutyCard
          summary={staffQ.data}
          isLoading={isPending(staffQ) || dayPending}
          error={staffQ.error}
          onRetry={() => void staffQ.refetch()}
          onOpenWeb={() => openWeb(`${webPropertyPath}?tab=staff`)}
          onOpenRoster={() => nav.toStaffRoster()}
          fmt={fmt}
        />
      </Reveal>

      <Reveal index={7}>
        <View className="gap-2">
          <SectionHeader title={t("propertyOverview.links.title")} />
          <Card padded={false}>
            {links.map((l, i) => (
              <Fragment key={l.key}>
                {i > 0 ? <ListSeparator isInset /> : null}
                <ListRow
                  title={l.title}
                  subtitle={l.subtitle}
                  leading={<IconWell icon={l.icon} tone={l.isWeb ? "neutral" : "brand"} />}
                  hasChevron
                  onPress={l.onPress}
                  accessibilityHint={l.isWeb ? t("propertyOverview.links.webHint") : undefined}
                />
              </Fragment>
            ))}
          </Card>
        </View>
      </Reveal>
    </Screen>
  );
}
