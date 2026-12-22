/**
 * Staff Gate (web /warden/gate WardenGatePage, and the admin Operations
 * Gate / Visitors segments), for the property in scope:
 *
 * - Tabs in web order, each behind its web permission (model.ts
 *   resolveGateAccess): Approvals · Scan · Visitors · Feed.
 * - KPI tiles (web gate KPIs): pending approvals, visitors today, visitors
 *   inside, entries today, exits today — each opens its tab and filter. A
 *   failed count shows "—" with retry, never a made-up 0.
 * - The overdue alert (web OverdueOutPassAlerts): students past their return
 *   time, opening the Scan tab's "currently out" list.
 * - `tabs` (admin Operations hub): the subset of tabs this mount shows. The
 *   hub's Gate segment shows Approvals · Scan · Feed and its Visitors segment
 *   only Visitors, so the two never duplicate each other; KPIs and the
 *   overdue alert follow the tabs shown. One tab = a fixed mount.
 * - Deep links (ignored when the hub mounts the module on a fixed tab):
 *   `?tab=` picks the tab, `?view=visitors-today` opens today's visitors,
 *   `?view=late-today` opens the feed on Late + Today (the Brief / dashboard
 *   "Late returns" KPI: student IN events flagged `is_late` on the property
 *   day), `?passId=` opens that pass once; each param is dropped after use.
 * - Filters (web WardenGatePage): picking a feed filter or a visitor view
 *   clears the "today only" scope a KPI / deep link set, so "All" is the
 *   complete list again; the Today chip turns it back on.
 * - Live: the shell's realtime channel (gate_passes, gate_events → passes,
 *   feed, visitors, out list). Pull to refresh on every list.
 *
 * Role-agnostic module: the route wrapper passes the StaffScope (warden
 * permission bag or admin all-true, plus the active property).
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { DoorOpen, Hourglass, LogIn, LogOut, ShieldCheck, TriangleAlert, Users } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import { Banner, EmptyState, ScreenView, SegmentedControl, StatTile, type SegmentOption } from "@/design";
import { useNow } from "@/hooks/use-now";
import { useFormatters } from "@/lib/format";
import type { StatusTone } from "@/theme/status";

import { useBriefPendingPasses } from "../brief/queries";
import { isUuid } from "../complaints/model";
import { StaffNoProperty } from "../components/StaffModuleGuard";
import { useStaffRealtime } from "../shared/live";
import { useStaffToday } from "../shared/today";
import { useStaffNavigator } from "../staff-navigator";
import type { StaffModuleProps } from "../staff-scope";
import { ApprovalsTab, FeedTab, ScanTab, VisitorsTab, type GateTabProps } from "./components/GateTabs";
import {
  overdueMinutes,
  parseGateTab,
  pickGateTab,
  resolveGateAccess,
  type ApprovalFilter,
  type FeedFilter,
  type GateTab,
  type VisitorView,
} from "./model";
import { useCurrentlyOut, useGateTodayCounts, useVisitorCounts } from "./queries";

type KpiQuery = { isLoading: boolean; isError: boolean; refetch: () => Promise<unknown> };

export function GateScreen({
  role,
  tenantId,
  propertyId,
  permissions,
  initialTab,
  tabs,
}: StaffModuleProps & { initialTab?: GateTab; tabs?: readonly GateTab[] }) {
  const { t } = useTranslation();
  const router = useRouter();
  const nav = useStaffNavigator();
  const params = useLocalSearchParams<{ tab?: string; view?: string; passId?: string }>();
  const tabsKey = tabs?.join(",") ?? "";
  const access = useMemo(() => {
    const full = resolveGateAccess(permissions.can);
    if (!tabsKey) return full;
    const allowed = tabsKey.split(",");
    return { ...full, tabs: full.tabs.filter((tab) => allowed.includes(tab)) };
  }, [permissions, tabsKey]);
  const shows = (tab: GateTab) => access.tabs.includes(tab);
  const scope = useMemo(() => ({ tenantId, propertyId }), [tenantId, propertyId]);
  const now = useNow(60_000);
  const day = useStaffToday(propertyId, now);
  const fmt = useFormatters(day.tz);
  useStaffRealtime(propertyId);

  const isFixed = initialTab !== undefined || access.tabs.length === 1;
  const [tab, setTab] = useState<GateTab | null>(() =>
    pickGateTab(access, initialTab ?? parseGateTab(params.tab) ?? (params.view === "visitors-today" ? "visitors" : null)),
  );
  const [approvalFilter, setApprovalFilter] = useState<ApprovalFilter>("PENDING");
  const [visitorView, setVisitorView] = useState<VisitorView>("all");
  const [visitorsTodayOnly, setVisitorsTodayOnly] = useState(params.view === "visitors-today");
  const [feedFilter, setFeedFilter] = useState<FeedFilter>("all");
  const [feedTodayOnly, setFeedTodayOnly] = useState(false);
  // Bumped by a deep link that sets the feed filters: remounts the Feed tab so
  // a search typed earlier cannot hide the records the link points at.
  const [feedResetKey, setFeedResetKey] = useState(0);

  // Web parity (WardenGatePage onFilterChange / onViewChange): a new filter or
  // view drops the today-only scope, so "All" never stays silently limited to today.
  const changeFeedFilter = (f: FeedFilter) => {
    setFeedFilter(f);
    setFeedTodayOnly(false);
  };
  const changeVisitorView = (v: VisitorView) => {
    setVisitorView(v);
    setVisitorsTodayOnly(false);
  };

  // Permissions can change under a mounted screen (warden grants refresh):
  // keep the tab valid.
  const activeTab = tab && access.tabs.includes(tab) ? tab : (access.tabs[0] ?? null);

  // `?tab=` / `?view=visitors-today` deep links: apply once, then drop the param.
  const tabParam = isFixed ? null : parseGateTab(params.tab);
  const viewParam = isFixed ? undefined : params.view;
  useEffect(() => {
    if (isFixed) return;
    if (viewParam === "visitors-today") {
      if (access.visitors) {
        setTab("visitors");
        setVisitorView("all");
        setVisitorsTodayOnly(true);
      }
      router.setParams({ view: undefined });
      return;
    }
    if (viewParam === "late-today") {
      if (access.feed && access.tabs.includes("feed")) {
        setTab("feed");
        setFeedFilter("alerts");
        setFeedTodayOnly(true);
        setFeedResetKey((k) => k + 1);
      }
      router.setParams({ view: undefined, tab: undefined });
      return;
    }
    if (tabParam) {
      const next = pickGateTab(access, tabParam);
      if (next) setTab(next);
      router.setParams({ tab: undefined });
    }
  }, [isFixed, tabParam, viewParam, access, router]);

  // `?passId=` (notification, Brief): open that pass once, then drop the param.
  const passParam = !isFixed && typeof params.passId === "string" ? params.passId : undefined;
  const openedParam = useRef<string | null>(null);
  useEffect(() => {
    if (!passParam) {
      openedParam.current = null;
      return;
    }
    if (openedParam.current === passParam) return;
    openedParam.current = passParam;
    router.setParams({ passId: undefined });
    if (isUuid(passParam) && access.passes) nav.toGatePassDetail(passParam);
  }, [passParam, access.passes, nav, router]);

  const pendingQ = useBriefPendingPasses({ tenantId, propertyId, enabled: access.passes && shows("approvals") });
  const visitorCountsQ = useVisitorCounts(scope, day, access.visitors);
  const todayCountsQ = useGateTodayCounts(scope, access, day);
  const outQ = useCurrentlyOut(scope, day, access.overdue && (shows("approvals") || shows("scan")));
  const overdueRows = (outQ.data ?? []).filter((r) => r.isOverdue || overdueMinutes(r.expectedInAt, now) > 0);

  if (!propertyId) return <StaffNoProperty />;
  if (!activeTab) {
    return (
      <ScreenView className="justify-center px-6">
        <EmptyState icon={DoorOpen} title={t("staffGate.noAccess")} />
      </ScreenView>
    );
  }

  const kpi = (opts: {
    key: string;
    icon: typeof DoorOpen;
    tone: StatusTone;
    label: string;
    value: number | undefined;
    query: KpiQuery;
    onPress: () => void;
  }) => (
    <StatTile
      key={opts.key}
      className="w-36"
      icon={opts.icon}
      tone={opts.tone}
      label={opts.label}
      value={opts.query.isError ? "—" : opts.value === undefined ? null : fmt.count(opts.value)}
      isLoading={opts.query.isLoading}
      caption={opts.query.isError ? t("staffGate.kpi.retry") : undefined}
      accessibilityHint={opts.query.isError ? t("staffGate.kpi.retryHint") : t("staffGate.kpi.hint")}
      onPress={() => {
        if (opts.query.isError) {
          void opts.query.refetch();
          return;
        }
        opts.onPress();
      }}
    />
  );

  const tiles: ReactNode[] = [];
  if (access.passes && access.tabs.includes("approvals")) {
    tiles.push(
      kpi({
        key: "pending",
        icon: Hourglass,
        tone: "warning",
        label: t("staffGate.kpi.pending"),
        value: pendingQ.data?.total,
        query: pendingQ,
        onPress: () => {
          setTab("approvals");
          setApprovalFilter("PENDING");
        },
      }),
    );
  }
  if (access.visitors && shows("visitors")) {
    tiles.push(
      kpi({
        key: "visitors-today",
        icon: Users,
        tone: "info",
        label: t("staffGate.kpi.visitorsToday"),
        value: visitorCountsQ.data?.today,
        query: visitorCountsQ,
        onPress: () => {
          setTab("visitors");
          setVisitorView("all");
          setVisitorsTodayOnly(true);
        },
      }),
      kpi({
        key: "inside",
        icon: ShieldCheck,
        tone: "success",
        label: t("staffGate.kpi.inside"),
        value: visitorCountsQ.data?.inside,
        query: visitorCountsQ,
        onPress: () => {
          setTab("visitors");
          setVisitorView("inside");
        },
      }),
    );
  }
  if (access.feed && shows("feed")) {
    tiles.push(
      kpi({
        key: "entries",
        icon: LogIn,
        tone: "success",
        label: t("staffGate.kpi.entries"),
        value: todayCountsQ.data?.entries,
        query: todayCountsQ,
        onPress: () => {
          setTab("feed");
          setFeedFilter("entry");
          setFeedTodayOnly(true);
        },
      }),
      kpi({
        key: "exits",
        icon: LogOut,
        tone: "info",
        label: t("staffGate.kpi.exits"),
        value: todayCountsQ.data?.exits,
        query: todayCountsQ,
        onPress: () => {
          setTab("feed");
          setFeedFilter("exit");
          setFeedTodayOnly(true);
        },
      }),
    );
  }

  const overdueCount = overdueRows.length;
  const header = (
    <>
      {tiles.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-3"
          className="-mx-4"
          contentContainerStyle={{ paddingHorizontal: 16 }}
        >
          {tiles}
        </ScrollView>
      ) : null}
      {access.overdue && (shows("approvals") || shows("scan")) && overdueCount > 0 && activeTab !== "scan" ? (
        <Banner
          tone="danger"
          icon={TriangleAlert}
          title={t("staffGate.overdue.title", { count: overdueCount })}
          description={t("staffGate.overdue.body")}
          action={access.scan ? { label: t("staffGate.overdue.action"), onPress: () => setTab("scan") } : undefined}
        />
      ) : null}
    </>
  );

  const tabOptions: SegmentOption<GateTab>[] = access.tabs.map((value) => ({ value, label: t(`staffGate.tabs.${value}`) }));
  const tabProps: GateTabProps = { scope, access, role, day, fmt, now, header };

  let body: ReactNode;
  switch (activeTab) {
    case "approvals":
      body = <ApprovalsTab {...tabProps} filter={approvalFilter} onFilterChange={setApprovalFilter} />;
      break;
    case "scan":
      body = <ScanTab {...tabProps} />;
      break;
    case "visitors":
      body = (
        <VisitorsTab
          {...tabProps}
          view={visitorView}
          todayOnly={visitorsTodayOnly}
          onViewChange={changeVisitorView}
          onTodayOnlyChange={setVisitorsTodayOnly}
        />
      );
      break;
    case "feed":
      body = (
        <FeedTab
          key={feedResetKey}
          {...tabProps}
          filter={feedFilter}
          todayOnly={feedTodayOnly}
          onFilterChange={changeFeedFilter}
          onTodayOnlyChange={setFeedTodayOnly}
        />
      );
      break;
  }

  return (
    <ScreenView>
      {tabOptions.length > 1 ? (
        <View className="px-4 pt-3">
          <SegmentedControl<GateTab>
            options={tabOptions}
            value={activeTab}
            onChange={setTab}
            accessibilityLabel={t("staffGate.tabs.label")}
          />
        </View>
      ) : null}
      <View className="flex-1">{body}</View>
    </ScreenView>
  );
}
