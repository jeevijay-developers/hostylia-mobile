import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog } from "heroui-native";
import { useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { BlurredDialogOverlay } from "@/components/ui/BlurredOverlays";
import { WardenBackHeader } from "@/components/warden/WardenBackHeader";
import { WardenEmptyState } from "@/components/warden/ui";
import {
  markAllNotificationsRead,
  markNotificationRead,
  notificationBody,
  notificationTitle,
  useMyNotifications,
  type AppNotificationRow,
} from "@/lib/notifications";
import { WardenNotificationsSkeleton } from "@/components/warden/WardenSkeletons";
import { wardenTab } from "@/lib/routes";

function NotificationRow({
  item,
  onPress,
}: {
  item: AppNotificationRow;
  onPress: () => void;
}) {
  const unread = !item.read_at;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      className={`border-b border-border px-4 py-3.5 ${unread ? "bg-primary/5" : "bg-card"}`}
    >
      <View className="flex-row items-start justify-between gap-2">
        <Text
          className={`min-w-0 flex-1 text-sm ${unread ? "font-semibold text-foreground" : "font-medium text-foreground"}`}
          numberOfLines={2}
        >
          {notificationTitle(item)}
        </Text>
        {unread ? <View className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary" /> : null}
      </View>
      <Text className="mt-1 text-xs text-muted-foreground" numberOfLines={2}>
        {notificationBody(item)}
      </Text>
      <Text className="mt-1.5 text-[11px] text-muted-foreground">
        {new Date(item.created_at).toLocaleString()}
      </Text>
    </Pressable>
  );
}

function NotificationDetailDialog({
  item,
  open,
  onOpenChange,
}: {
  item: AppNotificationRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  if (!item) return null;

  const title = notificationTitle(item);
  const body = notificationBody(item);
  const time = new Date(item.created_at).toLocaleString();
  const readLabel = item.read_at
    ? t("warden.notifications.read")
    : t("warden.notifications.unread");

  return (
    <Dialog isOpen={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <BlurredDialogOverlay />
        <Dialog.Content className="w-[92%] max-w-90 gap-3">
          <Dialog.Close />
          <Dialog.Title>{title}</Dialog.Title>
          <Text className="text-sm leading-5 text-foreground">{body}</Text>
          <View className="gap-1.5 pt-1">
            <Text className="text-xs text-muted-foreground">
              {t("warden.notifications.receivedAt", { time })}
            </Text>
            <Text className="text-xs text-muted-foreground">
              {t("warden.notifications.statusLabel", { status: readLabel })}
            </Text>
            {item.event_type ? (
              <Text className="text-xs text-muted-foreground">
                {t("warden.notifications.eventType", {
                  type: item.event_type.replace(/_/g, " "),
                })}
              </Text>
            ) : null}
          </View>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog>
  );
}

export default function WardenNotificationsScreen() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { data = [], isLoading, isError, refetch, isRefetching } = useMyNotifications();
  const [selected, setSelected] = useState<AppNotificationRow | null>(null);

  const unreadIds = data.filter((n) => !n.read_at).map((n) => n.id);

  const markRead = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["my-notifications"] }),
  });

  const markAll = useMutation({
    mutationFn: () => markAllNotificationsRead(unreadIds),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["my-notifications"] }),
  });

  function openNotification(item: AppNotificationRow) {
    setSelected(item);
    if (!item.read_at) markRead.mutate(item.id);
  }

  return (
    <View className="flex-1 bg-background">
      <WardenBackHeader
        title={t("warden.notifications.title")}
        fallbackHref={wardenTab.brief}
        right={
          unreadIds.length > 0 ? (
            <Pressable
              onPress={() => markAll.mutate()}
              disabled={markAll.isPending}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("warden.notifications.markAllRead")}
            >
              <Text className="text-sm font-medium text-primary">
                {t("warden.notifications.markAllRead")}
              </Text>
            </Pressable>
          ) : null
        }
      />

      {isLoading ? (
        <WardenNotificationsSkeleton rows={8} />
      ) : isError ? (
        <View className="flex-1 items-center justify-center px-6">
          <Text className="mb-3 text-center text-sm text-destructive">
            {t("common.errorGeneric")}
          </Text>
          <Pressable onPress={() => void refetch()}>
            <Text className="text-sm font-medium text-primary">{t("common.retry")}</Text>
          </Pressable>
        </View>
      ) : (
        <FlatList
          data={data}
          keyExtractor={(item) => item.id}
          refreshing={isRefetching}
          onRefresh={() => void refetch()}
          contentContainerStyle={data.length === 0 ? { flex: 1 } : undefined}
          ListEmptyComponent={
            <WardenEmptyState
              title={t("warden.notifications.empty")}
              description={t("warden.notifications.emptyHint")}
            />
          }
          renderItem={({ item }) => (
            <NotificationRow item={item} onPress={() => openNotification(item)} />
          )}
        />
      )}

      <NotificationDetailDialog
        item={selected}
        open={selected != null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      />
    </View>
  );
}
