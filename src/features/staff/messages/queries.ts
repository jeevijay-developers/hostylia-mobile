/**
 * Parent chats reads (web MessagesPanel `useWardenConversations` and
 * `ConversationThread`), plain RLS reads with the staff member's session:
 *
 * - inbox: OPEN `PARENT_WARDEN` conversations of the property in scope
 *   where the caller is a participant who has not left
 *   (`conversation_participants!inner`), newest activity first, searched by
 *   student name and paged in the database (20 a page). Each page also reads
 *   the newest messages of its conversations (web: 300) for the unread
 *   counts and previews.
 * - one conversation (student, subject) and its participants' roles (to
 *   label bubbles: profiles are self-only, so names are not readable);
 * - one thread: the newest 50 messages, older pages on demand (web
 *   chat-thread.ts keyset paging), shown oldest first.
 *
 * Messages and participants are readable only by participants
 * (`can_access_conversation`). Keys: `staffKey(t, p, "messages", …)`; the
 * shell's realtime channel (messages INSERT) refreshes them, and an open
 * thread also listens on its own conversation.
 */
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

import { staffKey } from "../keys";
import {
  CHAT_PAGE_SIZE,
  CHAT_RECENT_LIMIT,
  CHAT_THREAD_PAGE_SIZE,
  chatSearchTerm,
  flattenChatThread,
  nextChatThreadCursor,
  olderThanCursorFilter,
  summariseRecent,
  type ChatMessage,
  type ChatThreadCursor,
  type RecentMessage,
  type StaffConversation,
} from "./model";

export interface ChatScope {
  tenantId: string | null;
  propertyId: string | null;
  userId: string | null;
}

/** A read failed; screens show a translated message, never the raw error. */
export class ChatReadError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "ChatReadError";
    this.key = key;
  }
}

interface InboxPage {
  rows: StaffConversation[];
  total: number;
  nextOffset: number | undefined;
}

type InboxRow = {
  id: string;
  tenant_id: string;
  property_id: string;
  student_id: string | null;
  subject: string | null;
  updated_at: string;
  students: { full_name: string; admission_number: string | null } | null;
  conversation_participants: Array<{ last_read_at: string | null; user_id: string }>;
};

export function useStaffConversations(scope: ChatScope, search: string) {
  const term = chatSearchTerm(search);
  return useInfiniteQuery({
    queryKey: [...staffKey(scope.tenantId, scope.propertyId, "messages", "inbox", scope.userId), term],
    enabled: !!scope.propertyId && !!scope.userId,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    getNextPageParam: (last: InboxPage) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<InboxPage> => {
      const { propertyId, userId } = scope;
      if (!propertyId || !userId) throw new ChatReadError("staffMessages.errors.loadInbox");
      // students!inner only while searching, so a conversation without a
      // readable student row still lists when not searching.
      const studentEmbed = term ? "students!inner(full_name, admission_number)" : "students(full_name, admission_number)";
      let query = supabase
        .from("conversations")
        .select(
          `id, tenant_id, property_id, student_id, subject, updated_at, ${studentEmbed}, conversation_participants!inner(last_read_at, user_id)`,
          { count: "exact" },
        )
        .eq("property_id", propertyId)
        .eq("conversation_type", "PARENT_WARDEN")
        .eq("status", "OPEN")
        .eq("conversation_participants.user_id", userId)
        .is("conversation_participants.left_at", null)
        .order("updated_at", { ascending: false })
        .order("id")
        .range(pageParam, pageParam + CHAT_PAGE_SIZE - 1);
      if (term) query = query.ilike("students.full_name", `%${term}%`);
      const { data, error, count } = await query.overrideTypes<InboxRow[], { merge: false }>();
      if (error) throw new ChatReadError("staffMessages.errors.loadInbox", error.message);
      const rows = data ?? [];
      const ids = rows.map((r) => r.id);

      let recent: RecentMessage[] = [];
      if (ids.length > 0) {
        const res = await supabase
          .from("messages")
          .select("conversation_id, sender_user_id, body, sent_at")
          .in("conversation_id", ids)
          .is("deleted_at", null)
          .order("sent_at", { ascending: false })
          .limit(CHAT_RECENT_LIMIT);
        if (res.error) throw new ChatReadError("staffMessages.errors.loadInbox", res.error.message);
        recent = res.data ?? [];
      }
      const lastRead = new Map(rows.map((r) => [r.id, r.conversation_participants[0]?.last_read_at ?? null]));
      const summary = summariseRecent(recent, lastRead, userId);

      const mapped: StaffConversation[] = rows.map((r) => {
        const s = summary.get(r.id);
        return {
          id: r.id,
          tenantId: r.tenant_id,
          propertyId: r.property_id,
          studentId: r.student_id,
          studentName: r.students?.full_name ?? null,
          admissionNumber: r.students?.admission_number ?? null,
          subject: r.subject,
          updatedAt: r.updated_at,
          lastReadAt: lastRead.get(r.id) ?? null,
          unread: s?.unread ?? 0,
          preview: s?.preview ?? null,
          previewIsMine: s?.previewIsMine ?? false,
        };
      });
      const total = count ?? mapped.length;
      const next = pageParam + rows.length;
      return { rows: mapped, total, nextOffset: rows.length === CHAT_PAGE_SIZE && next < total ? next : undefined };
    },
  });
}

