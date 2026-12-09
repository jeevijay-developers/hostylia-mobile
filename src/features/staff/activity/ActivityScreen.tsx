/**
 * Today's activity (web /warden/activity feed, unsliced): the same items as
 * the Brief preview (`useStaffActivity`), newest first, on the property's
 * day. Role-agnostic staff module (Warden Brief stack, Admin Operations
 * stack). Pull to refresh; skeleton, error + Retry and empty states.
 *
 * Filter chips match the web Activity page (All / Attendance / Complaints /
 * Gate / Mess, each with its count); filtering is client-side over the
 * day's bounded feed, as on web. The feed can reach several hundred rows on
 * a busy day, so it renders in a virtualised FlashList of grouped cells.
 */
import { FlashList } from "@shopify/flash-list";
import { Activity, CircleAlert } from "lucide-react-native";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Card,
  ChoiceChip,
  EmptyState,
  IconWell,
  ListRow,
  ScreenRefreshControl,
  ScreenView,
  Text,
  useScreenListProps,
} from "@/design";
import { useNow } from "@/hooks/use-now";
import { useFormatters } from "@/lib/format";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import { GroupedCell, SkeletonRows } from "../shared/GroupedCell";
import { useStaffRealtime } from "../shared/live";
import { useStaffToday } from "../shared/today";
import type { StaffModuleProps } from "../staff-scope";
import { ACTIVITY_FILTERS, ACTIVITY_VISUAL, activityCounts, describeActivity, filterActivity, type ActivityFilter } from "./model";
import { useStaffActivity } from "./queries";

export function ActivityScreen({ tenantId, propertyId }: StaffModuleProps) {
  const { t } = useTranslation();
  const now = useNow(60_000);
  const day = useStaffToday(propertyId, now);
  const fmt = useFormatters(day.tz);
  const listProps = useScreenListProps();
  const activity = useStaffActivity({ tenantId, propertyId, day, enabled: true });
  useStaffRealtime(propertyId);
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  const [filter, setFilter] = useState<ActivityFilter>("all");
  const counts = useMemo(() => activityCounts(activity.items), [activity.items]);
  const items = useMemo(() => filterActivity(activity.items, filter), [activity.items, filter]);

  if (!propertyId) return <StaffNoProperty />;

  const onRefresh = () => {
    setPullRefreshing(true);
    void activity.refetch().finally(() => setPullRefreshing(false));
  };

  const isEmptyish = activity.isLoading || activity.isError;

  const header = (
    <View className="gap-3 px-4 pb-3 pt-3">
      <Text variant="subhead" color="muted" className="px-1">
        {t("staff.activity.todayOn", { date: fmt.weekdayDayMonth(new Date(now)) })}
      </Text>
      <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={t("staff.activity.filterLabel")}>
        {ACTIVITY_FILTERS.map((f) => (
          <ChoiceChip
            key={f}
            label={t("staff.activity.filterChip", { label: t(`staff.activity.filters.${f}`), count: counts[f] })}
            isSelected={filter === f}
            onPress={() => setFilter(f)}
          />
        ))}
      </View>
    </View>
  );

  return (
    <ScreenView>
      <FlashList
        {...listProps}
        data={isEmptyish ? [] : items}
        keyExtractor={(item) => item.id}
        extraData={`${day.tz}-${filter}`}
        renderItem={({ item, index }) => {
          const text = describeActivity(t, item);
          const visual = ACTIVITY_VISUAL[item.kind];
          return (
            <GroupedCell index={index} count={items.length}>
              <ListRow
                title={text.title}
                subtitle={text.detail || undefined}
                meta={fmt.time(item.at)}
                leading={<IconWell icon={visual.icon} tone={visual.tone} size={36} shape="circle" />}
                hasChevron={false}
              />
            </GroupedCell>
          );
        }}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <View className="px-4">
            <Card padded={false}>
              {activity.isLoading ? (
                <SkeletonRows rows={6} label={t("common.loading")} />
              ) : activity.isError ? (
                <EmptyState
                  icon={CircleAlert}
                  tone="danger"
                  title={t("staff.brief.errors.activity")}
                  action={{ label: t("common.retry"), onPress: () => void activity.refetch() }}
                  isCompact
                />
              ) : (
                <EmptyState
                  icon={Activity}
                  title={filter === "all" ? t("warden.activity.empty") : t("staff.activity.emptyFiltered")}
                  action={filter === "all" ? undefined : { label: t("staff.activity.showAll"), onPress: () => setFilter("all") }}
                  isCompact
                />
              )}
            </Card>
          </View>
        }
        refreshControl={<ScreenRefreshControl refreshing={isPullRefreshing} onRefresh={onRefresh} />}
      />
    </ScreenView>
  );
}
