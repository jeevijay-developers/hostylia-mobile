/**
 * Staff roster (web /warden/staff `WardenStaffPage`; the admin's "staff on
 * duty", V3 tier B): a read-only view of the property's staff.
 *
 * - "View only" note: adding, editing and removing staff, shifts, staff
 *   attendance and staff leave stay with the Hostel Admin on web. V2-PLAN V3
 *   gives the phone only "staff on duty" (tier B, read-only); staff
 *   management is tier C, and staff invites / the permission matrix are §9.
 *   The admin's banner hands off to the property's Staff tab on web.
 * - KPI tiles: Total staff, Active, On duty today (marked present), On leave
 *   (web staffKpis). Active / On leave filter the list on tap.
 * - Role chips with counts (web "Staff by role") filter by designation;
 *   status chips All / Active / On leave / Inactive; search by name, email or
 *   phone digits — all in the database, paged (FlashList).
 * - Each row: initials, name, designation · shift, status pill (colour +
 *   icon); swipe right to call. Tap opens the person (StaffMemberSheet).
 * - Skeleton / empty / error states, pull to refresh, refresh on focus.
 */
import { FlashList } from "@shopify/flash-list";
import * as WebBrowser from "expo-web-browser";
import { useFocusEffect } from "expo-router";
import { CalendarCheck, CalendarClock, CircleAlert, Eye, Phone, SearchX, UserCog, UserRoundCheck, Users } from "lucide-react-native";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Linking, ScrollView, View } from "react-native";

import { usePropertyMeta } from "@/features/admin/property/queries";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import {
  Avatar,
  Banner,
  Card,
  ChoiceChip,
  EmptyState,
  ListRow,
  ScreenRefreshControl,
  ScreenView,
  StatTile,
  Text,
  TonePill,
  useNotify,
  useScreenListProps,
  type SwipeAction,
} from "@/design";
import { telHref } from "@/features/profile/model";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useFormatters } from "@/lib/format";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import { GroupedCell, SkeletonRows } from "../shared/GroupedCell";
import { useStaffToday } from "../shared/today";
import type { StaffModuleProps } from "../staff-scope";
import { StudentSearchField } from "../students/components/StudentSearchField";
import { StaffMemberSheet } from "./components/StaffMemberSheet";
import {
  designationCounts,
  effectiveStaffStatus,
  shiftLabel,
  STAFF_DESIGNATIONS,
  STAFF_STATUS_VISUAL,
  STAFF_STATUSES,
  staffKpis,
  staffOnLeaveToday,
  type RosterStaff,
  type StaffDesignationFilter,
  type StaffStatusFilter,
} from "./model";
import { rosterErrorKey, useStaffBlocks, useStaffDirectory, useStaffSummary, type RosterFilters } from "./queries";

const DEFAULT_FILTERS: RosterFilters = { designation: "ALL", status: "ALL" };

