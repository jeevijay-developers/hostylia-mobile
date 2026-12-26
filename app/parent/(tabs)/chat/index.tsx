/**
 * Parent Chat tab (Phase 5; web /parent/messages = ParentMessagesScreen +
 * use-warden-chat.ts): the parent's chat with the hostel team (wardens)
 * about the SELECTED linked child. Rules live in `@/features/parent/chat`.
 *
 * - Open: B8 `open-parent-chat` on every visit (web opens on mount); while
 *   B8 is not deployed, an existing readable conversation (contract §5.2),
 *   else "Chat is not available yet" with the office number. No warden
 *   assigned (B8 `warden_count 0`) → web's "No warden yet" state.
 * - Thread: the newest 50 messages, older ones with "Load earlier messages"
 *   (web chat-thread.ts), by hostel day (Today / Yesterday / date on
 *   the property clock), runs from one sender grouped, author label from
 *   the participant role (profiles are self-only), times on the hostel
 *   clock, "Sent" / "Seen" under the parent's newest message (a staff
 *   participant's `last_read_at`).
 * - Live: realtime on this conversation (unique topic, cleanup) + the tab
 *   shell's channel + CHAT_MESSAGE notifications; pull to refresh.
 * - Read: opening the thread and each new message mark it read, only while
 *   the tab is on screen and the app is in the foreground.
 * - Composer: 1–4000 chars, one send at a time, never optimistic, a failed
 *   send keeps the text. ONE keyboard mechanism: the KeyboardAvoidingView
 *   around the thread (offset by the opaque header). The composer is pinned
 *   chrome under the scroll view (`ComposerBar`, glass, safe-area aware), so
 *   reading history never scrolls it away; the hint shows only while the
 *   thread is empty, the counter / send error sit under the field.
 * - Empty: an invitation to say hello with tap-to-fill suggestions.
 * - Links: `?conversationId=` (CHAT_MESSAGE) — the scope already switched
 *   child from `?child=`; without it the owner is looked up under RLS and
 *   the switch happens only to a linked child.
 * - No permission flag gates chat (web ParentPageFrame has none here).
 */
import { useQueryClient } from "@tanstack/react-query";
import { useIsFocused, useHeaderHeight } from "expo-router/react-navigation";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  CircleAlert,
  MessageCircleHeart,
  MessageCircleOff,
  Phone,
  ShieldCheck,
  UserRoundX,
  type LucideIcon,
} from "lucide-react-native";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Linking, Platform, ScrollView, View } from "react-native";

import {
  Banner,
  Button,
  Card,
  ChatBubble,
  ChatComposer,
  ChatDayDivider,
  ComposerBar,
  ChatReceipt,
  ChatSuggestion,
  ChatThreadSkeleton,
  EmptyState,
  IconWell,
  Reveal,
  ScreenRefreshControl,
  ScreenView,
  Text,
  TonePill,
  chatReceiptIcons,
  haptics,
  useNotify,
  useScreenBottomPadding,
} from "@/design";
import { ChildContextBar } from "@/features/parent/ChildContextBar";
import {
  activeStaffCount,
  newestMineId,
  parentChatErrorKey,
  staffSeenAt,
  toChatRows,
  useMarkParentChatRead,
  useParentChatMessages,
  useParentChatOpen,
  useParentChatThreadRealtime,
  useParentChatUnread,
  useParentConversationMeta,
  useSendParentChatMessage,
  useSwitchToConversationOwner,
  type ChatParticipant,
  type ParentChatMessage,
} from "@/features/parent/chat";
import { firstNameOf } from "@/features/parent/format";
import { isChatQueryKey } from "@/features/parent/keys";
import { ParentScopeGate } from "@/features/parent/ParentScopeGate";
import { useHostelContacts } from "@/features/parent/queries";
import { useSuppressPushWhileViewing } from "@/features/push/presentation";
import type { ParentScope } from "@/features/parent/scope";
import { groupByDay } from "@/features/staff/messages/model";
import { telHref } from "@/features/profile/model";
import { useFormatters } from "@/lib/format";
import type { ParentChild } from "@/lib/parent";
import { propertyDateKey, propertyToday, shiftDateKey, usePropertyTimezone } from "@/lib/property-time";
import { CHAT_MESSAGE_MAX } from "@/schemas/message";
import { useCSSColor } from "@/theme/use-theme-colors";

