/**
 * Parent ↔ hostel chat for the SELECTED linked child (V2-PLAN Phase 5, web
 * /parent/messages = ParentMessagesScreen + use-warden-chat.ts).
 *
 * Opening the chat (contract B8, §5.2):
 * - B8 `open-parent-chat` (find-or-create the OPEN `PARENT_WARDEN`
 *   conversation, add the parent and every active warden) on every visit,
 *   as web does (`useWardenChat` opens on mount, staleTime 60 s), so a newly
 *   assigned warden joins. `warden_count = 0` → "No warden assigned yet" (web
 *   `noWarden`).
 * - Not deployed (gateway 404): the fallback reads an existing OPEN
 *   `PARENT_WARDEN` conversation of this child where the parent is an active
 *   PARENT participant (RLS `conversations_select` → can_access_conversation:
 *   live link + portal access on link and guardian). None → "Chat is not
 *   available yet" with the office number. The negative result is cached
 *   for the app session (contract §5.1), re-probed on the next app start.
 * - CHAT_NOT_LINKED / STUDENT_NOT_FOUND: the child is no longer linked; the
 *   screen re-resolves the linked children (the child drops out).
 *
 * SECURITY: every read filters by the selected child's `student_id` and
 * tenant on top of RLS; the thread is read only after its conversation was
 * confirmed to belong to that child. A conversation id from a notification
 * switches child only to an owner in the linked list.
 *
 * Sending and marking read are direct RLS, exactly as web and the contract:
 * insert into `messages` (`messages_insert`: sender = caller AND
 * can_access_conversation; trigger validate_message_sender), body 1–4000,
 * never optimistic; own `conversation_participants.last_read_at`
 * (`cp_update_self`).
 *
 * Read receipts ("Seen"): participants are readable by participants
 * (`cp_select`), so the newest `last_read_at` of an active staff participant
 * marks the parent's messages up to then as seen. `conversation_participants`
 * is not in the realtime publication: it is re-read every 30 s while the
 * thread is on screen, and with every new message.
 */
import { useInfiniteQuery, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";

import {
  CHAT_THREAD_PAGE_SIZE,
  flattenChatThread,
  nextChatThreadCursor,
  olderThanCursorFilter,
  summariseRecent,
  type ChatThreadCursor,
  type RecentMessage,
} from "@/features/staff/messages/model";
import {
  EdgeFunctionError,
  isNotDeployedError,
  openParentChat,
} from "@/lib/db.pending";
import { nextChannelSuffix, useRealtimeGate } from "@/lib/app-active";
import type { ParentChild } from "@/lib/parent";
import { supabase } from "@/lib/supabase";
import { chatMessageSchema } from "@/schemas/message";

import { isChatLiveQueryKey, isChatQueryKey, parentKeys } from "./keys";
import type { ParentScope } from "./scope";

/** Web MessagesPanel counts unread over the newest 300 messages. */
const UNREAD_RECENT_LIMIT = 300;
/** Read receipts refresh while the thread is on screen. */
const RECEIPTS_REFRESH_MS = 30_000;
/** Consecutive bubbles from one sender within this gap share one author label. */
const RUN_GAP_MS = 5 * 60_000;

/** A read or write failed; screens show the translated `key`, never the raw error. */
export class ParentChatError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "ParentChatError";
    this.key = key;
  }
}

export function parentChatErrorKey(error: unknown, fallback: string): string {
  return error instanceof ParentChatError ? error.key : fallback;
}

// ─── Opening the chat ───────────────────────────────────────────────────────

export type ParentChatOpenState =
  /** A thread to show; `source` says how it was found. */
  | { kind: "ready"; conversationId: string; source: "b8" | "existing" }
  /** B8 opened it but no active warden is assigned (web `noWarden`). */
  | { kind: "noWarden"; conversationId: string }
  /** B8 not deployed and no existing conversation (contract §5.2). */
  | { kind: "unavailable" }
  /** The link is gone (CHAT_NOT_LINKED / STUDENT_NOT_FOUND). */
  | { kind: "notLinked" };

