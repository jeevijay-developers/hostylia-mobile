/**
 * Student Notices (Phase 2; web /student/notices, StudentNoticesScreen),
 * pushed in the Home tab Stack: `/student/home/notices`. Reached from Home,
 * the Profile & Settings sheet and NOTICE_BROADCAST notifications.
 *
 * Same data rules as web: published, unexpired notices of the student's
 * tenant + property, audience ALL / STUDENTS, newest 50, live through the
 * `notices` realtime channel (mounted by the tabs layout). Search and the
 * priority segments narrow the list client-side; results are grouped by
 * recency on the property clock, with live urgent notices pinned on "All".
 * Mobile adds device-local read state ("New" + Mark all as read).
 *
 * Gates (web): the `notices` module (StudentModuleGuard) and verified KYC.
 */
import { useRouter } from "expo-router";
import { CheckCheck, CircleAlert, EyeOff, FilterX, Megaphone, Pin, Search, SearchX, UserRoundX, X } from "lucide-react-native";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import {
  AmbientGround,
  Banner,
  Button,
  Card,
  EmptyState,
  Reveal,
  Screen,
  SegmentedControl,
  SkeletonCard,
  Text,
  TextInputField,
} from "@/design";
import { NoticeCard } from "@/features/notices/components";
import {
  countByPriority,
  groupNotices,
  isNoticeUnread,
  matchesNoticeSearch,
  NOTICE_FILTERS,
  noticePriority,
  unreadCount,
  type NoticeFilter,
  type NoticeGroupKey,
} from "@/features/notices/model";
import { usePropertyDayKey, useStudentNoticeReads, useStudentNotices } from "@/features/notices/queries";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { StudentKycGate } from "@/features/student/kyc/components";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { studentStack } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";
import { useCSSColor, useToneColors } from "@/theme/use-theme-colors";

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

function StudentNoticesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const muted = useCSSColor("mutedForeground");
  const canView = useShellWorkspace().permissions.can("notices_view");
  const student = useStudentSelf();
  const propertyId = canView ? (student.data?.property_id ?? null) : null;
  const notices = useStudentNotices(propertyId);
  const { tz, dayKey } = usePropertyDayKey(propertyId);
  const reads = useStudentNoticeReads();

  const [filter, setFilter] = useState<NoticeFilter>("ALL");
  const [query, setQuery] = useState("");
  const debounced = useDebouncedValue(query, 200);
  // Typing is debounced, clearing applies at once (web).
  const search = query.trim() === "" ? "" : debounced;

  const now = notices.now;
  const all = notices.data;
  const hasData = all !== undefined;
  const rows = useMemo(() => all ?? [], [all]);
  const searched = useMemo(() => rows.filter((n) => matchesNoticeSearch(n, search)), [rows, search]);
  const counts = useMemo(() => countByPriority(searched), [searched]);
  const visible = useMemo(
    () => (filter === "ALL" ? searched : searched.filter((n) => noticePriority(n.priority) === filter)),
    [searched, filter],
  );
  const groups = useMemo(() => groupNotices(visible, now, filter === "ALL", dayKey), [visible, now, filter, dayKey]);
  const unread = reads.scope ? unreadCount(rows, reads.scope) : 0;
  const isFiltered = search.trim().length > 0 || filter !== "ALL";

  if (!canView) {
    return (
      <Screen>
        <Card>
          <EmptyState icon={EyeOff} title={t("notices.noAccessTitle")} description={t("notices.noAccessBody")} isCompact />
        </Card>
      </Screen>
    );
  }

  if (!student.isLoading && !student.data) {
    return (
      <Screen refreshing={student.isRefetching} onRefresh={() => void student.refetch()}>
        <Card>
          <EmptyState
            icon={student.isError ? CircleAlert : UserRoundX}
            tone={student.isError ? "danger" : "neutral"}
            title={student.isError ? t("notices.loadError") : t("studentHome.noRecordTitle")}
            description={student.isError ? undefined : t("student.noStudentRecord")}
            action={student.isError ? { label: t("common.retry"), onPress: () => void student.refetch() } : undefined}
            isCompact
          />
        </Card>
      </Screen>
    );
  }

  const filterOptions = NOTICE_FILTERS.map((value) => ({
    value,
    label: hasData ? t(`notices.filters.${value}`, { count: counts[value] }) : t(`notices.filtersPlain.${value}`),
  }));

  const clearFilters = () => {
    setQuery("");
    setFilter("ALL");
  };

  const isLoading = student.isLoading || notices.isLoading;

  return (
    <Screen
      refreshing={notices.isRefetching}
      onRefresh={() => void notices.refetch()}
      bottomInset="tabs"
      contentClassName="gap-4"
    >
      {isLoading || rows.length > 0 ? (
        <View className="gap-3">
          <TextInputField
            label={t("notices.searchLabel")}
            placeholder={t("notices.searchPlaceholder")}
            value={query}
            onChangeText={setQuery}
            isDisabled={!hasData}
            returnKeyType="search"
            autoCorrect={false}
            leading={<Search size={16} color={muted} strokeWidth={2} />}
            trailing={
              query ? (
                <Pressable
                  onPress={() => setQuery("")}
                  accessibilityRole="button"
                  accessibilityLabel={t("notices.clearSearch")}
                  hitSlop={10}
                  className="items-center justify-center"
                  style={{ minWidth: 44, minHeight: 44 }}
                >
                  <X size={16} color={muted} strokeWidth={2} />
                </Pressable>
              ) : undefined
            }
          />
          <SegmentedControl
            options={filterOptions}
            value={filter}
            onChange={setFilter}
            isDisabled={!hasData}
            accessibilityLabel={t("notices.filters.label")}
          />
          {unread > 0 ? (
            <View className="flex-row items-center justify-between gap-3 px-1">
              <Text variant="footnote" color="muted" accessibilityLiveRegion="polite">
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

      {isLoading ? (
        <View className="gap-3" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
          <SkeletonCard lines={3} />
          <SkeletonCard lines={3} />
          <SkeletonCard lines={2} />
        </View>
      ) : notices.isError && !hasData ? (
        <Card>
          <EmptyState
            icon={CircleAlert}
            tone="danger"
            title={t("notices.loadError")}
            action={{ label: t("common.retry"), onPress: () => void notices.refetch() }}
            isCompact
          />
        </Card>
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={Megaphone} title={t("notices.emptyTitle")} description={t("notices.emptyBody")} />
        </Card>
      ) : visible.length === 0 ? (
        <Card>
          <EmptyState
            icon={SearchX}
            title={t("notices.noMatchTitle")}
            description={search.trim() ? t("notices.noMatchSearch") : t("notices.noMatchPriority")}
            action={isFiltered ? { label: t("notices.clearFilters"), onPress: clearFilters } : undefined}
            isCompact
          />
        </Card>
      ) : (
        groups.map((group, gi) => (
          <Reveal key={group.key} index={gi}>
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
                  onPress={() => router.push({ pathname: studentStack.noticeDetail, params: { id: notice.id } })}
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

/** Web gates this route until KYC is verified (src/lib/kyc.ts): the screen never mounts. */
export default function StudentNoticesRoute() {
  return (
    <AmbientGround>
      <StudentKycGate>
        <StudentNoticesScreen />
      </StudentKycGate>
    </AmbientGround>
  );
}