/** Web MessagesPanel lists at most 50 conversations for its unread total. */
const UNREAD_CONVERSATION_LIMIT = 50;

/**
 * Total unread parent-chat messages for the staff member (web Topbar
 * MessagesPanel `totalUnread`): the newest 50 OPEN `PARENT_WARDEN`
 * conversations of the property they take part in, and the newest 300
 * messages of those, counted with the inbox's rule (`summariseRecent`).
 * The shell's realtime channel (messages INSERT → "messages") and marking a
 * thread read refresh it. `enabled` false (no Messages module) skips it.
 */
export function useStaffUnreadChatCount(scope: ChatScope, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "messages", "unread-total", scope.userId),
    enabled: enabled && !!scope.propertyId && !!scope.userId,
    staleTime: 30_000,
    queryFn: async (): Promise<number> => {
      const { propertyId, userId } = scope;
      if (!propertyId || !userId) return 0;
      const { data, error } = await supabase
        .from("conversations")
        .select("id, conversation_participants!inner(last_read_at, user_id)")
        .eq("property_id", propertyId)
        .eq("conversation_type", "PARENT_WARDEN")
        .eq("status", "OPEN")
        .eq("conversation_participants.user_id", userId)
        .is("conversation_participants.left_at", null)
        .order("updated_at", { ascending: false })
        .limit(UNREAD_CONVERSATION_LIMIT)
        .overrideTypes<Array<Pick<InboxRow, "id" | "conversation_participants">>, { merge: false }>();
      if (error) throw new ChatReadError("staffMessages.errors.loadInbox", error.message);
      const rows = data ?? [];
      if (rows.length === 0) return 0;
      const res = await supabase
        .from("messages")
        .select("conversation_id, sender_user_id, body, sent_at")
        .in(
          "conversation_id",
          rows.map((r) => r.id),
        )
        .is("deleted_at", null)
        .order("sent_at", { ascending: false })
        .limit(CHAT_RECENT_LIMIT);
      if (res.error) throw new ChatReadError("staffMessages.errors.loadInbox", res.error.message);
      const lastRead = new Map(rows.map((r) => [r.id, r.conversation_participants[0]?.last_read_at ?? null]));
      let total = 0;
      for (const s of summariseRecent(res.data ?? [], lastRead, userId).values()) total += s.unread;
      return total;
    },
  });
}

export interface ConversationMeta {
  id: string;
  tenantId: string;
  propertyId: string;
  studentId: string | null;
  studentName: string | null;
  subject: string | null;
  status: string;
  /** user_id → participant role (PARENT, WARDEN, …), for bubble labels. */
  roles: ReadonlyMap<string, string>;
}

type MetaRow = {
  id: string;
  tenant_id: string;
  property_id: string;
  student_id: string | null;
  subject: string | null;
  status: string;
  students: { full_name: string } | null;
  conversation_participants: Array<{ user_id: string; participant_role: string; left_at: string | null }>;
};

export function useConversationMeta(scope: ChatScope, conversationId: string | null) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "messages", "meta", conversationId),
    enabled: !!conversationId && !!scope.propertyId,
    staleTime: 60_000,
    queryFn: async (): Promise<ConversationMeta | null> => {
      if (!conversationId || !scope.propertyId) return null;
      const { data, error } = await supabase
        .from("conversations")
        .select(
          "id, tenant_id, property_id, student_id, subject, status, students(full_name), conversation_participants(user_id, participant_role, left_at)",
        )
        .eq("id", conversationId)
        .eq("property_id", scope.propertyId)
        .maybeSingle()
        .overrideTypes<MetaRow | null, { merge: false }>();
      if (error) throw new ChatReadError("staffMessages.errors.loadThread", error.message);
      if (!data) return null;
      return {
        id: data.id,
        tenantId: data.tenant_id,
        propertyId: data.property_id,
        studentId: data.student_id,
        studentName: data.students?.full_name ?? null,
        subject: data.subject,
        status: data.status,
        roles: new Map(data.conversation_participants.map((p) => [p.user_id, p.participant_role])),
      };
    },
  });
}

/** One thread: `data` is every loaded message, oldest first; `fetchNextPage` loads earlier ones. */
export function useConversationMessages(scope: ChatScope, conversationId: string | null) {
  return useInfiniteQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "messages", "thread", conversationId),
    enabled: !!conversationId,
    initialPageParam: null as ChatThreadCursor,
    getNextPageParam: nextChatThreadCursor,
    select: flattenChatThread<ChatMessage>,
    queryFn: async ({ pageParam }): Promise<ChatMessage[]> => {
      if (!conversationId) return [];
      let query = supabase
        .from("messages")
        .select("id, body, sender_user_id, sent_at, message_type")
        .eq("conversation_id", conversationId)
        .is("deleted_at", null);
      if (pageParam) query = query.or(olderThanCursorFilter(pageParam));
      const { data, error } = await query
        .order("sent_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(CHAT_THREAD_PAGE_SIZE);
      if (error) throw new ChatReadError("staffMessages.errors.loadThread", error.message);
      return (data ?? []).map((m) => ({
        id: m.id,
        body: m.body,
        senderUserId: m.sender_user_id,
        sentAt: m.sent_at,
        messageType: m.message_type,
      }));
    },
  });
}

export function chatErrorKey(error: unknown, fallback: string): string {
  return error instanceof ChatReadError ? error.key : fallback;
}