/** Show the character counter only near the limit. */
const COUNTER_FROM = CHAT_MESSAGE_MAX - 500;

const ROLE_KEYS: Readonly<Record<string, string>> = {
  WARDEN: "parentChat.roles.WARDEN",
  HOSTEL_ADMIN: "parentChat.roles.HOSTEL_ADMIN",
  SUPER_ADMIN: "parentChat.roles.HOSTEL_ADMIN",
  ACCOUNTANT: "parentChat.roles.ACCOUNTANT",
  PARENT: "parentChat.roles.PARENT",
};

export default function ParentChatScreen() {
  return (
    <ParentScopeGate skeleton={<ChatThreadSkeleton />}>
      {(child, scope) => <ParentChat key={child.student_id} child={child} scope={scope} />}
    </ParentScopeGate>
  );
}

/** A calm, card-framed state (no thread to show). */
function ChatStateCard({
  icon,
  tone,
  title,
  body,
  children,
}: {
  icon: LucideIcon;
  tone: "brand" | "neutral" | "warning" | "danger";
  title: string;
  body: string;
  children?: ReactNode;
}) {
  return (
    <Reveal index={1}>
      <Card className="items-center gap-3 py-8">
        <EmptyState icon={icon} tone={tone} title={title} description={body} isCompact />
        {children}
      </Card>
    </Reveal>
  );
}

/** "Call the hostel office" when a phone is readable (contract §5.2 B8 fallback). */
function CallOfficeButton({ child }: { child: ParentChild }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const contacts = useHostelContacts(child);
  const href = telHref(contacts.data?.office.phone);
  if (!href) {
    return contacts.isLoading ? null : (
      <Text variant="footnote" color="muted" className="px-6 text-center">
        {t("parentChat.noOfficePhone")}
      </Text>
    );
  }
  return (
    <Button
      label={t("parentChat.callOffice")}
      icon={Phone}
      variant="secondary"
      size="md"
      accessibilityHint={contacts.data?.office.phone ?? undefined}
      onPress={() => void Linking.openURL(href).catch(() => notify.error(t("parentContacts.callFailed")))}
    />
  );
}

