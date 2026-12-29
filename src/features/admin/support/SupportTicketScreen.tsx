/**
 * One support ticket (web /admin/support/$id), pushed from the Support list or
 * a SUPPORT_TICKET_RESOLVED notification (`?id=`):
 *
 * - Subject, reference, raised / updated times, status · priority · category
 *   pills (tone + icon + text).
 * - RESOLVED: "Support marked this as fixed" with Close ticket
 *   (`fn_close_own_support_ticket`, confirmed first) — or reply if it is not.
 * - Description, and the resolution card once resolved or closed.
 * - Conversation, oldest first: mine on the right; "Hostylia support" (or a
 *   colleague's name with B18) on the left; attachments open through a 60 s
 *   signed link in the in-app browser.
 * - Composer until CLOSED: 1–5000 characters, an optional screenshot (system
 *   photo picker, compressed on the device). B18 reply RPC when deployed,
 *   else the contract's direct-insert fallback. Never optimistic; a failed
 *   send keeps the text; a failed attachment after a saved reply is reported
 *   separately and the picture stays for the next reply.
 * - Opening the ticket dismisses its notifications (web marks them read).
 * - Polled every 30 s while open; pull to refresh.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { useHeaderHeight } from "expo-router/react-navigation";
import * as WebBrowser from "expo-web-browser";
import {
  CircleAlert,
  CircleCheck,
  ChevronsUp,
  FileText,
  ImagePlus,
  LifeBuoy,
  MessagesSquare,
  Paperclip,
  Send,
  X,
} from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, View } from "react-native";

import {
  appAlert,
  Banner,
  Button,
  Card,
  cx,
  EmptyState,
  haptics,
  IconButton,
  IconWell,
  KeyValueRow,
  ScreenRefreshControl,
  ScreenView,
  SectionHeader,
  Skeleton,
  Text,
  TextInputField,
  useNotify,
  useScreenBottomPadding,
} from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { pickPhotos, type PickedPhoto } from "@/features/complaints/photos";
import { afterNotificationsDismissed } from "@/lib/notifications";
import { useFormatters, type Formatters } from "@/lib/format";
import { SUPPORT_MESSAGE_MAX, supportReplySchema } from "@/schemas/support-ticket";
import { useCSSColor } from "@/theme/use-theme-colors";

import { SupportCategoryPill, SupportPriorityPill, SupportStatusPill } from "./components/SupportBits";
import { canCloseTicket, canReplyToTicket, supportErrorCode, ticketReference, type SupportAttachment, type SupportMessage } from "./model";
import {
  dismissTicketNotifications,
  supportAttachmentUrl,
  useCloseSupportTicket,
  useSendSupportReply,
} from "./mutations";
import { supportReadErrorKey, useSupportAttachments, useSupportThread, useSupportTicket } from "./queries";

/** Messages mounted at once (latest first window); "Show earlier" adds another window. */
const THREAD_WINDOW = 30;

function errorText(e: unknown, t: (k: string) => string, fallback: string): string {
  const code = supportErrorCode(e);
  return code === "generic" ? t(fallback) : t(`support.errors.${code}`);
}