/** Session-wide: the B8 slug answered "not deployed" once (contract §5.1). */
let isB8Missing = false;

type ExistingRow = { id: string };

/** The child's OPEN PARENT_WARDEN conversation the parent takes part in, if any. */
async function findExistingConversation(tenantId: string, studentId: string, userId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("conversations")
    .select("id, conversation_participants!inner(user_id)")
    .eq("tenant_id", tenantId)
    .eq("student_id", studentId)
    .eq("conversation_type", "PARENT_WARDEN")
    .eq("status", "OPEN")
    .eq("conversation_participants.user_id", userId)
    .eq("conversation_participants.participant_role", "PARENT")
    .is("conversation_participants.left_at", null)
    .order("updated_at", { ascending: false })
    .limit(1)
    .overrideTypes<ExistingRow[], { merge: false }>();
  if (error) throw new ParentChatError("parentChat.errors.open", error.message);
  return data?.[0]?.id ?? null;
}

export function useParentChatOpen(child: ParentChild, userId: string | null) {
  const tenantId = child.tenant_id;
  const studentId = child.student_id;
  return useQuery({
    queryKey: parentKeys.chatConversation(tenantId, studentId),
    enabled: !!userId,
    staleTime: 60_000,
    // Find-or-create is idempotent, but a refusal (rate limit, not linked) is final.
    retry: (count, error) => !(error instanceof ParentChatError) && count < 1,
    queryFn: async (): Promise<ParentChatOpenState> => {
      if (!userId) return { kind: "unavailable" };
      if (!isB8Missing) {
        try {
          const opened = await openParentChat(studentId);
          return opened.wardenCount === 0
            ? { kind: "noWarden", conversationId: opened.conversationId }
            : { kind: "ready", conversationId: opened.conversationId, source: "b8" };
        } catch (e) {
          if (isNotDeployedError(e)) {
            isB8Missing = true;
          } else if (e instanceof EdgeFunctionError) {
            if (e.code === "CHAT_NOT_LINKED" || e.code === "STUDENT_NOT_FOUND") return { kind: "notLinked" };
            if (e.code === "RATE_LIMITED") throw new ParentChatError("parentChat.errors.rateLimited", e.message);
            throw new ParentChatError("parentChat.errors.open", e.message);
          } else {
            throw new ParentChatError("parentChat.errors.open", e instanceof Error ? e.message : undefined);
          }
        }
      }
      const existing = await findExistingConversation(tenantId, studentId, userId);
      return existing ? { kind: "ready", conversationId: existing, source: "existing" } : { kind: "unavailable" };
    },
  });
}

// ─── One conversation: status + participants ────────────────────────────────

export interface ChatParticipant {
  userId: string;
  role: string;
  lastReadAt: string | null;
  isActive: boolean;
}

export interface ParentConversationMeta {
  id: string;
  tenantId: string;
  propertyId: string;
  studentId: string;
  status: string;
  participants: ChatParticipant[];
}

type MetaRow = {
  id: string;
  tenant_id: string;
  property_id: string;
  student_id: string | null;
  status: string;
  conversation_participants: Array<{
    user_id: string;
    participant_role: string;
    left_at: string | null;
    last_read_at: string | null;
  }>;
};

/** Staff roles whose read marks a parent's message "Seen by the hostel". */
const STAFF_ROLES: ReadonlySet<string> = new Set(["WARDEN", "HOSTEL_ADMIN", "SUPER_ADMIN", "ACCOUNTANT"]);

export function isStaffRole(role: string | undefined): boolean {
  return !!role && STAFF_ROLES.has(role);
}

/**
 * The conversation, only if it is the selected child's (`student_id` and
 * tenant filters on top of RLS). `isOnScreen` re-reads it every 30 s for the
 * read receipts.
 */
