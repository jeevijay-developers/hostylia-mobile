/**
 * Notifications inbox, shared by every role (`/notifications`, root Stack),
 * opened from the header bell.
 *
 * Web parity (NotificationBell.tsx): the inbox lists UNREAD notifications
 * only, and reading one dismisses it (stamped read, then deleted). Tapping a
 * row dismisses it and opens what it points to in the current role
 * (`notificationTarget`); a notification with no mobile screen opens a
 * detail sheet instead. A Hostel Admin is first switched to the row's
 * property (focus-property.ts, shared with push taps; web bell parity). Swipe left (or the screen-reader action) marks one
 * read; "Mark all read" in the header clears the list. Realtime keeps the
 * list and the bell badges in sync; pull to refresh refetches.
 *
 * `?open=<notification id>` (a tapped push with no screen in this role,
 * src/features/push) opens that row once it is listed, exactly like a tap.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Redirect, Stack, useLocalSearchParams, useNavigationContainerRef, useRouter, type Href } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { BellOff, Check, ExternalLink, TriangleAlert } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FlatList, Pressable, View } from "react-native";

import {
  AmbientGround,
  Button,
  EmptyState,
  IconWell,
  ListRow,
  ListSeparator,
  Screen,
  ScreenRefreshControl,
  ScreenView,
  Sheet,
  SkeletonListRow,
  Text,
  TonePill,
  useNotify,
  useScreenListProps,
  type SwipeAction,
} from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { focusNotificationProperty } from "@/features/notifications/focus-property";
import { useNotificationPresenter } from "@/features/notifications/present";
import { notificationTarget, notificationWebPath } from "@/features/notifications/routing";
import { useLargeTitleScreenOptions, useSharedScreenOptions } from "@/features/shell/header";
import { useRootOverlay } from "@/features/shell/root-overlay";
import {
  afterNotificationsDismissed,
  dismissAllNotifications,
  dismissNotifications,
  useMyNotifications,
  useNotificationsKey,
  type AppNotificationRow,
} from "@/lib/notifications";
import { navigateInShell } from "@/lib/shell-navigation";
import { useReleaseSplash } from "@/lib/splash";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { MIN_TOUCH_TARGET } from "@/theme/tokens";

function UnreadDot({ isUnread }: { isUnread: boolean }) {
  if (!isUnread) return null;
  return <View className="rounded-full bg-primary" style={{ width: 9, height: 9 }} />;
}

function NotificationDetailSheet({
  item,
  webPath,
  onClose,
}: {
  item: AppNotificationRow | null;
  /** A granted web-only module the notification belongs to (routing ²²). */
  webPath: string | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const { present, fullTime } = useNotificationPresenter();
  const view = item ? present(item) : null;
  return (
    <Sheet
      isOpen={item !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={view?.title}
    >
      {item && view ? (
        <View className="gap-4">
          <View className="flex-row items-center gap-3">
            <TonePill tone={view.tone} label={view.typeLabel} icon={view.icon} />
          </View>
          {view.body ? <Text variant="body">{view.body}</Text> : null}
          <Text variant="footnote" color="muted">
            {t("inbox.receivedAt", { time: fullTime(item.created_at) })}
          </Text>
          {webPath ? (
            <Button
              label={t("inbox.openOnWeb")}
              icon={ExternalLink}
              variant="secondary"
              isFullWidth
              accessibilityHint={t("staff.webModules.hint")}
              onPress={() =>
                void WebBrowser.openBrowserAsync(`${WEB_APP_ORIGIN}${webPath}`).catch(() =>
                  notify.error(t("adminDashboard.webFailed")),
                )
              }
            />
          ) : null}
        </View>
      ) : null}
    </Sheet>
  );
}