export function StaffRosterScreen({ role, tenantId, propertyId }: StaffModuleProps) {
  const { t } = useTranslation();
  const notify = useNotify();
  const listProps = useScreenListProps();
  const day = useStaffToday(propertyId);
  const fmt = useFormatters(day.tz);
  const scope = { tenantId, propertyId };
  // Slug for the admin's "Manage staff on web" (the property's Staff tab).
  const propertyMetaQ = usePropertyMeta({ tenantId, propertyId: role === "HOSTEL_ADMIN" ? propertyId : null });

  const [filters, setFilters] = useState<RosterFilters>(DEFAULT_FILTERS);
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 300);
  const [viewing, setViewing] = useState<RosterStaff | null>(null);
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  const summaryQ = useStaffSummary(scope, day.today, day.isReady);
  const blocksQ = useStaffBlocks(scope);
  const summary = summaryQ.data ?? null;
  const leaveToday = useMemo(
    () => (summary ? staffOnLeaveToday(summary) : summaryQ.isError ? [] : null),
    [summary, summaryQ.isError],
  );
  const list = useStaffDirectory(scope, filters, q, leaveToday);
  const kpis = summary ? staffKpis(summary) : null;
  const roleCounts = useMemo(() => designationCounts(summary?.staff ?? []), [summary]);

  const listRef = useRef(list);
  listRef.current = list;
  const summaryRef = useRef(summaryQ);
  summaryRef.current = summaryQ;
  useFocusEffect(
    useCallback(() => {
      if (listRef.current.isStale) void listRef.current.refetch();
      if (summaryRef.current.isStale) void summaryRef.current.refetch();
    }, []),
  );

  if (!propertyId) return <StaffNoProperty />;

  const rows = list.data?.pages.flatMap((p) => p.rows) ?? [];
  const total = list.data?.pages[0]?.total ?? 0;
  const timeFormat = (d: Date) => new Intl.DateTimeFormat(fmt.locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(d);
  const isFiltered = q.length > 0 || filters.designation !== "ALL" || filters.status !== "ALL";

  const kpiValue = (n: number | undefined) => (summaryQ.isError ? "—" : n === undefined ? null : fmt.count(n));
  const kpiTile = (opts: {
    key: string;
    icon: typeof Users;
    tone: "brand" | "success" | "info" | "warning";
    label: string;
    caption: string;
    value: number | undefined;
    status?: StaffStatusFilter;
  }) => (
    <StatTile
      key={opts.key}
      className="flex-1"
      icon={opts.icon}
      tone={opts.tone}
      label={opts.label}
      value={kpiValue(opts.value)}
      isLoading={summaryQ.isLoading}
      caption={summaryQ.isError ? t("staffRoster.kpi.retry") : opts.caption}
      onPress={
        summaryQ.isError
          ? () => void summaryQ.refetch()
          : opts.status
            ? () => setFilters((f) => ({ ...f, status: opts.status ?? "ALL" }))
            : undefined
      }
      accessibilityHint={summaryQ.isError ? t("staffRoster.kpi.retryHint") : opts.status ? t("staffRoster.kpi.filterHint") : undefined}
    />
  );

  const renderRow = (s: RosterStaff) => {
    const status = effectiveStaffStatus(s, summary?.today.get(s.id));
    const visual = STAFF_STATUS_VISUAL[status];
    const statusLabel = t(`staffRoster.status.${status}`);
    const shift = shiftLabel(s, timeFormat);
    const call = s.phone ? telHref(s.phone) : null;
    const actions: SwipeAction[] = call
      ? [
          {
            key: "call",
            label: t("staffRoster.detail.call"),
            icon: Phone,
            tone: "success",
            onPress: (close) => {
              close();
              void Linking.openURL(call).catch(() => notify.error(t("staffRoster.errors.callFailed")));
            },
          },
        ]
      : [];
    return (
      <ListRow
        title={s.full_name}
        subtitle={[t(`staffRoster.designations.${s.designation}`), shift].filter(Boolean).join(" · ")}
        leading={<Avatar name={s.full_name} size="md" isDecorative />}
        trailing={<TonePill tone={visual.tone} icon={visual.icon} label={statusLabel} size="sm" />}
        trailingAccessibilityLabel={statusLabel}
        leadingActions={actions}
        accessibilityHint={t("staffRoster.list.openHint")}
        onPress={() => setViewing(s)}
      />
    );
  };

  const header = (
    <View className="gap-3 px-4 pb-3">
      <Banner
        tone="info"
        icon={Eye}
        title={t("staffRoster.viewOnly")}
        description={role === "HOSTEL_ADMIN" ? t("staffRoster.viewOnlyAdmin") : t("staffRoster.viewOnlyWarden")}
        action={
          role === "HOSTEL_ADMIN"
            ? {
                label: t("staffRoster.manageOnWeb"),
                accessibilityHint: t("staff.webModules.hint"),
                onPress: () => {
                  const path = propertyMetaQ.data ? `/admin/properties/${propertyMetaQ.data.slug}/staff` : "/admin/staff";
                  void WebBrowser.openBrowserAsync(`${WEB_APP_ORIGIN}${path}`).catch(() => notify.error(t("adminDashboard.webFailed")));
                },
              }
            : undefined
        }
      />
      <View className="flex-row gap-3">
        {kpiTile({ key: "total", icon: Users, tone: "brand", label: t("staffRoster.kpi.total"), caption: t("staffRoster.kpi.totalSub"), value: kpis?.total, status: "ALL" })}
        {kpiTile({ key: "active", icon: UserRoundCheck, tone: "success", label: t("staffRoster.kpi.active"), caption: t("staffRoster.kpi.activeSub"), value: kpis?.active, status: "ACTIVE" })}
      </View>
      <View className="flex-row gap-3">
        {kpiTile({ key: "duty", icon: CalendarCheck, tone: "info", label: t("staffRoster.kpi.onDuty"), caption: t("staffRoster.kpi.onDutySub"), value: kpis?.onDutyToday })}
        {kpiTile({ key: "leave", icon: CalendarClock, tone: "warning", label: t("staffRoster.kpi.onLeave"), caption: t("staffRoster.kpi.onLeaveSub"), value: kpis?.onLeave, status: "ON_LEAVE" })}
      </View>
      {!list.isLoading && rows.length > 0 ? (
        <Text variant="footnote" color="muted" className="px-1" accessibilityLiveRegion="polite">
          {t("staffRoster.list.count", { count: total })}
        </Text>
      ) : null}
    </View>
  );

  const toolbar = (
    <View className="gap-3 px-4 pb-2 pt-3">
      <StudentSearchField
        value={search}
        onChangeText={setSearch}
        placeholder={t("staffRoster.list.searchPlaceholder")}
        accessibilityLabel={t("staffRoster.list.searchLabel")}
        clearLabel={t("common.clear")}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2"
        accessibilityRole="radiogroup"
        accessibilityLabel={t("staffRoster.list.statusLabel")}
      >
        {(["ALL", ...STAFF_STATUSES] as const).map((s) => (
          <ChoiceChip
            key={s}
            label={s === "ALL" ? t("staffRoster.list.allStatuses") : t(`staffRoster.status.${s}`)}
            icon={s === "ALL" ? undefined : STAFF_STATUS_VISUAL[s].icon}
            isSelected={filters.status === s}
            onPress={() => setFilters((f) => ({ ...f, status: s }))}
          />
        ))}
      </ScrollView>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2"
        accessibilityRole="radiogroup"
        accessibilityLabel={t("staffRoster.list.roleLabel")}
      >
        {(["ALL", ...STAFF_DESIGNATIONS] as const)
          .filter((d) => d === "ALL" || (roleCounts[d] ?? 0) > 0 || filters.designation === d)
          .map((d: StaffDesignationFilter) => {
            const label = d === "ALL" ? t("staffRoster.list.allRoles") : t(`staffRoster.designations.${d}`);
            const n = d === "ALL" ? summary?.staff.length : roleCounts[d];
            return (
              <ChoiceChip
                key={d}
                label={n === undefined ? label : t("staffRoster.list.withCount", { label, count: n })}
                icon={d === "ALL" ? UserCog : undefined}
                isSelected={filters.designation === d}
                onPress={() => setFilters((f) => ({ ...f, designation: d }))}
              />
            );
          })}
      </ScrollView>
    </View>
  );

  const isEmptyish = list.isLoading || leaveToday === null || (list.isError && rows.length === 0);

  return (
    <ScreenView>
      {toolbar}
      <FlashList
        {...listProps}
        data={isEmptyish ? [] : rows}
        keyExtractor={(s) => s.id}
        keyboardDismissMode="on-drag"
        extraData={summary}
        renderItem={({ item, index }) => (
          <GroupedCell index={index} count={rows.length}>
            {renderRow(item)}
          </GroupedCell>
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <View className="px-4">
            <Card padded={false}>
              {list.isLoading || leaveToday === null ? (
                <SkeletonRows rows={6} label={t("common.loading")} />
              ) : list.isError ? (
                <EmptyState
                  icon={CircleAlert}
                  tone="danger"
                  title={t(rosterErrorKey(list.error, "staffRoster.errors.directory"))}
                  action={{ label: t("common.retry"), onPress: () => void list.refetch() }}
                  isCompact
                />
              ) : (
                <EmptyState
                  icon={isFiltered ? SearchX : Users}
                  title={isFiltered ? t("staffRoster.list.noMatches") : t("staffRoster.list.empty")}
                  description={isFiltered ? undefined : t("staffRoster.list.emptyBody")}
                  action={
                    isFiltered
                      ? {
                          label: t("staffRoster.list.clear"),
                          onPress: () => {
                            setFilters(DEFAULT_FILTERS);
                            setSearch("");
                          },
                        }
                      : undefined
                  }
                  isCompact
                />
              )}
            </Card>
          </View>
        }
        ListFooterComponent={
          list.isFetchingNextPage ? (
            <View className="py-4">
              <ActivityIndicator />
            </View>
          ) : null
        }
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        refreshControl={
          <ScreenRefreshControl
            refreshing={isPullRefreshing}
            onRefresh={() => {
              setPullRefreshing(true);
              void Promise.all([summaryQ.refetch(), list.refetch(), blocksQ.refetch()]).finally(() => setPullRefreshing(false));
            }}
          />
        }
      />
      <StaffMemberSheet
        staff={viewing}
        todayMark={viewing ? summary?.today.get(viewing.id) : undefined}
        blockName={viewing?.block_id ? (blocksQ.data?.get(viewing.block_id) ?? null) : null}
        scope={scope}
        today={day.today}
        fmt={fmt}
        onClose={() => setViewing(null)}
      />
    </ScreenView>
  );
}