export function useParentConversationMeta(
  child: ParentChild,
  conversationId: string | null,
  isOnScreen: boolean,
) {
  return useQuery({
    queryKey: parentKeys.chatMeta(child.tenant_id, child.student_id, conversationId),
    enabled: !!conversationId,
    staleTime: 15_000,
    refetchInterval: isOnScreen ? RECEIPTS_REFRESH_MS : false,
    queryFn: async (): Promise<ParentConversationMeta | null> => {
      if (!conversationId) return null;
      const { data, error } = await supabase
        .from("conversations")
        .select(
          "id, tenant_id, property_id, student_id, status, conversation_participants(user_id, participant_role, left_at, last_read_at)",
        )
        .eq("id", conversationId)
        .eq("tenant_id", child.tenant_id)
        .eq("student_id", child.student_id)
        .eq("conversation_type", "PARENT_WARDEN")
        .maybeSingle()
        .overrideTypes<MetaRow | null, { merge: false }>();
      if (error) throw new ParentChatError("parentChat.errors.loadThread", error.message);
      if (!data || data.student_id !== child.student_id) return null;
      return {
        id: data.id,
        tenantId: data.tenant_id,
        propertyId: data.property_id,
        studentId: data.student_id,
        status: data.status,
        participants: data.conversation_participants.map((p) => ({
          userId: p.user_id,
          role: p.participant_role,
          lastReadAt: p.last_read_at,
          isActive: p.left_at === null,
        })),
      };
    },
  });
}

// ─── Thread ─────────────────────────────────────────────────────────────────

export interface ParentChatMessage {
  id: string;
  body: string | null;
  senderUserId: string;
  sentAt: string;
  messageType: string;
  hasAttachment: boolean;
}

/**
 * The thread, 50 messages a page from the newest (web chat-thread.ts):
 * `data` is every loaded message, oldest first; `fetchNextPage` loads earlier
 * ones. Runs only once `meta` confirmed the conversation is the selected
 * child's.
 */
