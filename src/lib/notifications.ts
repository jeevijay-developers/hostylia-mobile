/**
 * In-app notifications (the `notifications` table, IN_APP channel), PORT of
 * web hostylia-residence-hub src/lib/notifications.ts with workspace-scoped
 * query keys (V2-PLAN §3: `[tenantId, propertyId?, domain, …]`).
 *
 * Semantics match the web bell:
 * - The inbox lists UNREAD notifications only; reading one dismisses it
 *   (stamped read, then deleted under RLS "notifications recipient dismiss").
 * - A realtime channel on the caller's rows keeps the inbox and every header
 *   bell badge fresh. `useNotificationsRealtime()` is mounted by each role
 *   shell (the tab layout) and by the inbox; all mounts share ONE channel per
 *   session (the RT1 private broadcast topic once deployed). The bells only
 *   read the cache.
 *
 * Mobile scopes the inbox to the ACTIVE workspace's tenant, so a user with two
 * hostels never sees (or deep-links into) the other hostel's alerts from here.
 * RLS still limits rows to the caller's own.
 */
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useQuery, useQueryClient, type QueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect } from "react";
import { z } from "zod";

import { useWorkspace } from "@/features/auth/use-workspace";
import {
  isAttendanceQueryKey,
  isLeaveEvent,
  isLeaveQueryKey,
  isMoveOutEvent,
  isMoveOutQueryKey,
} from "@/features/attendance/keys";
import { isComplaintEvent, isComplaintQueryKey } from "@/features/complaints/keys";
import { isFeesEvent, isFeesQueryKey } from "@/features/fees/keys";
import { isNoticeEvent, isNoticesQueryKey } from "@/features/notices/keys";
import {
  isAnyGatePassKey,
  isChatEvent,
  isChatLiveQueryKey,
  isGateActivityEvent,
  isGateEventsQueryKey,
} from "@/features/parent/keys";
import { invalidateStaffDomains } from "@/features/staff/keys";
import { useRealtimeGate } from "@/lib/app-active";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { isKycQueryKey } from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";

export interface AppNotificationRow {
  id: string;
  tenant_id: string;
  property_id: string | null;
  recipient_user_id: string | null;
  event_type: string;
  channel: string;
  template_key: string;
  payload: Record<string, unknown> | null;
  status: string;
  read_at: string | null;
  created_at: string;
}

/** Second key segment of every notifications query (`[tenant, "notifications", …]`). */
export const NOTIFICATIONS_DOMAIN = "notifications";

/**
 * Query keys: `[tenantId, "notifications", "inbox", userId]`. Notifications
 * belong to the user, not a property, so the optional property segment is
 * left out; an admin property switch keeps them (see admin-property.tsx).
 */
export const notificationKeys = {
  inbox: (tenantId: string | null, userId: string | null) =>
    [tenantId ?? "-", NOTIFICATIONS_DOMAIN, "inbox", userId ?? "-"] as const,
  unreadCount: (tenantId: string | null, userId: string | null) =>
    [tenantId ?? "-", NOTIFICATIONS_DOMAIN, "unread-count", userId ?? "-"] as const,
};