function Bubble({
  message,
  attachments,
  fmt,
  onOpenAttachment,
}: {
  message: SupportMessage;
  attachments: readonly SupportAttachment[];
  fmt: Formatters;
  onOpenAttachment: (a: SupportAttachment) => void;
}) {
  const { t } = useTranslation();
  const primary = useCSSColor("primary");
  const isMine = message.author === "self";
  const author = isMine
    ? t("support.thread.you")
    : message.author === "colleague"
      ? (message.authorName ?? t("support.thread.colleague"))
      : t("support.thread.support");
  const when = fmt.dateTime(message.createdAt);
  return (
    <View className={cx("max-w-[88%] gap-1", isMine ? "items-end self-end" : "items-start self-start")}>
      <Text variant="caption1" color="muted" className="px-1">
        {`${author} · ${when}`}
      </Text>
      <View
        className={cx(
          "gap-2 rounded-2xl border px-3.5 py-2.5",
          isMine ? "rounded-br-md border-tone-brand-border bg-tone-brand-bg" : "rounded-bl-md border-border bg-surface-secondary",
        )}
      >
        <Text variant="body" selectable accessibilityLabel={t("support.thread.bubbleA11y", { author, time: when, body: message.message })}>
          {message.message}
        </Text>
        {attachments.map((a) => (
          <Pressable
            key={a.id}
            onPress={() => onOpenAttachment(a)}
            accessibilityRole="link"
            accessibilityLabel={t("support.thread.openAttachment", { name: a.fileName })}
            hitSlop={6}
            className="flex-row items-center gap-1.5 active:opacity-60"
            style={{ minHeight: 44 }}
          >
            <Paperclip size={14} color={primary} />
            <Text variant="footnote" color="primary" className="font-semibold" numberOfLines={1}>
              {a.fileName}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function SupportTicketScreen({ tenantId, ticketId }: { tenantId: string | null; ticketId: string | null }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const notify = useNotify();
  const { userId } = useWorkspace();
  const fmt = useFormatters();
  const muted = useCSSColor("mutedForeground");
  const headerHeight = useHeaderHeight();
  const bottomPadding = useScreenBottomPadding("tabs");
  const scrollRef = useRef<ScrollView>(null);

  const ticketQ = useSupportTicket(tenantId, ticketId);
  const threadQ = useSupportThread(tenantId, ticketId, userId);
  const ticket = ticketQ.data ?? null;
  const messages = useMemo(() => threadQ.data ?? [], [threadQ.data]);
  const messageIds = useMemo(() => messages.map((m) => m.id), [messages]);
  // The thread (up to SUPPORT_THREAD_LIMIT) renders in a ScrollView with the
  // reply composer, so only the latest window mounts; "Show earlier" grows it.
  const [visibleCount, setVisibleCount] = useState(THREAD_WINDOW);
  const hiddenCount = Math.max(0, messages.length - visibleCount);
  const visibleMessages = useMemo(() => (hiddenCount > 0 ? messages.slice(hiddenCount) : messages), [messages, hiddenCount]);
  const attachmentsQ = useSupportAttachments(tenantId, ticketId, messageIds);
  const send = useSendSupportReply(ticket, userId);
  const close = useCloseSupportTicket();

  const [reply, setReply] = useState("");
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [isPicking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  // Opening the ticket dismisses its notifications (web markNotificationRead), best effort.
  useEffect(() => {
    if (!ticketId || !userId || !ticket) return;
    void dismissTicketNotifications(ticketId, userId).then((changed) => {
      // Every notifications key, not just the inbox: the icon badge too.
      if (changed) afterNotificationsDismissed(qc);
    });
  }, [ticketId, userId, ticket, qc]);

  const header = <Stack.Screen options={{ title: ticket ? ticketReference(ticket.id) : t("support.ticket.title") }} />;

  if (ticketQ.isLoading) {
    return (
      <ScreenView>
        {header}
        <View className="gap-3 p-4" accessible accessibilityLabel={t("common.loading")}>
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-24 w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
        </View>
      </ScreenView>
    );
  }
  if (ticketQ.isError || !ticket) {
    return (
      <ScreenView>
        {header}
        <EmptyState
          icon={ticketQ.isError ? CircleAlert : LifeBuoy}
          tone={ticketQ.isError ? "danger" : "neutral"}
          title={ticketQ.isError ? t(supportReadErrorKey(ticketQ.error, "support.errors.ticket")) : t("support.ticket.notFound")}
          description={ticketQ.isError ? undefined : t("support.ticket.notFoundBody")}
          action={ticketQ.isError ? { label: t("common.retry"), onPress: () => void ticketQ.refetch() } : undefined}
        />
      </ScreenView>
    );
  }

  const attachments = attachmentsQ.data ?? [];
  const isOpenForReply = canReplyToTicket(ticket.status);
  const isResolvedOrClosed = ticket.status === "RESOLVED" || ticket.status === "CLOSED";

  const openAttachment = (a: SupportAttachment) => {
    void supportAttachmentUrl(a.bucket, a.path)
      .then((url) => WebBrowser.openBrowserAsync(url))
      .catch(() => notify.error(t("support.thread.attachmentFailed")));
  };

  const choosePhoto = async () => {
    if (isPicking) return;
    setPicking(true);
    try {
      const result = await pickPhotos(1);
      const picked = result.photos[0];
      if (picked) setPhoto(picked);
      else if (result.tooLarge > 0) notify.error(t("support.reply.photoTooLarge"));
      else if (result.failed > 0) notify.error(t("support.reply.photoFailed"));
    } catch {
      notify.error(t("support.reply.photoFailed"));
    } finally {
      setPicking(false);
    }
  };

  const onSend = () => {
    if (send.isPending) return;
    const parsed = supportReplySchema.safeParse({ ticket_id: ticket.id, message: reply });
    if (!parsed.success) {
      haptics.warning();
      setError(t(parsed.error.issues[0]?.message ?? "support.reply.errors.empty"));
      return;
    }
    setError(null);
    send.mutate(
      { message: parsed.data.message, photo },
      {
        onSuccess: ({ attachmentFailed }) => {
          setReply("");
          if (attachmentFailed) {
            notify.warning(t("support.reply.sentNoAttachment"), t("support.reply.sentNoAttachmentBody"));
          } else {
            setPhoto(null);
            notify.success(t("support.reply.sent"));
          }
          requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: false }));
        },
        onError: (e) => {
          haptics.error();
          setError(errorText(e, t, "support.reply.failed"));
        },
      },
    );
  };

  const onClose = () => {
    appAlert(t("support.close.title"), t("support.close.body"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("support.close.confirm"),
        onPress: () =>
          close.mutate(ticket.id, {
            onSuccess: () => notify.success(t("support.close.done")),
            onError: (e) => notify.error(errorText(e, t, "support.close.failed")),
          }),
      },
    ]);
  };

  return (
    <ScreenView>
      {header}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : "height"} keyboardVerticalOffset={headerHeight}>
        <ScrollView
          ref={scrollRef}
          contentInsetAdjustmentBehavior="automatic"
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={{ padding: 16, paddingBottom: bottomPadding, gap: 16 }}
          refreshControl={
            <ScreenRefreshControl
              refreshing={isPullRefreshing}
              onRefresh={() => {
                setPullRefreshing(true);
                void Promise.allSettled([ticketQ.refetch(), threadQ.refetch(), attachmentsQ.refetch()]).finally(() =>
                  setPullRefreshing(false),
                );
              }}
            />
          }
        >
          <Card className="gap-3">
            <View className="flex-row items-start gap-3">
              <IconWell icon={LifeBuoy} tone="brand" size={40} />
              <View className="min-w-0 flex-1 gap-0.5">
                <Text variant="title3" accessibilityRole="header" selectable>
                  {ticket.subject}
                </Text>
                <Text variant="footnote" color="muted">
                  {t("support.ticket.raised", { ref: ticketReference(ticket.id), date: fmt.dateTime(ticket.created_at) })}
                </Text>
              </View>
            </View>
            <View className="flex-row flex-wrap gap-2">
              <SupportStatusPill status={ticket.status} size="md" />
              <SupportPriorityPill priority={ticket.priority} size="md" />
              <SupportCategoryPill category={ticket.category} size="md" />
            </View>
            <Text variant="caption1" color="muted">
              {t("support.ticket.updated", { date: fmt.dateTime(ticket.updated_at) })}
            </Text>
          </Card>

          {canCloseTicket(ticket.status) ? (
            <Banner
              tone="success"
              icon={CircleCheck}
              title={t("support.ticket.resolvedTitle")}
              description={t("support.ticket.resolvedBody")}
              action={{ label: t("support.close.action"), onPress: onClose, accessibilityHint: t("support.close.hint") }}
            />
          ) : null}

          <Card className="gap-2">
            <View className="flex-row items-center gap-2">
              <FileText size={18} color={muted} />
              <Text variant="headline" accessibilityRole="header">
                {t("support.ticket.description")}
              </Text>
            </View>
            <Text variant="body" selectable>
              {ticket.description}
            </Text>
          </Card>

          {isResolvedOrClosed ? (
            <Card padded={false}>
              <View className="px-4 pb-1 pt-4">
                <Text variant="headline" accessibilityRole="header">
                  {t("support.ticket.resolution")}
                </Text>
              </View>
              <KeyValueRow label={t("support.ticket.resolvedBy")} value={ticket.resolved_by ? t("support.thread.support") : "—"} />
              <KeyValueRow
                label={t("support.ticket.resolvedAt")}
                value={ticket.resolved_at ? fmt.dateTime(ticket.resolved_at) : "—"}
                hasDivider
              />
              {ticket.closed_at ? (
                <KeyValueRow label={t("support.ticket.closedAt")} value={fmt.dateTime(ticket.closed_at)} hasDivider />
              ) : null}
              <KeyValueRow
                label={t("support.ticket.resolutionNote")}
                value={ticket.resolution_note?.trim() || t("support.ticket.noNote")}
                layout="stacked"
                hasDivider
              />
            </Card>
          ) : null}

          <SectionHeader
            title={t("support.thread.title")}
            subtitle={threadQ.data ? t("support.thread.count", { count: messages.length, value: fmt.count(messages.length) }) : undefined}
          />
          {threadQ.isLoading ? (
            <View className="gap-3" accessible accessibilityLabel={t("common.loading")}>
              <Skeleton className="h-16 w-3/4 rounded-2xl" />
              <Skeleton className="h-16 w-2/3 self-end rounded-2xl" />
            </View>
          ) : threadQ.isError ? (
            <Banner
              tone="danger"
              icon={CircleAlert}
              description={t(supportReadErrorKey(threadQ.error, "support.errors.thread"))}
              action={{ label: t("common.retry"), onPress: () => void threadQ.refetch() }}
            />
          ) : messages.length === 0 ? (
            <EmptyState icon={MessagesSquare} title={t("support.thread.empty")} description={t("support.thread.emptyBody")} isCompact />
          ) : (
            <View className="gap-4" accessibilityRole="list">
              {hiddenCount > 0 ? (
                <Button
                  label={t("support.thread.showEarlier", { count: Math.min(hiddenCount, THREAD_WINDOW), value: fmt.count(Math.min(hiddenCount, THREAD_WINDOW)) })}
                  icon={ChevronsUp}
                  variant="secondary"
                  size="sm"
                  onPress={() => setVisibleCount((n) => n + THREAD_WINDOW)}
                  accessibilityHint={t("support.thread.showEarlierHint", { count: hiddenCount, value: fmt.count(hiddenCount) })}
                />
              ) : null}
              {visibleMessages.map((m) => (
                <Bubble
                  key={m.id}
                  message={m}
                  attachments={attachments.filter((a) => a.messageId === m.id)}
                  fmt={fmt}
                  onOpenAttachment={openAttachment}
                />
              ))}
            </View>
          )}
          {attachmentsQ.isError ? (
            <Banner
              tone="warning"
              description={t("support.errors.attachments")}
              action={{ label: t("common.retry"), onPress: () => void attachmentsQ.refetch() }}
            />
          ) : null}

          {isOpenForReply ? (
            <Card className="gap-3 p-4">
              <TextInputField
                label={t("support.reply.label")}
                placeholder={t("support.reply.placeholder")}
                value={reply}
                onChangeText={(v) => {
                  setReply(v);
                  if (error) setError(null);
                }}
                errorMessage={error}
                maxLength={SUPPORT_MESSAGE_MAX}
                minLines={3}
                multiline
                isDisabled={send.isPending}
              />
              {photo ? (
                <View className="flex-row items-center gap-2 rounded-xl border border-border bg-surface-secondary px-3 py-1">
                  <Paperclip size={16} color={muted} />
                  <Text variant="footnote" className="min-w-0 flex-1" numberOfLines={1}>
                    {photo.name}
                  </Text>
                  <IconButton
                    icon={X}
                    variant="ghost"
                    accessibilityLabel={t("support.reply.removePhoto")}
                    isDisabled={send.isPending}
                    onPress={() => setPhoto(null)}
                  />
                </View>
              ) : null}
              <View className="flex-row flex-wrap items-center justify-between gap-3">
                <Button
                  label={photo ? t("support.reply.changePhoto") : t("support.reply.attach")}
                  icon={ImagePlus}
                  variant="secondary"
                  size="md"
                  isLoading={isPicking}
                  isDisabled={send.isPending}
                  onPress={() => void choosePhoto()}
                />
                <Button
                  label={t("support.reply.send")}
                  icon={Send}
                  size="md"
                  isLoading={send.isPending}
                  isDisabled={reply.trim().length === 0}
                  onPress={onSend}
                />
              </View>
              <Text variant="caption1" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
                {`${reply.length}/${SUPPORT_MESSAGE_MAX}`}
              </Text>
            </Card>
          ) : (
            <Banner tone="neutral" icon={CircleCheck} description={t("support.ticket.closedNote")} />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenView>
  );
}