export function useParentChatMessages(child: ParentChild, meta: ParentConversationMeta | null | undefined) {
  const conversationId = meta && meta.studentId === child.student_id ? meta.id : null;
  return useInfiniteQuery({
    queryKey: parentKeys.chatThread(child.tenant_id, child.student_id, conversationId),
    enabled: !!conversationId,
    staleTime: 15_000,
    initialPageParam: null as ChatThreadCursor,
    getNextPageParam: nextChatThreadCursor,
    select: flattenChatThread<ParentChatMessage>,
    queryFn: async ({ pageParam }): Promise<ParentChatMessage[]> => {
      if (!conversationId) return [];
      let query = supabase
        .from("messages")
        .select("id, body, sender_user_id, sent_at, message_type, document_id")
        .eq("conversation_id", conversationId)
        .is("deleted_at", null);
      if (pageParam) query = query.or(olderThanCursorFilter(pageParam));
      const { data, error } = await query
        .order("sent_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(CHAT_THREAD_PAGE_SIZE);
      if (error) throw new ParentChatError("parentChat.errors.loadThread", error.message);
      return (data ?? []).map((m) => ({
        id: m.id,
        body: m.body,
        senderUserId: m.sender_user_id,
        sentAt: m.sent_at,
        messageType: m.message_type,
        hasAttachment: m.document_id !== null,
      }));
    },
  });
}

/**
 * Refreshes the chat reads that follow messages (thread, receipts, unread
 * badge). Never the B8 open: it is rate limited and does not change per message.
 */
export function invalidateParentChat(qc: QueryClient): Promise<void> {
  return qc.invalidateQueries({ predicate: (q) => isChatLiveQueryKey(q.queryKey) });
}

/**
 * Live delivery for one open thread: a realtime channel on its messages
 * (unique topic per mount, removed on unmount), as web.
 */
export function useParentChatThreadRealtime(conversationId: string | null) {
  const qc = useQueryClient();
  const instanceId = useId();
  // Closed in the background; resuming refetches what it may have missed.
  const isActive = useRealtimeGate(() => {
    if (conversationId) void invalidateParentChat(qc);
  });
  useEffect(() => {
    if (!conversationId || !isActive) return;
    const channel = supabase
      .channel(`parent-chat-${conversationId}-${instanceId}-${nextChannelSuffix()}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` },
        () => void invalidateParentChat(qc),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversationId, instanceId, isActive, qc]);
}

// ─── Send + mark read ───────────────────────────────────────────────────────

/**
 * Sends one TEXT message. One send at a time (a synchronous lock on top of
 * `isPending`, so a double tap never inserts twice). Never optimistic: the
 * thread re-reads after the insert.
 */
export function useSendParentChatMessage(meta: ParentConversationMeta | null | undefined, userId: string | null) {
  const qc = useQueryClient();
  const lock = useRef(false);
  const [isSending, setSending] = useState(false);

  const send = async (body: string): Promise<void> => {
    if (lock.current) return;
    if (!meta || !userId) throw new ParentChatError("parentChat.errors.sendFailed");
    const parsed = chatMessageSchema.safeParse({ conversation_id: meta.id, body });
    if (!parsed.success) {
      throw new ParentChatError(parsed.error.issues[0]?.message ?? "staffMessages.errors.empty");
    }
    lock.current = true;
    setSending(true);
    try {
      const { error } = await supabase.from("messages").insert({
        conversation_id: parsed.data.conversation_id,
        tenant_id: meta.tenantId,
        property_id: meta.propertyId,
        sender_user_id: userId,
        message_type: "TEXT",
        body: parsed.data.body,
      });
      if (error) {
        const denied =
          error.code === "42501" ||
          error.message.toLowerCase().includes("row-level security") ||
          error.message.toLowerCase().includes("not an active participant");
        throw new ParentChatError(denied ? "parentChat.errors.notParticipant" : "parentChat.errors.sendFailed", error.message);
      }
    } finally {
      lock.current = false;
      setSending(false);
      void invalidateParentChat(qc);
    }
  };

  return { send, isSending };
}

/** Marks the conversation read for the parent (cp_update_self). Silent on failure, as web. */
export async function markParentChatRead(conversationId: string, userId: string): Promise<void> {
  await supabase
    .from("conversation_participants")
    .update({ last_read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("user_id", userId)
    .is("left_at", null);
}

/**
 * Web marks the thread read on load and on every new message. A mobile tab
 * stays mounted in the background, so this only happens while the thread
 * is on screen and the app is in the foreground (a message that arrives
 * unseen keeps its unread badge).
 */
export function useMarkParentChatRead({
  conversationId,
  userId,
  newestMessageId,
  isOnScreen,
}: {
  conversationId: string | null;
  userId: string | null;
  newestMessageId: string | null;
  isOnScreen: boolean;
}) {
  const qc = useQueryClient();
  const [isActive, setActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setActive(s === "active"));
    return () => sub.remove();
  }, []);
  useEffect(() => {
    if (!conversationId || !userId || !isOnScreen || !isActive) return;
    let isCancelled = false;
    void markParentChatRead(conversationId, userId).then(() => {
      if (!isCancelled) {
        void qc.invalidateQueries({
          predicate: (q) => isChatQueryKey(q.queryKey) && q.queryKey[3] === "unread",
        });
      }
    });
    return () => {
      isCancelled = true;
    };
  }, [conversationId, userId, newestMessageId, isOnScreen, isActive, qc]);
}

// ─── Unread across linked children ──────────────────────────────────────────

export interface ParentChatUnread {
  /** Unread messages per linked child (`students.id`). */
  byStudent: ReadonlyMap<string, number>;
  /** Conversation ids the parent takes part in (live channel filter). */
  conversationIds: readonly string[];
  total: number;
}

type UnreadRow = {
  id: string;
  student_id: string | null;
  conversation_participants: Array<{ last_read_at: string | null; user_id: string }>;
};

/**
 * Unread messages in the parent's chats with the hostel, per LINKED child of
 * this hostel (web MessagesPanel rule `summariseRecent`: messages from
 * someone else after my `last_read_at`, over the newest 300). Only children
 * from `fn_parent_linked_children` count, and only conversations where the
 * caller is an active PARENT participant.
 */
export function useParentChatUnread(scope: Pick<ParentScope, "tenantId" | "userId" | "children">) {
  const { tenantId, userId } = scope;
  const childIds = useMemo(() => scope.children.map((c) => c.student_id).sort(), [scope.children]);
  return useQuery({
    queryKey: parentKeys.chatUnread(tenantId, userId, childIds),
    enabled: !!tenantId && !!userId && childIds.length > 0,
    staleTime: 30_000,
    queryFn: async (): Promise<ParentChatUnread> => {
      const empty: ParentChatUnread = { byStudent: new Map(), conversationIds: [], total: 0 };
      if (!tenantId || !userId || childIds.length === 0) return empty;
      const { data, error } = await supabase
        .from("conversations")
        .select("id, student_id, conversation_participants!inner(last_read_at, user_id)")
        .eq("tenant_id", tenantId)
        .eq("conversation_type", "PARENT_WARDEN")
        .eq("status", "OPEN")
        .in("student_id", childIds)
        .eq("conversation_participants.user_id", userId)
        .eq("conversation_participants.participant_role", "PARENT")
        .is("conversation_participants.left_at", null)
        .order("updated_at", { ascending: false })
        .limit(20)
        .overrideTypes<UnreadRow[], { merge: false }>();
      if (error) throw new ParentChatError("parentChat.errors.loadThread", error.message);
      const rows = (data ?? []).filter((r) => r.student_id !== null && childIds.includes(r.student_id));
      if (rows.length === 0) return empty;
      const ids = rows.map((r) => r.id);
      const recent = await supabase
        .from("messages")
        .select("conversation_id, sender_user_id, body, sent_at")
        .in("conversation_id", ids)
        .is("deleted_at", null)
        .order("sent_at", { ascending: false })
        .limit(UNREAD_RECENT_LIMIT);
      if (recent.error) throw new ParentChatError("parentChat.errors.loadThread", recent.error.message);
      const lastRead = new Map(rows.map((r) => [r.id, r.conversation_participants[0]?.last_read_at ?? null]));
      const summary = summariseRecent((recent.data ?? []) satisfies RecentMessage[], lastRead, userId);
      const byStudent = new Map<string, number>();
      let total = 0;
      for (const r of rows) {
        const n = summary.get(r.id)?.unread ?? 0;
        if (!r.student_id || n === 0) continue;
        byStudent.set(r.student_id, (byStudent.get(r.student_id) ?? 0) + n);
        total += n;
      }
      return { byStudent, conversationIds: ids, total };
    },
  });
}

/**
 * One realtime channel for the parent shell (tabs layout): new messages in
 * the parent's conversations refresh the unread badge and any open thread,
 * from every tab. Filtered to those conversation ids (RLS applies too).
 *
 * The ids are SORTED (the unread read orders them by `updated_at`, which a
 * trigger bumps on every message, so the order changes all the time) and the
 * topic includes a hash of the set: `removeChannel` only starts a leave and
 * the channel stays registered until the server acks, so re-using the same
 * topic would hand back that leaving channel and `.subscribe()` would be a
 * no-op (realtime-js `RealtimeClient.channel` returns an existing topic).
 * A new id set therefore always gets a new channel; `nextChannelSuffix()`
 * also covers a set that comes back (A → B → A) and a reopen on resume.
 */
function topicHash(value: string): string {
  // djb2: short, stable, only to make the topic unique per id set.
  let hash = 5381;
  for (let i = 0; i < value.length; i += 1) hash = ((hash << 5) + hash + value.charCodeAt(i)) | 0;
  return (hash >>> 0).toString(36);
}

export function useParentChatLive(conversationIds: readonly string[] | undefined) {
  const qc = useQueryClient();
  const instanceId = useId();
  const idList = [...(conversationIds ?? [])].sort().join(",");
  // Closed in the background; resuming refetches what it may have missed.
  const isActive = useRealtimeGate(() => {
    if (idList) void invalidateParentChat(qc);
  });
  useEffect(() => {
    if (!idList || !isActive) return;
    const channel = supabase
      .channel(`parent-chat-live-${instanceId}-${topicHash(idList)}-${nextChannelSuffix()}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=in.(${idList})` },
        () => void invalidateParentChat(qc),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [idList, instanceId, isActive, qc]);
}

// ─── Notification link to another linked child's conversation ───────────────

/**
 * A CHAT_MESSAGE link carries `student_id` (the scope switches child from
 * `?child=`). A link without it names only the conversation: its owner is
 * read under RLS (a row comes back only for a conversation the parent may
 * read) and the scope switches ONLY to a child in the linked list. Returns
 * true while that lookup / switch is in flight.
 */
export function useSwitchToConversationOwner({
  scope,
  child,
  conversationId,
  currentConversationId,
}: {
  scope: ParentScope;
  child: ParentChild;
  conversationId: string | null;
  /** The conversation the screen resolved for the current child (null while unknown). */
  currentConversationId: string | null;
}): boolean {
  const needsLookup = !!conversationId && conversationId !== currentConversationId;
  const owner = useQuery({
    queryKey: parentKeys.chatOwner(scope.tenantId, child.student_id, conversationId),
    enabled: needsLookup && !!scope.tenantId,
    staleTime: Number.POSITIVE_INFINITY,
    retry: false,
    queryFn: async (): Promise<string | null> => {
      if (!conversationId || !scope.tenantId) return null;
      const { data, error } = await supabase
        .from("conversations")
        .select("student_id")
        .eq("id", conversationId)
        .eq("tenant_id", scope.tenantId)
        .eq("conversation_type", "PARENT_WARDEN")
        .maybeSingle();
      if (error) return null;
      return data?.student_id ?? null;
    },
  });
  const ownerId = needsLookup ? (owner.data ?? null) : null;
  const target =
    ownerId && ownerId !== child.student_id && scope.children.some((c) => c.student_id === ownerId) ? ownerId : null;
  const { selectChild } = scope;
  useEffect(() => {
    if (target) selectChild(target);
  }, [selectChild, target]);
  return needsLookup && (owner.isLoading || target !== null);
}

// ─── Pure presentation rules ────────────────────────────────────────────────

/** The newest time any active staff participant read the thread (read receipts). */
export function staffSeenAt(participants: readonly ChatParticipant[], userId: string | null): number | null {
  let newest: number | null = null;
  for (const p of participants) {
    if (p.userId === userId || !p.isActive || !isStaffRole(p.role) || !p.lastReadAt) continue;
    const at = new Date(p.lastReadAt).getTime();
    if (Number.isFinite(at) && (newest === null || at > newest)) newest = at;
  }
  return newest;
}

/** Active staff in the conversation (0 → nobody will answer yet). */
export function activeStaffCount(participants: readonly ChatParticipant[]): number {
  return participants.filter((p) => p.isActive && isStaffRole(p.role)).length;
}

export interface ChatRow {
  message: ParentChatMessage;
  isMine: boolean;
  /** First bubble of a run from one sender (shows the author label). */
  isRunStart: boolean;
  /** Last bubble of a run (shows the time). */
  isRunEnd: boolean;
}

/**
 * Bubbles of one day with run grouping: consecutive messages from the same
 * sender within 5 minutes share one author label and one timestamp.
 */
export function toChatRows(messages: readonly ParentChatMessage[], userId: string | null): ChatRow[] {
  return messages.map((m, i) => {
    const prev = messages[i - 1];
    const next = messages[i + 1];
    const sameAsPrev =
      !!prev &&
      prev.senderUserId === m.senderUserId &&
      new Date(m.sentAt).getTime() - new Date(prev.sentAt).getTime() < RUN_GAP_MS;
    const sameAsNext =
      !!next &&
      next.senderUserId === m.senderUserId &&
      new Date(next.sentAt).getTime() - new Date(m.sentAt).getTime() < RUN_GAP_MS;
    return { message: m, isMine: m.senderUserId === userId, isRunStart: !sameAsPrev, isRunEnd: !sameAsNext };
  });
}

/** The parent's newest message, for the single "Sent" / "Seen" receipt under it. */
export function newestMineId(messages: readonly ParentChatMessage[], userId: string | null): string | null {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m && m.senderUserId === userId) return m.id;
  }
  return null;
}