function ParentChat({ child, scope }: { child: ParentChild; scope: ParentScope }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const router = useRouter();
  const userId = scope.userId;
  const firstName = firstNameOf(child.student_name) || child.student_name;
  const isFocused = useIsFocused();
  const headerHeight = useHeaderHeight();
  const bottomPadding = useScreenBottomPadding("tabs");
  const tzQ = usePropertyTimezone(child.property_id);
  const tz = tzQ.data ?? null;
  const fmt = useFormatters(tz);
  // Day keys are calendar dates: format them in UTC so the label never shifts a day.
  const dayFmt = useFormatters("UTC");
  const destructive = useCSSColor("destructive");

  const open = useParentChatOpen(child, userId);
  const state = open.data;
  const conversationId = state && (state.kind === "ready" || state.kind === "noWarden") ? state.conversationId : null;
  const threadId = state?.kind === "ready" ? state.conversationId : null;

  // Notification link to a conversation (sibling switch only to a linked child).
  const params = useLocalSearchParams<{ conversationId?: string }>();
  const linkConversation = typeof params.conversationId === "string" && params.conversationId ? params.conversationId : null;
  const isSwitching = useSwitchToConversationOwner({
    scope,
    child,
    conversationId: linkConversation,
    currentConversationId: conversationId,
  });
  useEffect(() => {
    // Once the link has been honoured (same thread, or the lookup finished), drop the param.
    if (!linkConversation || isSwitching || open.isLoading) return;
    router.setParams({ conversationId: undefined });
  }, [isSwitching, linkConversation, open.isLoading, router]);

  // The link is gone: re-resolve the linked children (the child drops out).
  const { refetch: refetchScope } = scope;
  useEffect(() => {
    if (state?.kind === "notLinked") refetchScope();
  }, [refetchScope, state?.kind]);

  const meta = useParentConversationMeta(child, threadId, isFocused);
  const messagesQ = useParentChatMessages(child, meta.data);
  useParentChatThreadRealtime(threadId);
  // A chat push for this open thread is not shown as a banner (it is on screen).
  useSuppressPushWhileViewing("conversation_id", threadId, isFocused);
  const messages = useMemo(() => messagesQ.data ?? [], [messagesQ.data]);
  const newest = messages.at(-1) ?? null;
  useMarkParentChatRead({
    conversationId: meta.data ? meta.data.id : null,
    userId,
    newestMessageId: newest?.id ?? (messagesQ.data ? "empty" : null),
    isOnScreen: isFocused && messagesQ.data !== undefined,
  });

  const unread = useParentChatUnread(scope);
  const siblingUnread = useMemo(() => {
    const byStudent = unread.data?.byStudent;
    if (!byStudent) return [];
    return scope.children
      .filter((c) => c.student_id !== child.student_id && (byStudent.get(c.student_id) ?? 0) > 0)
      .map((c) => ({ child: c, count: byStudent.get(c.student_id) ?? 0 }));
  }, [child.student_id, scope.children, unread.data?.byStudent]);

  const { send, isSending } = useSendParentChatMessage(meta.data, userId);
  const [draft, setDraft] = useState("");
  const [sendError, setSendError] = useState<string | null>(null);

  // Scrolling: follow the newest message only while the reader is at the bottom.
  const scrollRef = useRef<ScrollView>(null);
  const isNearBottom = useRef(true);
  /** First and last message on screen, to tell a new message from an earlier page. */
  const shownEnds = useRef<{ oldest: string; newest: string } | null>(null);
  const scrollY = useRef(0);
  const contentHeight = useRef(0);
  const scrollToEnd = (animated: boolean) => scrollRef.current?.scrollToEnd({ animated });

  // Bubbles that arrive after the first render fade in; the initial thread and earlier pages do not animate.
  const initialNewestAt = useRef<number | null>(null);
  if (initialNewestAt.current === null && messagesQ.isSuccess) {
    initialNewestAt.current = newest ? Date.parse(newest.sentAt) : 0;
  }

  // Only a pull shows the spinner (receipts poll and realtime refetch quietly).
  const [isRefreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    scope.refetch();
    void qc
      .invalidateQueries({ predicate: (q) => isChatQueryKey(q.queryKey) })
      .finally(() => setRefreshing(false));
  };

  const onSend = async () => {
    const text = draft.trim();
    if (!text || isSending) return;
    setSendError(null);
    try {
      await send(text);
      haptics.success();
      setDraft("");
      isNearBottom.current = true;
    } catch (e) {
      haptics.error();
      const key = parentChatErrorKey(e, "parentChat.errors.sendFailed");
      setSendError(t(key, { name: firstName }));
      // Access may have been revoked: re-resolve the link and the conversation.
      if (key === "parentChat.errors.notParticipant") {
        scope.refetch();
        void open.refetch();
      }
    }
  };

  const header = (
    <Reveal index={0}>
      <ChildContextBar
        child={child}
        scope={scope}
        trailing={<TonePill tone="brand" icon={ShieldCheck} size="sm" label={t("parentChat.privateLabel")} />}
        trailingAccessibilityLabel={t("parentChat.privateLabel")}
      />
    </Reveal>
  );

  const siblingBanners = siblingUnread.map(({ child: sibling, count }) => (
    <Reveal key={sibling.student_id} index={1}>
      <Banner
        tone="brand"
        icon={MessageCircleHeart}
        title={t("parentChat.siblingUnread", { count, name: firstNameOf(sibling.student_name) || sibling.student_name })}
        action={{
          label: t("parentChat.openSibling"),
          onPress: () => {
            haptics.selection();
            scope.selectChild(sibling.student_id);
          },
        }}
      />
    </Reveal>
  ));

  // ─── Body ─────────────────────────────────────────────────────────────────
  let body: ReactNode;
  if (open.isLoading || isSwitching) {
    body = <ChatThreadSkeleton />;
  } else if (!state) {
    // First open failed (a failed background refetch keeps the cached state).
    body = (
      <Banner
        tone="danger"
        icon={CircleAlert}
        title={t("parentChat.errors.openTitle")}
        description={t(parentChatErrorKey(open.error, "parentChat.errors.open"))}
        action={{ label: t("common.retry"), onPress: () => void open.refetch() }}
      />
    );
  } else if (state.kind === "notLinked") {
    body = (
      <ChatStateCard
        icon={UserRoundX}
        tone="neutral"
        title={t("parentChat.notLinkedTitle")}
        body={t("parentChat.notLinkedBody", { name: firstName })}
      />
    );
  } else if (state.kind === "unavailable") {
    body = (
      <ChatStateCard
        icon={MessageCircleOff}
        tone="neutral"
        title={t("parentChat.unavailableTitle")}
        body={t("parentChat.unavailableBody", { name: firstName })}
      >
        <CallOfficeButton child={child} />
      </ChatStateCard>
    );
  } else if (state.kind === "noWarden") {
    body = (
      <ChatStateCard
        icon={UserRoundX}
        tone="warning"
        title={t("parentChat.noWardenTitle")}
        body={t("parentChat.noWardenBody", { name: firstName })}
      >
        <CallOfficeButton child={child} />
      </ChatStateCard>
    );
  } else if (meta.isLoading || (messagesQ.isLoading && !!meta.data)) {
    body = <ChatThreadSkeleton />;
  } else if ((meta.isError && meta.data === undefined) || (messagesQ.isError && messagesQ.data === undefined)) {
    body = (
      <Banner
        tone="danger"
        icon={CircleAlert}
        description={t(parentChatErrorKey(meta.error ?? messagesQ.error, "parentChat.errors.loadThread"))}
        action={{
          label: t("common.retry"),
          onPress: () => {
            void meta.refetch();
            void messagesQ.refetch();
          },
        }}
      />
    );
  } else if (!meta.data) {
    // The conversation is not this child's (or no longer readable).
    body = (
      <ChatStateCard
        icon={MessageCircleOff}
        tone="neutral"
        title={t("parentChat.notFoundTitle")}
        body={t("parentChat.notFoundBody", { name: firstName })}
      />
    );
  } else {
    body = (
      <Thread
        messages={messages}
        participants={meta.data.participants}
        userId={userId}
        childName={firstName}
        tz={tz}
        fmtTime={fmt.time}
        fmtDay={dayFmt.date}
        initialNewestAt={initialNewestAt.current}
        onSuggestion={setDraft}
        earlier={
          messagesQ.hasNextPage ? (
            <Button
              label={t(messagesQ.isFetchNextPageError ? "parentChat.loadEarlierFailed" : "parentChat.loadEarlier")}
              variant="ghost"
              size="sm"
              className="self-center"
              isLoading={messagesQ.isFetchingNextPage}
              onPress={() => void messagesQ.fetchNextPage()}
            />
          ) : null
        }
      />
    );
  }

  const metaData = meta.data;
  const isOpenThread = state?.kind === "ready" && !!metaData && metaData.status === "OPEN" && messagesQ.data !== undefined;
  const staffCount = metaData ? activeStaffCount(metaData.participants) : 0;

  return (
    <ScreenView>
      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={headerHeight}
      >
        <ScrollView
          ref={scrollRef}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          // With the pinned bar the list ends above it; without one, clear the tab bar.
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingTop: 12,
            paddingBottom: isOpenThread ? 16 : bottomPadding,
            gap: 16,
          }}
          scrollEventThrottle={32}
          onScroll={(e) => {
            const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
            scrollY.current = contentOffset.y;
            isNearBottom.current = contentOffset.y + layoutMeasurement.height >= contentSize.height - 120;
          }}
          onContentSizeChange={(_width, height) => {
            const added = height - contentHeight.current;
            contentHeight.current = height;
            const oldest = messages[0];
            const before = shownEnds.current;
            shownEnds.current = oldest && newest ? { oldest: oldest.id, newest: newest.id } : null;
            if (!oldest || !newest) return;
            if (!before) scrollToEnd(false);
            else if (before.newest !== newest.id) {
              if (isNearBottom.current) scrollToEnd(true);
            } else if (before.oldest !== oldest.id) {
              // Earlier messages were added above: keep the reader on the same message.
              scrollRef.current?.scrollTo({ y: scrollY.current + added, animated: false });
            }
          }}
          // The keyboard shrinking the viewport keeps the newest message in view when at the bottom.
          onLayout={() => {
            if (isNearBottom.current) scrollToEnd(false);
          }}
          refreshControl={<ScreenRefreshControl refreshing={isRefreshing} onRefresh={onRefresh} />}
        >
          {header}
          {siblingBanners}
          {isOpenThread && staffCount === 0 ? (
            <Banner tone="warning" icon={UserRoundX} description={t("parentChat.noStaffYet")} />
          ) : null}
          {body}
          {state?.kind === "ready" && metaData && metaData.status !== "OPEN" ? (
            <Banner tone="neutral" description={t("parentChat.closed")} />
          ) : null}
        </ScrollView>
        {isOpenThread ? (
          // Pinned chrome: never scrolls away with the history.
          <ComposerBar>
            <ChatComposer
              value={draft}
              onChangeText={(v) => {
                setDraft(v);
                if (sendError) setSendError(null);
              }}
              onSend={() => void onSend()}
              isSending={isSending}
              placeholder={t("parentChat.placeholder", { name: firstName })}
              accessibilityLabel={t("parentChat.inputLabel", { name: firstName })}
              sendLabel={t("parentChat.send")}
              maxLength={CHAT_MESSAGE_MAX}
            />
            {sendError ? (
              <View className="flex-row items-center gap-2 px-2" accessibilityLiveRegion="polite">
                <CircleAlert size={14} color={destructive} strokeWidth={2.2} />
                <Text variant="footnote" color="destructive" className="flex-1">
                  {sendError}
                </Text>
              </View>
            ) : draft.length >= COUNTER_FROM ? (
              <Text variant="caption1" color="muted" className="px-2 text-right" style={{ fontVariant: ["tabular-nums"] }}>
                {`${draft.length}/${CHAT_MESSAGE_MAX}`}
              </Text>
            ) : messages.length === 0 ? (
              <Text variant="caption1" color="muted" className="px-2">
                {t("parentChat.composerHint")}
              </Text>
            ) : null}
          </ComposerBar>
        ) : null}
      </KeyboardAvoidingView>
    </ScreenView>
  );
}