/** True for any notifications query, whatever the tenant. */
export function isNotificationsKey(key: QueryKey): boolean {
  return key[1] === NOTIFICATIONS_DOMAIN;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

const NOTIFICATION_COLUMNS =
  "id, tenant_id, property_id, recipient_user_id, event_type, channel, template_key, payload, status, read_at, created_at";

async function fetchMyNotifications(
  tenantId: string | null,
  userId: string,
): Promise<AppNotificationRow[]> {
  let query = supabase
    .from("notifications")
    .select(NOTIFICATION_COLUMNS)
    .eq("recipient_user_id", userId)
    .eq("channel", "IN_APP")
    // Read notifications are dismissed (deleted); the inbox lists unread only (web parity).
    .is("read_at", null)
    .order("created_at", { ascending: false })
    .limit(50);
  if (tenantId) query = query.eq("tenant_id", tenantId);
  const { data, error } = await query;
  if (error) throw error;
  return (data ?? []).map((row) => ({ ...row, payload: asRecord(row.payload) }));
}

/** The inbox key for the active workspace (tenant) and the signed-in user. */
export function useNotificationsKey() {
  const { tenantId, userId } = useWorkspace();
  return { key: notificationKeys.inbox(tenantId, userId), tenantId, userId };
}

/**
 * The inbox query for (tenant, user), shared by the bells, the inbox and the
 * app icon badge (src/features/push), so every reader observes one cache entry.
 */
export function notificationsInboxQuery(tenantId: string | null, userId: string | null) {
  return {
    queryKey: notificationKeys.inbox(tenantId, userId),
    queryFn: (): Promise<AppNotificationRow[]> =>
      userId ? fetchMyNotifications(tenantId, userId) : Promise.resolve([]),
  };
}

/** Same cap as push-dispatch's payload badge (`fn_push_dispatch_payloads.unread_count`). */
export const BADGE_COUNT_CAP = 100;

/**
 * The app icon badge: the caller's unread IN_APP rows in `tenantId`, counted
 * on the server (`count: "exact", head: true`, no 50-row list cap) and capped
 * like push-dispatch's payload badge, so the foreground value (set by the
 * app) and the background value (set by iOS from the push) are the same
 * number. RLS applies the same readability rule as the push worker.
 */
export function notificationsUnreadCountQuery(tenantId: string | null, userId: string | null) {
  return {
    queryKey: notificationKeys.unreadCount(tenantId, userId),
    queryFn: async (): Promise<number> => {
      if (!userId || !tenantId) return 0;
      const { count, error } = await supabase
        .from("notifications")
        .select("id", { count: "exact", head: true })
        .eq("recipient_user_id", userId)
        .eq("tenant_id", tenantId)
        .eq("channel", "IN_APP")
        .is("read_at", null);
      if (error) throw error;
      return Math.min(count ?? 0, BADGE_COUNT_CAP);
    },
  };
}

function useNotificationsQuery<T = AppNotificationRow[]>(
  select: (rows: AppNotificationRow[]) => T,
) {
  const { tenantId, userId } = useNotificationsKey();
  return useQuery({
    ...notificationsInboxQuery(tenantId, userId),
    enabled: !!userId,
    select,
  });
}

const allRows = (rows: AppNotificationRow[]) => rows;
/** Unread rows in an inbox result (the bell badge count). */
export const unreadNotificationCount = (rows: AppNotificationRow[]) =>
  rows.filter((row) => !row.read_at).length;
const unreadCount = unreadNotificationCount;

/**
 * One of the caller's notifications by id (RLS "notifications recipient
 * read"), or null when it is gone (dismissed) or not readable. A push carries
 * only ids (contract §1.4); the row has the full payload (numbers, names) the
 * routing table also uses.
 */
export async function fetchNotificationById(id: string): Promise<AppNotificationRow | null> {
  const { data, error } = await supabase
    .from("notifications")
    .select(NOTIFICATION_COLUMNS)
    .eq("id", id)
    .maybeSingle();
  if (error || !data) return null;
  return { ...data, payload: asRecord(data.payload) };
}

/**
 * Refreshes what a notification of `eventType` changes: the inbox and every
 * bell badge, plus the domain queries whose tables are not in the realtime
 * publication. Shared by the realtime channel and the push listener
 * (src/features/push), so a foreground push and a realtime insert refresh the
 * same screens. `null` refreshes the notifications only.
 */
export function invalidateForNotificationEvent(qc: QueryClient, eventType: string | null): void {
  void qc.invalidateQueries({ predicate: (q) => isNotificationsKey(q.queryKey) });
  invalidateNotificationEventDomains(qc, eventType);
}

/**
 * After a local dismiss (read / delete): refreshes every notifications query
 * of the user — the inbox, the bells AND the app icon badge
 * (`notificationKeys.unreadCount`, PushBindings). Every dismiss path calls
 * this rather than invalidating only the inbox key: the fallback channel
 * (until RT1) delivers INSERTs only, so nothing else refreshes the badge.
 */
export function afterNotificationsDismissed(qc: QueryClient): void {
  void qc.invalidateQueries({ predicate: (q) => isNotificationsKey(q.queryKey) });
}

/** The domain part of invalidateForNotificationEvent (everything but the inbox). */
function invalidateNotificationEventDomains(qc: QueryClient, eventType: string | null): void {
  // A KYC decision (KYC_APPROVED / KYC_REJECTED) changes the student's
  // gate; `documents` is not in the realtime publication, so refetch here.
  if (eventType?.startsWith("KYC_")) {
    void qc.invalidateQueries({ predicate: (q) => isKycQueryKey(q.queryKey) });
  }
  // Refund decisions, receipts and fee reminders: `refunds` and
  // `payments` are not in the realtime publication either.
  if (eventType && isFeesEvent(eventType)) {
    void qc.invalidateQueries({ predicate: (q) => isFeesQueryKey(q.queryKey) });
  }
  // Staff refund queue / detail / count (admin Approvals → Refunds):
  // REFUND_PENDING_APPROVAL and the decision / payout outcomes.
  if (eventType?.startsWith("REFUND_")) {
    void invalidateStaffDomains(qc, ["refunds"]);
  }
  // Support resolved / replied (admin): support tables are not in the
  // realtime publication, so the notification refreshes the list,
  // counts, ticket and thread.
  if (eventType?.startsWith("SUPPORT_TICKET_")) {
    void invalidateStaffDomains(qc, ["support"]);
  }
  // Leave decisions: `leave_requests` is not in the realtime publication,
  // and an approval rewrites the attendance days to ON_LEAVE.
  if (eventType && isLeaveEvent(eventType)) {
    void qc.invalidateQueries({ predicate: (q) => isLeaveQueryKey(q.queryKey) });
    void qc.invalidateQueries({ predicate: (q) => isAttendanceQueryKey(q.queryKey) });
  }
  // Staff replies / resolution: `complaint_comments` is not in the
  // realtime publication, so the COMPLAINT_* notification refreshes the
  // complaint, its conversation and its timeline.
  if (eventType && isComplaintEvent(eventType)) {
    void qc.invalidateQueries({ predicate: (q) => isComplaintQueryKey(q.queryKey) });
  }
  // Parent in/out card (B1 GATE_EVENT / LATE_ENTRY / GATE_PASS_*): the
  // per-child realtime channel only runs while Home is mounted. The same
  // "gate-passes" domain match refreshes the staff approvals list, so an
  // admin's GATE_PASS_ESCALATED / fallback GATE_PASS_REQUESTED (B23) shows
  // the pass even when the Gate screen's own channel is not mounted.
  if (eventType && isGateActivityEvent(eventType)) {
    void qc.invalidateQueries({
      predicate: (q) => isGateEventsQueryKey(q.queryKey) || isAnyGatePassKey(q.queryKey),
    });
  }
  // Parent chat (B8 CHAT_MESSAGE): the thread, its read receipts and the
  // unread badge, even when the Chat tab's own channel is not mounted.
  // Staff chat keys are refreshed by the staff shell channel (messages).
  if (eventType && isChatEvent(eventType)) {
    void qc.invalidateQueries({ predicate: (q) => isChatLiveQueryKey(q.queryKey) });
  }
  // A notice went out (the `notices` channel usually got there first).
  if (eventType && isNoticeEvent(eventType)) {
    void qc.invalidateQueries({ predicate: (q) => isNoticesQueryKey(q.queryKey) });
  }
  // Move-out notice / completion: `allocations` is not in realtime either.
  if (eventType && isMoveOutEvent(eventType)) {
    void qc.invalidateQueries({ predicate: (q) => isMoveOutQueryKey(q.queryKey) });
    void qc.invalidateQueries({ queryKey: ["student-self"] });
  }
}

// ─── Realtime ───────────────────────────────────────────────────────────────

/**
 * RT1 inbox broadcast (web migration 20261208093000_notifications_broadcast.sql,
 * same contract as web src/schemas/notification-broadcast.ts): private
 * Realtime topic `user:<auth.uid()>`, event `notification`, ids only. It is a
 * "something changed" hint: everything shown is re-read through RLS, so a
 * message that does not parse still refreshes the inbox.
 */
export const NOTIFICATION_BROADCAST_EVENT = "notification";
export const notificationBroadcastTopic = (userId: string) => `user:${userId}`;

const notificationBroadcastSchema = z.object({
  id: z.string().uuid(),
  event_type: z.string(),
  // UPDATE = read_at changed (read / dismissed on another device).
  op: z.enum(["INSERT", "UPDATE"]),
  complaint_id: z.string().uuid().optional(),
});

/** A burst (a notice fan-out, "mark all read" elsewhere) refreshes once. */
const INBOX_REFRESH_DEBOUNCE_MS = 300;
/** A released channel stays up this long, so a remount / screen switch reuses it. */
const INBOX_RELEASE_DELAY_MS = 1_500;

const pendingEventTypes = new Set<string>();
let inboxRefreshTimer: ReturnType<typeof setTimeout> | null = null;

/** Debounced invalidateForNotificationEvent: the inbox once, each event's domains once. */
function scheduleInboxRefresh(qc: QueryClient, eventType: string | null): void {
  if (eventType) pendingEventTypes.add(eventType);
  if (inboxRefreshTimer) return;
  inboxRefreshTimer = setTimeout(() => {
    inboxRefreshTimer = null;
    const types = [...pendingEventTypes];
    pendingEventTypes.clear();
    void qc.invalidateQueries({ predicate: (q) => isNotificationsKey(q.queryKey) });
    for (const type of types) invalidateNotificationEventDomains(qc, type);
  }, INBOX_REFRESH_DEBOUNCE_MS);
}

interface InboxChannelEntry {
  refs: number;
  channel: RealtimeChannel | null;
  isClosed: boolean;
  releaseTimer: ReturnType<typeof setTimeout> | null;
}

/** One channel per (mode, user), shared by every mounted useNotificationsRealtime. */
const inboxChannels = new Map<string, InboxChannelEntry>();
/** The last close in flight: a leaving channel on the private topic must be gone before it is reopened. */
let lastInboxClose: Promise<unknown> = Promise.resolve();
let fallbackTopicSeq = 0;

function closeInboxChannel(key: string, entry: InboxChannelEntry): void {
  entry.releaseTimer = null;
  if (entry.refs > 0) return;
  if (inboxChannels.get(key) === entry) inboxChannels.delete(key);
  entry.isClosed = true;
  const { channel } = entry;
  entry.channel = null;
  if (channel) lastInboxClose = supabase.removeChannel(channel).catch(() => undefined);
}

async function openInboxChannel(
  entry: InboxChannelEntry,
  userId: string,
  isBroadcast: boolean,
  qc: QueryClient,
): Promise<void> {
  await lastInboxClose;
  if (entry.isClosed) return;

  if (!isBroadcast) {
    // Fallback until RT1 is deployed. INSERT only: Realtime skips UPDATE /
    // DELETE events on `notifications` (external-channel status updates, read
    // marks) for this subscription before its per-subscriber filter loop.
    // A dismissal on another device shows on the next refetch (focus, pull,
    // resume, any new notification); a local dismiss refreshes the inbox,
    // bells and icon badge itself (afterNotificationsDismissed).
    fallbackTopicSeq += 1;
    entry.channel = supabase
      .channel(`notif-${userId}-${fallbackTopicSeq}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `recipient_user_id=eq.${userId}`,
        },
        (change) => {
          const row: unknown = change.new;
          const eventType =
            typeof row === "object" && row !== null && "event_type" in row && typeof row.event_type === "string"
              ? row.event_type
              : null;
          scheduleInboxRefresh(qc, eventType);
        },
      )
      .subscribe();
    return;
  }

  // Private channels are authorised with the user's JWT at join (the
  // realtime.messages policy lets a user join only `user:<own id>`): hand
  // Realtime the current token first. A failure only means a refused join,
  // i.e. no live updates; the inbox still refetches on focus / pull / resume.
  try {
    await supabase.realtime.setAuth();
  } catch {
    // keep the token the client already holds
  }
  if (entry.isClosed) return;
  const topic = notificationBroadcastTopic(userId);
  // supabase.channel() hands back an existing channel for a known topic, and
  // adding callbacks after subscribe() throws: drop any leftover first.
  const stale = supabase.getChannels().find((c) => c.topic === `realtime:${topic}`);
  if (stale) {
    await supabase.removeChannel(stale).catch(() => undefined);
    if (entry.isClosed) return;
  }
  entry.channel = supabase
    .channel(topic, { config: { private: true } })
    .on("broadcast", { event: NOTIFICATION_BROADCAST_EVENT }, (message) => {
      const msg = notificationBroadcastSchema.safeParse(message.payload);
      // A read elsewhere (UPDATE) changes only the inbox; a new row may change its domain too.
      scheduleInboxRefresh(qc, msg.success && msg.data.op === "INSERT" ? msg.data.event_type : null);
    })
    .subscribe();
}

/** Takes a share of the user's inbox channel; returns its release. */
function acquireInboxChannel(userId: string, isBroadcast: boolean, qc: QueryClient): () => void {
  const key = `${isBroadcast ? "rt1" : "pg"}:${userId}`;
  let entry = inboxChannels.get(key);
  if (entry) {
    entry.refs += 1;
    if (entry.releaseTimer) {
      clearTimeout(entry.releaseTimer);
      entry.releaseTimer = null;
    }
  } else {
    entry = { refs: 1, channel: null, isClosed: false, releaseTimer: null };
    inboxChannels.set(key, entry);
    void openInboxChannel(entry, userId, isBroadcast, qc);
  }
  const held = entry;
  let isReleased = false;
  return () => {
    if (isReleased) return;
    isReleased = true;
    held.refs -= 1;
    if (held.refs > 0 || held.releaseTimer) return;
    held.releaseTimer = setTimeout(() => closeInboxChannel(key, held), INBOX_RELEASE_DELAY_MS);
  };
}

/**
 * Realtime: refetches the caller's notifications when one arrives (insert
 * from a trigger / Edge Function) and, with RT1, when one is read on another
 * device. Every mounted instance (the role shell, the inbox) shares ONE
 * channel per session:
 * - RT1 deployed: the private Broadcast topic `user:<uid>`, authorised once
 *   at join instead of a per-event filter check for every subscriber;
 * - otherwise: a postgres_changes INSERT subscription on the caller's rows.
 * Waits for the capability read so the channel is opened once, and closes in
 * the background (useRealtimeGate); resuming refetches the inbox.
 */
export function useNotificationsRealtime() {
  const qc = useQueryClient();
  const { userId } = useWorkspace();
  const rt1 = useBackendCapability("RT1").status;
  const isActive = useRealtimeGate(() => scheduleInboxRefresh(qc, null));

  useEffect(() => {
    if (!userId || !isActive || rt1 === "loading") return;
    return acquireInboxChannel(userId, rt1 === "available", qc);
  }, [isActive, qc, rt1, userId]);
}

/**
 * The caller's unread in-app notifications for the active workspace. Holds a
 * share of the inbox channel (the same one the shell holds), so the inbox is
 * live even when opened straight from a push before any shell mounted.
 */
export function useMyNotifications() {
  const query = useNotificationsQuery(allRows);
  useNotificationsRealtime();
  return query;
}

/**
 * Unread count for the header bell. Shares the inbox query (same key) without
 * opening another realtime channel; the shell mounts `useNotificationsRealtime`.
 */
export function useUnreadNotificationCount(): number {
  const query = useNotificationsQuery(unreadCount);
  return query.data ?? 0;
}

/**
 * Reading a notification removes it: PORT of web `dismissNotifications`.
 * The row is stamped read first (so it leaves the unread-only inbox even where
 * the delete is not permitted), then deleted (RLS "notifications recipient
 * dismiss": the recipient's own IN_APP rows only).
 */
export async function dismissNotifications(ids: string[]) {
  if (!ids.length) return;
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .in("id", ids);
  if (error) throw error;
  await supabase.from("notifications").delete().in("id", ids);
}

/**
 * "Mark all as read": dismisses the listed notifications and clears any of the
 * caller's in-app notifications that were read before reading meant deleting.
 * Only listed unread ids are touched, so one arriving meanwhile is not removed unseen.
 */
export async function dismissAllNotifications(ids: string[]) {
  await dismissNotifications(ids);
  const { data: sess } = await supabase.auth.getSession();
  const uid = sess.session?.user.id;
  if (!uid) return;
  await supabase
    .from("notifications")
    .delete()
    .eq("recipient_user_id", uid)
    .eq("channel", "IN_APP")
    .not("read_at", "is", null);
}
