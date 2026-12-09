/**
 * Staff Notices (web /warden/notices, /admin/notices: the shared
 * NoticesWorkspace in its phone layout), for the property in scope:
 *
 * - KPI tiles: total, active, scheduled, archived (tap = that view). A failed
 *   count shows "—" with retry, never a made-up 0.
 * - Search (title, body), a Filter sheet (sort, category, audience) and the
 *   phase chips All / Active / Scheduled / Archived with their counts.
 * - The list, filtered / searched / sorted / paged in the database
 *   (FlashList, 20 a page): category icon, title, body preview, audience,
 *   when it went / goes out (property clock), phase + priority pills. Tap
 *   opens the notice (edit / archive / restore / delete live there).
 * - Create (can_manage_notices: Hostel Admin, or a property-wide warden with
 *   `notices`); a block-scoped warden reads but cannot send, and is told so.
 * - Live: the shell's realtime channel (notices) refreshes every read; pull
 *   to refresh; skeleton / empty / error states.
 */
import { FlashList } from "@shopify/flash-list";
import { useFocusEffect } from "expo-router";
import { Archive, CircleAlert, CircleCheck, Clock, Info, Megaphone, Plus, SearchX, SlidersHorizontal } from "lucide-react-native";
import { useCallback, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, ScrollView, View } from "react-native";

import {
  Banner,
  Button,
  Card,
  ChoiceChip,
  cx,
  EmptyState,
  ListSeparator,
  ScreenRefreshControl,
  ScreenView,
  SkeletonListRow,
  StatTile,
  Text,
  useScreenListProps,
} from "@/design";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useNow } from "@/hooks/use-now";
import { useFormatters } from "@/lib/format";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import { useStaffRealtime } from "../shared/live";
import { useStaffToday } from "../shared/today";
import { useStaffNavigator } from "../staff-navigator";
import type { StaffModuleProps } from "../staff-scope";
import { StudentSearchField } from "../students/components/StudentSearchField";
import { NoticeRowView } from "./components/NoticeBits";
import { NoticeFiltersSheet } from "./components/NoticeFiltersSheet";
import {
  activeNoticeFilterCount,
  DEFAULT_NOTICE_FILTERS,
  FILTER_ICON,
  filterCount,
  NOTICE_FILTERS,
  noticePhase,
  staffNoticesPermissions,
  type NoticeFilter,
  type NoticeListFilters,
} from "./model";
import { readErrorKey, useNoticeCounts, useStaffNoticesList } from "./queries";

function SkeletonRows({ rows }: { rows: number }) {
  const { t } = useTranslation();
  return (
    <View accessible accessibilityLabel={t("common.loading")}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i}>
          {i > 0 ? <ListSeparator isInset /> : null}
          <SkeletonListRow />
        </View>
      ))}
    </View>
  );
}

function GroupedCell({ index, count, children }: { index: number; count: number; children: ReactNode }) {
  return (
    <View
      className={cx(
        "mx-4 overflow-hidden bg-card",
        index === 0 && "rounded-t-2xl",
        index === count - 1 && "rounded-b-2xl",
      )}
    >
      {index > 0 ? <ListSeparator isInset /> : null}
      {children}
    </View>
  );
}