function NotificationsScreen() {
  const { t } = useTranslation();
  useReleaseSplash();
  const router = useRouter();
  const navigationRef = useNavigationContainerRef();
  const overlay = useRootOverlay();
  const qc = useQueryClient();
  const notify = useNotify();
  const headerOptions = useSharedScreenOptions(useLargeTitleScreenOptions());
  const listProps = useScreenListProps("safe");
  const ws = useWorkspace();
  const { key } = useNotificationsKey();
  const { present, relativeTime } = useNotificationPresenter();
  const { data = [], isLoading, isFetching, isError, refetch } = useMyNotifications();
  const [selected, setSelected] = useState<AppNotificationRow | null>(null);
  const [isPulling, setIsPulling] = useState(false);
  const [isClearing, setIsClearing] = useState(false);

  /** Drops the rows at once, then removes them on the server (web bell parity). */
  const dismiss = useCallback(
    async (ids: string[], all = false) => {
      if (!ids.length) return;
      const gone = new Set(ids);
      await qc.cancelQueries({ queryKey: key });
      qc.setQueryData<AppNotificationRow[]>(key, (prev) => (prev ?? []).filter((n) => !gone.has(n.id)));
      try {
        await (all ? dismissAllNotifications(ids) : dismissNotifications(ids));
      } catch {
        notify.error(t("inbox.dismissFailed"));
      } finally {
        // Every notifications key, not just the inbox: the icon badge too.
        afterNotificationsDismissed(qc);
      }
    },
    [key, notify, qc, t],
  );

  /** Leaves the inbox and opens `href` in the role shell underneath. */
  const openTarget = useCallback(
    (href: Href) => {
      // Pops this inbox, then the role's outer-Stack screens / sheets and a
      // stale tab root, into the ONE existing tab shell (QA NAV-1 / NAV-2).
      if (navigateInShell(navigationRef, href)) return;
      if (router.canGoBack()) {
        router.back();
        // Queued after the pop, so it resolves against the role shell's state
        // (a tab jump or a push inside the right tab Stack).
        router.navigate(href);
      } else {
        router.replace(href);
      }
    },
    [navigationRef, router],
  );

  const onOpen = useCallback(
    (item: AppNotificationRow) => {
      const target = notificationTarget(item, { role: ws.role, can: ws.permissions.can });
      // Opening what a notification points to counts as reading it.
      void dismiss([item.id]);
      if (!target) {
        setSelected(item);
        return;
      }
      // Hostel Admin: switch to the row's property first (push tap / web bell
      // parity), so e.g. an escalated gate pass of another property opens.
      void focusNotificationProperty(qc, item.property_id).then(() => openTarget(target));
    },
    [dismiss, openTarget, qc, ws.permissions.can, ws.role],
  );

  // A push tap with no screen in this role: open that row (detail sheet) once listed.
  const { open } = useLocalSearchParams<{ open?: string }>();
  const openId = typeof open === "string" && open.length > 0 ? open : null;
  const openedId = useRef<string | null>(null);
  useEffect(() => {
    // Wait for the refetch a new push triggers, so the row is in the list.
    if (!openId || isLoading || isFetching || openedId.current === openId) return;
    openedId.current = openId;
    router.setParams({ open: undefined });
    const row = data.find((n) => n.id === openId);
    if (row) onOpen(row);
  }, [data, isFetching, isLoading, onOpen, openId, router]);

  async function markAll() {
    setIsClearing(true);
    await dismiss(
      data.map((n) => n.id),
      true,
    );
    setIsClearing(false);
  }

  async function onRefresh() {
    setIsPulling(true);
    try {
      await refetch();
    } finally {
      setIsPulling(false);
    }
  }

  const now = useMemo(() => Date.now(), [data]);

  if (overlay.redirect) return <Redirect href={overlay.redirect} />;

  return (
    <ScreenView>
      <Stack.Screen
        options={{
          ...headerOptions,
          headerShown: true,
          title: t("inbox.title"),
          headerLeft: overlay.headerLeft,
          headerRight:
            data.length > 0
              ? () => (
                  <Pressable
                    onPress={() => void markAll()}
                    disabled={isClearing}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel={t("inbox.markAllRead")}
                    accessibilityState={{ disabled: isClearing, busy: isClearing }}
                    className="justify-center px-2 active:opacity-60"
                    style={{ minHeight: MIN_TOUCH_TARGET }}
                  >
                    <Text variant="body" color="primary" className="font-semibold">
                      {t("inbox.markAllRead")}
                    </Text>
                  </Pressable>
                )
              : undefined,
        }}
      />

      {isLoading ? (
        <Screen padded={false} bottomInset="safe" scrollEnabled={false} contentClassName="gap-0">
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={t("common.loading")}
            accessibilityState={{ busy: true }}
          >
            {Array.from({ length: 8 }, (_, i) => (
              <SkeletonListRow key={i} />
            ))}
          </View>
        </Screen>
      ) : isError ? (
        <View className="flex-1 justify-center px-6">
          <EmptyState
            icon={TriangleAlert}
            tone="danger"
            title={t("inbox.loadFailed")}
            description={t("common.errorGeneric")}
            action={{ label: t("common.retry"), onPress: () => void refetch() }}
          />
        </View>
      ) : (
        <FlatList
          {...listProps}
          data={data}
          keyExtractor={(item) => item.id}
          refreshControl={<ScreenRefreshControl refreshing={isPulling} onRefresh={() => void onRefresh()} />}
          contentContainerStyle={[listProps.contentContainerStyle, data.length === 0 ? { flexGrow: 1 } : null]}
          ItemSeparatorComponent={() => <ListSeparator isInset />}
          ListHeaderComponent={
            data.length > 0 ? (
              <Text variant="footnote" color="muted" className="px-4 pb-2">
                {t("inbox.unreadCount", { n: data.length })}
              </Text>
            ) : null
          }
          ListEmptyComponent={
            <View className="flex-1 justify-center px-6">
              <EmptyState icon={BellOff} title={t("inbox.empty")} description={t("inbox.emptyHint")} />
            </View>
          }
          renderItem={({ item }) => {
            const view = present(item);
            const isUnread = !item.read_at;
            const markRead: SwipeAction = {
              key: "markRead",
              label: t("inbox.markRead"),
              icon: Check,
              tone: "success",
              onPress: (close) => {
                close();
                void dismiss([item.id]);
              },
            };
            return (
              <ListRow
                title={view.title}
                subtitle={view.body || undefined}
                meta={`${view.typeLabel} · ${relativeTime(item.created_at, now)}`}
                leading={<IconWell icon={view.icon} tone={view.tone} size={40} shape="circle" />}
                trailing={<UnreadDot isUnread={isUnread} />}
                hasChevron={false}
                onPress={() => onOpen(item)}
                trailingActions={[markRead]}
                accessibilityLabel={[
                  isUnread ? t("inbox.unread") : null,
                  view.title,
                  view.body,
                  view.typeLabel,
                  relativeTime(item.created_at, now),
                ]
                  .filter(Boolean)
                  .join(", ")}
                accessibilityHint={t("inbox.openHint")}
              />
            );
          }}
        />
      )}

      <NotificationDetailSheet
        item={selected}
        webPath={selected ? notificationWebPath(selected, { role: ws.role, can: ws.permissions.can, bag: ws.permissions.bag }) : null}
        onClose={() => setSelected(null)}
      />
    </ScreenView>
  );
}

/** Students get the glass look of their shell; staff and parents keep the native one. */
export default function NotificationsRoute() {
  const isStudent = useWorkspace().role === "STUDENT";
  return (
    <AmbientGround isOn={isStudent}>
      <NotificationsScreen />
    </AmbientGround>
  );
}
