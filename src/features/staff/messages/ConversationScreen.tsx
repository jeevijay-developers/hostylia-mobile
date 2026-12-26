/**
 * One parent chat thread (web MessagesPanel `ConversationThread`), pushed
 * from the inbox or a CHAT_MESSAGE notification (`?id=`):
 *
 * - The newest 50 messages, older ones with "Load earlier messages" (web
 *   chat-thread.ts), oldest first, grouped by day on the property clock; my bubbles on the right (brand tint), the others on the left,
 *   labelled with the sender's participant role (profiles are self-only).
 * - Live: a realtime channel on this conversation's messages (unique topic
 *   per mount, removed on unmount) plus the shell channel.
 * - Opening the thread and every new message mark it read for me
 *   (cp_update_self), as web.
 * - Composer: 1–4000 characters (chatMessageSchema), a direct RLS insert
 *   (participants only), never optimistic: the thread re-reads after the
 *   insert; success haptic; a failed send keeps the text.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { useHeaderHeight, useIsFocused } from "expo-router/react-navigation";
import { CircleAlert, MessagesSquare, Send } from "lucide-react-native";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Platform, ScrollView, View } from "react-native";

import {
  Banner,
  Button,
  Card,
  cx,
  EmptyState,
  haptics,
  ScreenRefreshControl,
  ScreenView,
  Skeleton,
  Text,
  TextInputField,
  useScreenBottomPadding,
} from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { useSuppressPushWhileViewing } from "@/features/push/presentation";
import { nextChannelSuffix, useRealtimeGate } from "@/lib/app-active";
import { useFormatters, type Formatters } from "@/lib/format";
import { propertyDateKey } from "@/lib/property-time";
import { supabase } from "@/lib/supabase";
import { isUuid } from "@/lib/uuid";
import { CHAT_MESSAGE_MAX } from "@/schemas/message";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import { staffKey } from "../keys";
import { useStaffToday } from "../shared/today";
import type { StaffModuleProps } from "../staff-scope";
import { groupByDay, type ChatMessage } from "./model";
import { chatWriteErrorKey, markConversationRead, useSendChatMessage } from "./mutations";
import { chatErrorKey, useConversationMessages, useConversationMeta } from "./queries";

const ROLE_KEYS: Readonly<Record<string, string>> = {
  PARENT: "staffMessages.roles.PARENT",
  STUDENT: "staffMessages.roles.STUDENT",
  WARDEN: "staffMessages.roles.WARDEN",
  HOSTEL_ADMIN: "staffMessages.roles.HOSTEL_ADMIN",
  SUPER_ADMIN: "staffMessages.roles.HOSTEL_ADMIN",
  ACCOUNTANT: "staffMessages.roles.ACCOUNTANT",
};

function Bubble({
  message,
  isMine,
  role,
  fmt,
}: {
  message: ChatMessage;
  isMine: boolean;
  role: string | undefined;
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  const author = isMine
    ? t("staffMessages.thread.you")
    : t(role ? (ROLE_KEYS[role] ?? "staffMessages.roles.other") : "staffMessages.roles.other");
  const when = fmt.time(message.sentAt);
  const body = message.body ?? t("staffMessages.thread.attachment");
  return (
    <View className={cx("max-w-[85%] gap-1", isMine ? "items-end self-end" : "items-start self-start")}>
      {!isMine ? (
        <Text variant="caption1" color="muted" className="px-1">
          {author}
        </Text>
      ) : null}
      <View
        className={cx(
          "rounded-2xl border px-3.5 py-2.5",
          isMine ? "rounded-br-md border-tone-brand-border bg-tone-brand-bg" : "rounded-bl-md border-border bg-surface-secondary",
        )}
        accessible
        accessibilityLabel={t("staffMessages.thread.bubbleA11y", { author, time: when, body })}
      >
        <Text variant="body" selectable>
          {body}
        </Text>
      </View>
      <Text variant="caption2" color="muted" className="px-1" style={{ fontVariant: ["tabular-nums"] }}>
        {when}
      </Text>
    </View>
  );
}

export function ConversationScreen({
  tenantId,
  propertyId,
  conversationId,
}: StaffModuleProps & { conversationId: string | null }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { userId } = useWorkspace();
  const day = useStaffToday(propertyId);
  const fmt = useFormatters(day.tz);
  // Day keys are calendar dates: format them in UTC so the label never shifts a day.
  const dayFmt = useFormatters("UTC");
  const bottomPadding = useScreenBottomPadding("tabs");
  const scope = { tenantId, propertyId, userId };
  // A chat push for this open thread is not shown as a banner (it is on screen).
  useSuppressPushWhileViewing("conversation_id", conversationId, useIsFocused());
  const metaQ = useConversationMeta(scope, conversationId);
  const messagesQ = useConversationMessages(scope, conversationId);
  const meta = metaQ.data ?? null;
  const send = useSendChatMessage(meta, userId);
  const [body, setBody] = useState("");
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const instanceId = useId();
  // The opaque inline header sits above this screen: the keyboard avoider
  // measures its frame relative to its parent, so it is offset by the header.
  const headerHeight = useHeaderHeight();
  /** Follow the newest message only while the reader is at the bottom. */
  const isNearBottom = useRef(true);
  /** First and last message on screen, to tell a new message from an earlier page. */
  const shownEnds = useRef<{ oldest: string; newest: string } | null>(null);
  const scrollY = useRef(0);
  const contentHeight = useRef(0);
  const scrollToEnd = (animated: boolean) => scrollRef.current?.scrollToEnd({ animated });

  // Live delivery for this thread (unique topic per mount); closed in the
  // background, and resuming refetches what it may have missed.
  const isLiveActive = useRealtimeGate(() => {
    if (!isUuid(conversationId)) return;
    void qc.invalidateQueries({ queryKey: staffKey(tenantId, propertyId, "messages", "thread", conversationId) });
  });
  useEffect(() => {
    // Only a UUID ever reaches the realtime filter string (deep-link id, QA SEC-3).
    if (!isUuid(conversationId) || !isLiveActive) return;
    const threadKey = staffKey(tenantId, propertyId, "messages", "thread", conversationId);
    const channel = supabase
      .channel(`staff-chat-${conversationId}-${instanceId}-${nextChannelSuffix()}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` },
        () => void qc.invalidateQueries({ queryKey: threadKey }),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversationId, tenantId, propertyId, instanceId, isLiveActive, qc]);

  // Opening the thread, and every new message while it is open, marks it read (web).
  const newestId = messagesQ.data?.at(-1)?.id ?? null;
  useEffect(() => {
    if (!conversationId || !userId || !meta) return;
    const inboxKey = staffKey(tenantId, propertyId, "messages", "inbox");
    const unreadKey = staffKey(tenantId, propertyId, "messages", "unread-total");
    void markConversationRead(conversationId, userId).then(() =>
      Promise.all([qc.invalidateQueries({ queryKey: inboxKey }), qc.invalidateQueries({ queryKey: unreadKey })]),
    );
  }, [conversationId, userId, meta, newestId, qc, tenantId, propertyId]);

  if (!propertyId) return <StaffNoProperty />;

  const title = meta?.studentName?.trim() || t("staffMessages.parentFallback");
  const header = <Stack.Screen options={{ title: metaQ.isLoading ? t("staffMessages.thread.title") : title }} />;

  if (!conversationId || (!metaQ.isLoading && !metaQ.isError && !meta)) {
    return (
      <ScreenView>
        {header}
        <EmptyState icon={MessagesSquare} title={t("staffMessages.thread.notFound")} description={t("staffMessages.thread.notFoundBody")} />
      </ScreenView>
    );
  }

  const onSend = () => {
    if (send.isPending) return;
    const trimmed = body.trim();
    if (!trimmed) {
      haptics.warning();
      setError(t("staffMessages.errors.empty"));
      return;
    }
    setError(null);
    send.mutate(trimmed, {
      onSuccess: () => {
        haptics.success();
        setBody("");
      },
      onError: (e) => {
        haptics.error();
        setError(t(chatWriteErrorKey(e, "staffMessages.errors.sendFailed")));
      },
    });
  };

  const messages = messagesQ.data ?? [];
  // On content changes, scroll to the end only for the first load or when a
  // message arrived while the reader was already at the bottom (never while
  // they read older history, never for a new line typed in the composer).
  // Earlier messages added above keep the reader on the same message.
  const onContentSizeChange = (_width: number, height: number) => {
    const added = height - contentHeight.current;
    contentHeight.current = height;
    const oldestId = messages[0]?.id;
    const before = shownEnds.current;
    shownEnds.current = oldestId && newestId ? { oldest: oldestId, newest: newestId } : null;
    if (!oldestId || !newestId) return;
    if (!before) scrollToEnd(false);
    else if (before.newest !== newestId) {
      if (isNearBottom.current) scrollToEnd(true);
    } else if (before.oldest !== oldestId) {
      scrollRef.current?.scrollTo({ y: scrollY.current + added, animated: false });
    }
  };
  const groups = groupByDay(messages, (iso) => propertyDateKey(iso, day.tz));
  const isOpen = meta?.status === "OPEN";

  return (
    <ScreenView>
      {header}
      {/* One keyboard mechanism: the avoider (no ScrollView keyboard insets on top). */}
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={headerHeight}
      >
        <ScrollView
          ref={scrollRef}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={{ padding: 16, paddingBottom: bottomPadding, gap: 16 }}
          scrollEventThrottle={32}
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            scrollY.current = contentOffset.y;
            isNearBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 120;
          }}
          onContentSizeChange={onContentSizeChange}
          // The keyboard shrinking the viewport keeps the composer in view when at the bottom.
          onLayout={() => {
            if (isNearBottom.current) scrollToEnd(false);
          }}
          refreshControl={
            <ScreenRefreshControl
              refreshing={messagesQ.isRefetching && !messagesQ.isLoading}
              onRefresh={() => {
                void messagesQ.refetch();
                void metaQ.refetch();
              }}
            />
          }
        >
          {meta?.subject ? (
            <Text variant="footnote" color="muted" className="text-center">
              {meta.subject}
            </Text>
          ) : null}
          {messagesQ.isLoading || metaQ.isLoading ? (
            <View className="gap-3" accessibilityLabel={t("common.loading")}>
              <Skeleton className="h-14 w-3/4 rounded-2xl" />
              <Skeleton className="h-14 w-2/3 self-end rounded-2xl" />
              <Skeleton className="h-14 w-1/2 rounded-2xl" />
            </View>
          ) : (messagesQ.isError && !messagesQ.data) || metaQ.isError ? (
            <Banner
              tone="danger"
              icon={CircleAlert}
              description={t(chatErrorKey(messagesQ.error ?? metaQ.error, "staffMessages.errors.loadThread"))}
              action={{
                label: t("common.retry"),
                onPress: () => {
                  void messagesQ.refetch();
                  void metaQ.refetch();
                },
              }}
            />
          ) : messages.length === 0 ? (
            <EmptyState
              icon={MessagesSquare}
              title={t("staffMessages.thread.empty")}
              description={t("staffMessages.thread.emptyBody")}
              isCompact
            />
          ) : (
            <View className="gap-4" accessibilityRole="list">
              {messagesQ.hasNextPage ? (
                <Button
                  label={t(messagesQ.isFetchNextPageError ? "staffMessages.thread.loadEarlierFailed" : "staffMessages.thread.loadEarlier")}
                  variant="ghost"
                  size="sm"
                  className="self-center"
                  isLoading={messagesQ.isFetchingNextPage}
                  onPress={() => void messagesQ.fetchNextPage()}
                />
              ) : null}
              {groups.map((g) => (
                <View key={g.day} className="gap-3">
                  <Text variant="caption1" color="muted" className="text-center" accessibilityRole="header">
                    {g.day === day.today ? t("staffMessages.thread.today") : dayFmt.date(g.day)}
                  </Text>
                  {g.items.map((m) => (
                    <Bubble
                      key={m.id}
                      message={m}
                      isMine={m.senderUserId === userId}
                      role={meta?.roles.get(m.senderUserId)}
                      fmt={fmt}
                    />
                  ))}
                </View>
              ))}
            </View>
          )}

          {isOpen ? (
            <Card className="gap-2 p-4">
              <TextInputField
                label={t("staffMessages.thread.composerLabel")}
                placeholder={t("staffMessages.thread.placeholder")}
                value={body}
                onChangeText={(v) => {
                  setBody(v);
                  if (error) setError(null);
                }}
                errorMessage={error}
                maxLength={CHAT_MESSAGE_MAX}
                minLines={2}
                multiline
              />
              <View className="flex-row items-center justify-between gap-3">
                <Text variant="caption1" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
                  {`${body.length}/${CHAT_MESSAGE_MAX}`}
                </Text>
                <Button
                  label={t("staffMessages.thread.send")}
                  icon={Send}
                  size="md"
                  isLoading={send.isPending}
                  isDisabled={body.trim().length === 0 || !meta}
                  onPress={onSend}
                />
              </View>
            </Card>
          ) : meta ? (
            <Banner tone="neutral" description={t("staffMessages.thread.closed")} />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenView>
  );
}