export function NoticesScreen({ role, tenantId, propertyId, blockId, permissions }: StaffModuleProps) {
  const { t } = useTranslation();
  const nav = useStaffNavigator();
  const listProps = useScreenListProps();
  const perms = useMemo(() => staffNoticesPermissions(role, permissions.can, blockId), [role, permissions, blockId]);
  const scope = { tenantId, propertyId };
  const day = useStaffToday(propertyId);
  const fmt = useFormatters(day.tz);
  const now = useNow(60_000);
  useStaffRealtime(propertyId);

  const [filters, setFilters] = useState<NoticeListFilters>(DEFAULT_NOTICE_FILTERS);
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 300);
  const [isFiltersOpen, setFiltersOpen] = useState(false);
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  const countsQ = useNoticeCounts(scope);
  const list = useStaffNoticesList(scope, filters, q);

  // Coming back from a notice (or the composer) shows the change without a pull.
  const listRef = useRef(list);
  listRef.current = list;
  const countsRef = useRef(countsQ);
  countsRef.current = countsQ;
  useFocusEffect(
    useCallback(() => {
      if (listRef.current.isStale) void listRef.current.refetch();
      if (countsRef.current.isStale) void countsRef.current.refetch();
    }, []),
  );

  if (!propertyId) return <StaffNoProperty />;

  const rows = list.data?.pages.flatMap((p) => p.rows) ?? [];
  const total = list.data?.pages[0]?.total ?? 0;
  const sheetFilterCount = activeNoticeFilterCount(filters);
  const isFiltered = q.length > 0 || sheetFilterCount > 0 || filters.filter !== "ALL";
  const counts = countsQ.data;

  const kpiTile = (opts: {
    key: NoticeFilter;
    icon: typeof Megaphone;
    tone: "brand" | "success" | "info" | "neutral";
    label: string;
    value: number | undefined;
  }) => (
    <StatTile
      key={opts.key}
      className="flex-1"
      icon={opts.icon}
      tone={opts.tone}
      label={opts.label}
      value={countsQ.isError ? "—" : opts.value === undefined ? null : fmt.count(opts.value)}
      isLoading={countsQ.isLoading}
      caption={countsQ.isError ? t("staffNotices.kpi.retry") : undefined}
      onPress={() => {
        if (countsQ.isError) {
          void countsQ.refetch();
          return;
        }
        setFilters((f) => ({ ...f, filter: opts.key }));
      }}
      accessibilityHint={countsQ.isError ? t("staffNotices.kpi.retryHint") : t("staffNotices.kpi.hint")}
    />
  );

  const header = (
    <View className="gap-3 px-4 pb-3">
      <View className="flex-row gap-3">
        {kpiTile({ key: "ALL", icon: Megaphone, tone: "brand", label: t("staffNotices.kpi.total"), value: counts?.total })}
        {kpiTile({ key: "ACTIVE", icon: CircleCheck, tone: "success", label: t("staffNotices.kpi.active"), value: counts?.active })}
      </View>
      <View className="flex-row gap-3">
        {kpiTile({
          key: "SCHEDULED",
          icon: Clock,
          tone: "info",
          label: t("staffNotices.kpi.scheduled"),
          value: counts?.scheduled,
        })}
        {kpiTile({
          key: "ARCHIVED",
          icon: Archive,
          tone: "neutral",
          label: t("staffNotices.kpi.archived"),
          value: counts?.archived,
        })}
      </View>
      {perms.isReadOnlyByBlock ? <Banner tone="info" icon={Info} description={t("staffNotices.readOnlyBlock")} /> : null}
      {perms.canCreate ? (
        <Button
          label={t("staffNotices.list.create")}
          icon={Plus}
          size="lg"
          isFullWidth
          haptic="selection"
          onPress={() => nav.toNoticeCompose()}
        />
      ) : null}
      {!list.isLoading && rows.length > 0 ? (
        <Text variant="footnote" color="muted" className="px-1" accessibilityLiveRegion="polite">
          {t("staffNotices.list.count", { count: total })}
        </Text>
      ) : null}
    </View>
  );

  const toolbar = (
    <View className="gap-3 px-4 pb-2 pt-3">
      <View className="flex-row items-center gap-2">
        <View className="flex-1">
          <StudentSearchField
            value={search}
            onChangeText={setSearch}
            placeholder={t("staffNotices.list.searchPlaceholder")}
            accessibilityLabel={t("staffNotices.list.searchLabel")}
            clearLabel={t("common.clear")}
          />
        </View>
        <Button
          label={
            sheetFilterCount > 0
              ? t("staffNotices.filters.buttonCount", { count: sheetFilterCount })
              : t("staffNotices.filters.button")
          }
          icon={SlidersHorizontal}
          variant={sheetFilterCount > 0 ? "secondary" : "outline"}
          size="md"
          haptic="selection"
          onPress={() => setFiltersOpen(true)}
          accessibilityHint={t("staffNotices.filters.buttonHint")}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2"
        accessibilityRole="radiogroup"
        accessibilityLabel={t("staffNotices.list.phaseLabel")}
      >
        {NOTICE_FILTERS.map((f) => {
          const label = t(`staffNotices.chips.${f}`);
          const n = counts ? filterCount(counts, f) : null;
          return (
            <ChoiceChip
              key={f}
              label={n === null ? label : t("staffNotices.chips.withCount", { label, count: n })}
              icon={FILTER_ICON[f]}
              isSelected={filters.filter === f}
              onPress={() => setFilters((cur) => ({ ...cur, filter: f }))}
            />
          );
        })}
      </ScrollView>
    </View>
  );

  const isEmptyish = list.isLoading || (list.isError && rows.length === 0);

  return (
    <ScreenView>
      {toolbar}
      <FlashList
        {...listProps}
        data={isEmptyish ? [] : rows}
        keyExtractor={(r) => r.id}
        keyboardDismissMode="on-drag"
        extraData={`${now}-${day.tz}`}
        renderItem={({ item, index }) => (
          <GroupedCell index={index} count={rows.length}>
            <NoticeRowView notice={item} phase={noticePhase(item, now)} fmt={fmt} onOpen={(n) => nav.toNoticeDetail(n.id)} />
          </GroupedCell>
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <View className="px-4">
            <Card padded={false}>
              {list.isLoading ? (
                <SkeletonRows rows={6} />
              ) : list.isError ? (
                <EmptyState
                  icon={CircleAlert}
                  tone="danger"
                  title={t(readErrorKey(list.error, "staffNotices.errors.loadList"))}
                  action={{ label: t("common.retry"), onPress: () => void list.refetch() }}
                  isCompact
                />
              ) : (
                <EmptyState
                  icon={isFiltered ? SearchX : Megaphone}
                  title={isFiltered ? t("staffNotices.list.noMatches") : t("staffNotices.list.empty")}
                  description={
                    isFiltered
                      ? t("staffNotices.list.noMatchesBody")
                      : perms.canCreate
                        ? t("staffNotices.list.emptyBodyCreate")
                        : t("staffNotices.list.emptyBody")
                  }
                  action={
                    isFiltered && (sheetFilterCount > 0 || filters.filter !== "ALL")
                      ? { label: t("staffNotices.filters.clear"), onPress: () => setFilters(DEFAULT_NOTICE_FILTERS) }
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
              void Promise.all([list.refetch(), countsQ.refetch()]).finally(() => setPullRefreshing(false));
            }}
          />
        }
      />
      <NoticeFiltersSheet isOpen={isFiltersOpen} onOpenChange={setFiltersOpen} filters={filters} onApply={setFilters} />
    </ScreenView>
  );
}