function Thread({
  messages,
  participants,
  userId,
  childName,
  tz,
  fmtTime,
  fmtDay,
  initialNewestAt,
  onSuggestion,
  earlier,
}: {
  messages: readonly ParentChatMessage[];
  participants: readonly ChatParticipant[];
  userId: string | null;
  childName: string;
  tz: string | null;
  fmtTime: (v: string) => string;
  fmtDay: (v: string) => string;
  /** When the newest message of the first load was sent (ms): only later ones animate in. */
  initialNewestAt: number | null;
  onSuggestion: (text: string) => void;
  /** "Load earlier messages", when there are any. */
  earlier: ReactNode;
}) {
  const { t } = useTranslation();
  const roles = useMemo(() => new Map(participants.map((p) => [p.userId, p.role])), [participants]);
  const seenAt = staffSeenAt(participants, userId);
  const mineId = newestMineId(messages, userId);
  const today = propertyToday(tz);
  const yesterday = shiftDateKey(today, -1);
  const groups = groupByDay(messages, (iso) => propertyDateKey(iso, tz));

  if (messages.length === 0) {
    const suggestions = [
      t("parentChat.suggestions.hello", { name: childName }),
      t("parentChat.suggestions.wellbeing", { name: childName }),
      t("parentChat.suggestions.visit"),
    ];
    return (
      <Reveal index={1}>
        <Card className="items-center gap-4 py-8">
          <IconWell icon={MessageCircleHeart} tone="brand" size={64} shape="circle" />
          <View className="items-center gap-1.5 px-2">
            <Text variant="title3" className="text-center">
              {t("parentChat.emptyTitle")}
            </Text>
            <Text variant="subhead" color="muted" className="text-center">
              {t("parentChat.emptyBody", { name: childName })}
            </Text>
          </View>
          <View className="w-full gap-2" accessibilityRole="list" accessibilityLabel={t("parentChat.suggestions.label")}>
            <Text variant="footnote" color="muted" className="px-1">
              {t("parentChat.suggestions.label")}
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {suggestions.map((s) => (
                <ChatSuggestion
                  key={s}
                  label={s}
                  onPress={() => onSuggestion(s)}
                  accessibilityHint={t("parentChat.suggestions.hint")}
                />
              ))}
            </View>
          </View>
        </Card>
      </Reveal>
    );
  }

  const authorOf = (senderId: string) => {
    const role = roles.get(senderId);
    if (role === "STUDENT") return childName;
    return t(role ? (ROLE_KEYS[role] ?? "parentChat.roles.other") : "parentChat.roles.other");
  };

  return (
    <View accessibilityRole="list" accessibilityLabel={t("parentChat.historyLabel", { name: childName })}>
      {earlier}
      {groups.map((g) => (
        <View key={g.day} className="gap-0.5 pb-2">
          <ChatDayDivider
            label={g.day === today ? t("parentChat.today") : g.day === yesterday ? t("parentChat.yesterday") : fmtDay(g.day)}
          />
          {toChatRows(g.items, userId).map((row) => {
            const m = row.message;
            const time = fmtTime(m.sentAt);
            if (m.messageType === "SYSTEM") {
              return (
                <Text key={m.id} variant="caption1" color="muted" className="py-2 text-center">
                  {m.body ?? ""}
                </Text>
              );
            }
            const text = m.body ?? t("parentChat.attachment");
            const author = row.isMine ? t("parentChat.you") : authorOf(m.senderUserId);
            const isSeen = row.isMine && seenAt !== null && seenAt >= new Date(m.sentAt).getTime();
            const showReceipt = row.isMine && m.id === mineId;
            return (
              <ChatBubble
                key={m.id}
                body={text}
                isMine={row.isMine}
                author={author}
                time={row.isRunEnd || showReceipt ? time : undefined}
                isRunStart={row.isRunStart}
                isRunEnd={row.isRunEnd || showReceipt}
                isNew={initialNewestAt !== null && Date.parse(m.sentAt) > initialNewestAt}
                footer={
                  showReceipt ? (
                    <ChatReceipt
                      tone={isSeen ? "brand" : "neutral"}
                      icon={isSeen ? chatReceiptIcons.seen : chatReceiptIcons.sent}
                      label={isSeen ? t("parentChat.seen") : t("parentChat.sent")}
                    />
                  ) : undefined
                }
                accessibilityLabel={
                  showReceipt
                    ? t("parentChat.bubbleA11yReceipt", {
                        author,
                        time,
                        body: text,
                        receipt: isSeen ? t("parentChat.seen") : t("parentChat.sent"),
                      })
                    : t("parentChat.bubbleA11y", { author, time, body: text })
                }
              />
            );
          })}
        </View>
      ))}
    </View>
  );
}
