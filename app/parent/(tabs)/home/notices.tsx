/**
 * Parent Notices (`/parent/home/notices`), pushed in the Home tab Stack.
 * Reached from the Home notice board ("See all"), the Notices quick action,
 * Profile & Settings and NOTICE_BROADCAST notifications without a notice id.
 *
 * Web parity (`ParentNoticeBoard`): published, unexpired notices of the
 * SELECTED child's hostel with audience ALL or PARENTS, only with
 * `can_view_notices`. The audience is filtered in the query as well as by
 * RLS (B13 keeps `notices read by linked parent` ALL / PARENTS; the filter
 * is harmless after it). Live through the property's `notices` channel.
 *
 * Mobile shape (student Notices quality): priority segments with counts,
 * category chips (only categories that are present), recency groups on the
 * hostel's calendar with live urgent notices pinned, device-local "New" +
 * Mark all as read. A notice opens its own detail screen; `?id=` here
 * forwards to that detail once, so Back lands on this list.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { CheckCheck, CircleAlert, FilterX, LayoutGrid, Megaphone, Pin, SearchX } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import {
  Banner,
  Button,
  Card,
  ChoiceChip,
  EmptyState,
  Reveal,
  Screen,
  SegmentedControl,
  Text,
} from "@/design";
import { NOTICE_CATEGORY_ICON, NoticeCard } from "@/features/notices/components";
import {
  countByPriority,
  groupNotices,
  isNoticeUnread,
  NOTICE_FILTERS,
  noticeCategory,
  noticePriority,
  unreadCount,
  type NoticeCategory,
  type NoticeFilter,
  type NoticeGroupKey,
} from "@/features/notices/model";
import { useNoticesRealtime, usePropertyDayKey } from "@/features/notices/queries";
import { NoticeSkeletons } from "@/features/parent/home-cards";
import { useParentNoticeReads, useSwitchToNoticeProperty } from "@/features/parent/notices";
import { ParentNotSharedScreen, ParentScopeGate } from "@/features/parent/ParentScopeGate";
import { useParentNotices } from "@/features/parent/queries";
import type { ParentScope } from "@/features/parent/scope";
import type { ParentChild } from "@/lib/parent";
import { parentStack } from "@/lib/routes";
import { useToneColors } from "@/theme/use-theme-colors";

const CATEGORY_ORDER: readonly NoticeCategory[] = ["EMERGENCY", "MESS", "MAINTENANCE", "ACADEMIC", "FACILITIES", "EVENT"];

function GroupHeading({ group, count }: { group: NoticeGroupKey; count: number }) {
  const { t } = useTranslation();
  const danger = useToneColors("danger");
  const isPinned = group === "pinned";
  return (
    <View className="flex-row items-center gap-1.5 px-1" accessibilityRole="header">
      {isPinned ? <Pin size={14} color={danger.fg} strokeWidth={2.2} /> : null}
      <Text variant="footnote" className={isPinned ? "font-semibold text-tone-danger" : "font-semibold text-muted-foreground"}>
        {t(`notices.groups.${group}`)} · {count}
      </Text>
    </View>
  );
}

function NoticesList({ child, scope }: { child: ParentChild; scope: ParentScope }) {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; owner?: string }>();
  const notices = useParentNotices(child);
  useNoticesRealtime(child.property_id);
  const { tz, dayKey } = usePropertyDayKey(child.property_id);
  const reads = useParentNoticeReads(scope);
  const [priority, setPriority] = useState<NoticeFilter>("ALL");
  const [category, setCategory] = useState<NoticeCategory | null>(null);

  const now = notices.now;
  const hasData = notices.data !== undefined;
  const rows = useMemo(() => notices.data ?? [], [notices.data]);
  const categories = useMemo(() => {
    const present = new Set(rows.map((n) => noticeCategory(n.category)).filter((c): c is NoticeCategory => c !== null));
    return CATEGORY_ORDER.filter((c) => present.has(c));
  }, [rows]);
  const inCategory = useMemo(
    () => (category ? rows.filter((n) => noticeCategory(n.category) === category) : rows),
    [category, rows],
  );
  const counts = useMemo(() => countByPriority(inCategory), [inCategory]);
  const visible = useMemo(
    () => (priority === "ALL" ? inCategory : inCategory.filter((n) => noticePriority(n.priority) === priority)),
    [inCategory, priority],
  );
  const groups = useMemo(() => groupNotices(visible, now, priority === "ALL", dayKey), [visible, now, priority, dayKey]);
  const unread = reads.scope ? unreadCount(rows, reads.scope) : 0;
  const isFiltered = priority !== "ALL" || category !== null;

  // A category that disappeared (notice expired / archived) falls back to All.
  useEffect(() => {
    if (category && hasData && !categories.includes(category)) setCategory(null);
  }, [categories, category, hasData]);

  // `?id=` (notification, older links): open that notice once, on top of this list.
  const forwarded = useRef<string | null>(null);
  useEffect(() => {
    const id = typeof params.id === "string" && params.id ? params.id : null;
    if (!id || forwarded.current === id) return;
    forwarded.current = id;
    // The one-shot owner token travels with the link (a sibling's hostel notice).
    const owner = typeof params.owner === "string" && params.owner ? params.owner : null;
    router.push({ pathname: parentStack.noticeDetail, params: owner ? { id, owner } : { id } });
  }, [params.id, params.owner, router]);

  const clearFilters = () => {
    setPriority("ALL");
    setCategory(null);
  };

  return (
    <Screen refreshing={notices.isRefetching} onRefresh={() => void notices.refetch()} contentClassName="gap-4">
      <Text variant="subhead" color="muted" className="px-1">
        {t("parentNotices.subtitle", { hostel: child.property_name })}
      </Text>

      {hasData && rows.length > 0 ? (
        <View className="gap-3">
          <SegmentedControl
            options={NOTICE_FILTERS.map((value) => ({ value, label: t(`notices.filters.${value}`, { count: counts[value] }) }))}
            value={priority}
            onChange={setPriority}
            accessibilityLabel={t("notices.filters.label")}
          />
          {categories.length > 0 ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-2 px-1"
              accessibilityRole="radiogroup"
              accessibilityLabel={t("parentNotices.categoryLabel")}
            >
              <ChoiceChip
                label={t("parentNotices.allCategories")}
                icon={LayoutGrid}
                isSelected={category === null}
                onPress={() => setCategory(null)}
              />
              {categories.map((c) => (
                <ChoiceChip
                  key={c}
                  label={t(`notices.category.${c}`)}
                  icon={NOTICE_CATEGORY_ICON[c]}
                  isSelected={category === c}
                  onPress={() => setCategory(category === c ? null : c)}
                />
              ))}
            </ScrollView>
          ) : null}
          {unread > 0 ? (
            <View className="flex-row items-center justify-between gap-3 px-1">
              <Text variant="footnote" color="muted" accessibilityLiveRegion="polite" className="min-w-0 flex-1">
                {t("notices.unreadCount", { count: unread })}
              </Text>
              <Button
                label={t("notices.markAllRead")}
                icon={CheckCheck}
                variant="ghost"
                size="sm"
                haptic="selection"
                onPress={reads.markAllRead}
              />
            </View>
          ) : null}
        </View>
      ) : null}

      {notices.isError && hasData ? (
        <Banner
          tone="danger"
          icon={CircleAlert}
          description={t("notices.refreshError")}
          action={{ label: t("common.retry"), onPress: () => void notices.refetch() }}
        />
      ) : null}

      {notices.isLoading ? (
        <NoticeSkeletons />
      ) : notices.isError && !hasData ? (
        <Card>
          <EmptyState
            isCompact
            icon={CircleAlert}
            tone="danger"
            title={t("parentNotices.error")}
            action={{ label: t("common.retry"), onPress: () => void notices.refetch() }}
          />
        </Card>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={Megaphone} title={t("parentNotices.emptyTitle")} description={t("parentNotices.emptyBody")} />
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <EmptyState
            isCompact
            icon={SearchX}
            title={t("notices.noMatchTitle")}
            description={t("parentNotices.noMatch")}
            action={{ label: t("notices.clearFilters"), onPress: clearFilters }}
          />
        </Card>
      ) : (
        groups.map((group, gi) => (
          <Reveal key={`${group.key}-${priority}-${category ?? "all"}`} index={gi}>
            <View className="gap-2.5">
              <GroupHeading group={group.key} count={group.notices.length} />
              {group.notices.map((notice) => (
                <NoticeCard
                  key={notice.id}
                  notice={notice}
                  isUnread={reads.scope ? isNoticeUnread(notice, reads.scope) : false}
                  now={now}
                  tz={tz}
                  dayKey={dayKey}
                  onPress={() => router.push({ pathname: parentStack.noticeDetail, params: { id: notice.id } })}
                />
              ))}
            </View>
          </Reveal>
        ))
      )}
      {isFiltered && visible.length > 0 ? (
        <Button label={t("notices.clearFilters")} icon={FilterX} variant="ghost" size="sm" className="self-center" onPress={clearFilters} />
      ) : null}
    </Screen>
  );
}

/**
 * A NOTICE_BROADCAST link without a notice id (`?property=&owner=`) first
 * moves to the linked child of that hostel who may see notices, then checks
 * `can_view_notices` (not shared → the strip with Switch).
 */
function NoticesRouteBody({ child, scope }: { child: ParentChild; scope: ParentScope }) {
  const params = useLocalSearchParams<{ property?: string; id?: string }>();
  const propertyId = typeof params.property === "string" && params.property ? params.property : null;
  const hasNoticeId = typeof params.id === "string" && params.id.length > 0;
  const isSwitching = useSwitchToNoticeProperty({ scope, child, propertyId, isEnabled: !hasNoticeId });
  if (isSwitching) {
    return (
      <Screen scrollEnabled={false}>
        <NoticeSkeletons />
      </Screen>
    );
  }
  if (!child.can_view_notices) return <ParentNotSharedScreen child={child} scope={scope} />;
  return <NoticesList child={child} scope={scope} />;
}

export default function ParentNoticesScreen() {
  return (
    <ParentScopeGate>
      {(child, scope) => <NoticesRouteBody key={child.student_id} child={child} scope={scope} />}
    </ParentScopeGate>
  );
}
