/**
 * Parent chats inbox (web Topbar MessagesPanel, wardens only): the OPEN
 * parent ↔ warden conversations of the property this warden takes part in.
 *
 * - All / Unread chips (web listFilter), search by student name (in the
 *   database), newest activity first, paged as it scrolls (FlashList).
 * - Each row: student initials, name, time of the last activity, the newest
 *   message preview, an unread dot + count ("9+").
 * - "Mark all as read" (web markAllAsRead) instead of web's mark-on-open, so
 *   the unread markers stay visible until the warden decides; opening a
 *   thread marks that thread read.
 * - Live: the shell's realtime channel (messages INSERT) refreshes the list;
 *   pull to refresh; skeleton / empty / error states.
 *
 * There is no "start a chat": a parent opens it (B8 open-parent-chat is
 * parent-only, and web has no staff path).
 */
import { FlashList } from "@shopify/flash-list";
import { useFocusEffect } from "expo-router";
import { CheckCheck, CircleAlert, MessagesSquare, SearchX } from "lucide-react-native";
import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import {
  Avatar,
  Button,
  Card,
  ChoiceChip,
  EmptyState,
  ListRow,
  ScreenRefreshControl,
  ScreenView,
  Text,
  TonePill,
  useNotify,
  useScreenListProps,
} from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useNow } from "@/hooks/use-now";
import { useFormatters } from "@/lib/format";
import { propertyDateKey } from "@/lib/property-time";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import { GroupedCell, SkeletonRows } from "../shared/GroupedCell";
import { useStaffRealtime } from "../shared/live";
import { useStaffToday } from "../shared/today";
import { useStaffNavigator } from "../staff-navigator";
import type { StaffModuleProps } from "../staff-scope";
import { StudentSearchField } from "../students/components/StudentSearchField";
import { unreadBadge, type StaffConversation } from "./model";
import { useMarkAllChatsRead } from "./mutations";
import { chatErrorKey, useStaffConversations } from "./queries";

type InboxFilter = "all" | "unread";

export function MessagesScreen({ tenantId, propertyId }: StaffModuleProps) {
  const { t } = useTranslation();
  const nav = useStaffNavigator();
  const notify = useNotify();
  const listProps = useScreenListProps();
  const { userId } = useWorkspace();
  const day = useStaffToday(propertyId);
  const fmt = useFormatters(day.tz);
  const now = useNow(60_000);
  useStaffRealtime(propertyId);

  const [filter, setFilter] = useState<InboxFilter>("all");
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 300);
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  const scope = { tenantId, propertyId, userId };
  const list = useStaffConversations(scope, q);
  const markAll = useMarkAllChatsRead(userId);

  // Coming back from a thread shows its read state without a pull.
  const listRef = useRef(list);
  listRef.current = list;
  useFocusEffect(
    useCallback(() => {
      if (listRef.current.isStale) void listRef.current.refetch();
    }, []),
  );

  const all = useMemo(() => list.data?.pages.flatMap((p) => p.rows) ?? [], [list.data]);
  const totalUnread = all.reduce((sum, c) => sum + c.unread, 0);
  const rows = filter === "unread" ? all.filter((c) => c.unread > 0) : all;

  if (!propertyId) return <StaffNoProperty />;

  const whenLabel = (iso: string) =>
    propertyDateKey(iso, day.tz) === day.today ? fmt.time(iso) : fmt.dayMonth(iso);

  const onMarkAll = () => {
    const ids = all.filter((c) => c.unread > 0).map((c) => c.id);
    if (ids.length === 0) return;
    markAll.mutate(ids, {
      onSuccess: () => notify.success(t("staffMessages.inbox.markedAll")),
      onError: () => notify.error(t("staffMessages.errors.markReadFailed")),
    });
  };

  const renderRow = (c: StaffConversation) => {
    const name = c.studentName?.trim() || t("staffMessages.parentFallback");
    const preview = c.preview
      ? c.previewIsMine
        ? t("staffMessages.inbox.youPrefix", { text: c.preview })
        : c.preview
      : t("staffMessages.inbox.noMessages");
    const unreadLabel = c.unread > 0 ? t("staffMessages.inbox.unreadA11y", { count: c.unread }) : undefined;
    return (
      <ListRow
        title={name}
        subtitle={preview}
        meta={whenLabel(c.updatedAt)}
        leading={<Avatar name={name} size="md" isDecorative />}
        trailing={
          c.unread > 0 ? (
            <TonePill tone="brand" icon={MessagesSquare} label={unreadBadge(c.unread)} size="sm" />
          ) : undefined
        }
        trailingAccessibilityLabel={unreadLabel}
        accessibilityHint={t("staffMessages.inbox.openHint")}
        onPress={() => nav.toConversation(c.id)}
      />
    );
  };

  const isFiltered = q.length > 0 || filter === "unread";
  const isEmptyish = list.isLoading || (list.isError && all.length === 0);

  const header = (
    <View className="gap-3 px-4 pb-3 pt-3">
      <StudentSearchField
        value={search}
        onChangeText={setSearch}
        placeholder={t("staffMessages.inbox.searchPlaceholder")}
        accessibilityLabel={t("staffMessages.inbox.searchLabel")}
        clearLabel={t("common.clear")}
      />
      <View className="flex-row flex-wrap items-center gap-2" accessibilityRole="radiogroup">
        <ChoiceChip
          label={t("staffMessages.inbox.all")}
          isSelected={filter === "all"}
          onPress={() => setFilter("all")}
        />
        <ChoiceChip
          label={
            totalUnread > 0
              ? t("staffMessages.inbox.unreadCount", { count: unreadBadge(totalUnread) })
              : t("staffMessages.inbox.unread")
          }
          isSelected={filter === "unread"}
          onPress={() => setFilter("unread")}
        />
        <View className="flex-1" />
        {totalUnread > 0 ? (
          <Button
            label={t("staffMessages.inbox.markAll")}
            icon={CheckCheck}
            variant="ghost"
            size="sm"
            haptic="selection"
            isLoading={markAll.isPending}
            onPress={onMarkAll}
          />
        ) : null}
      </View>
      <Text variant="footnote" color="muted" className="px-1">
        {t("staffMessages.inbox.hint")}
      </Text>
    </View>
  );

  return (
    <ScreenView>
      <FlashList
        {...listProps}
        data={isEmptyish ? [] : rows}
        keyExtractor={(c) => c.id}
        keyboardDismissMode="on-drag"
        extraData={`${now}-${day.tz}`}
        renderItem={({ item, index }) => (
          <GroupedCell index={index} count={rows.length}>
            {renderRow(item)}
          </GroupedCell>
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <View className="px-4">
            <Card padded={false}>
              {list.isLoading ? (
                <SkeletonRows rows={6} label={t("common.loading")} />
              ) : list.isError ? (
                <EmptyState
                  icon={CircleAlert}
                  tone="danger"
                  title={t(chatErrorKey(list.error, "staffMessages.errors.loadInbox"))}
                  action={{ label: t("common.retry"), onPress: () => void list.refetch() }}
                  isCompact
                />
              ) : (
                <EmptyState
                  icon={isFiltered ? SearchX : MessagesSquare}
                  title={
                    q.length > 0
                      ? t("staffMessages.inbox.noMatches")
                      : filter === "unread"
                        ? t("staffMessages.inbox.noUnread")
                        : t("staffMessages.inbox.empty")
                  }
                  description={isFiltered ? undefined : t("staffMessages.inbox.emptyBody")}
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
              void list.refetch().finally(() => setPullRefreshing(false));
            }}
          />
        }
      />
    </ScreenView>
  );
}
