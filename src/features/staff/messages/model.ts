/**
 * Parent chats (web src/components/warden/MessagesPanel.tsx): the rules the
 * inbox and the thread share. Pure, so they stay testable.
 *
 * - The inbox lists the OPEN `PARENT_WARDEN` conversations the staff member
 *   takes part in (participant row, not left), newest activity first.
 * - Unread = messages from someone else sent after the participant's
 *   `last_read_at` (every message when it was never read), counted over the
 *   newest messages of the listed conversations, as web.
 * - The preview is the newest message with a body.
 */
export const CHAT_PAGE_SIZE = 20;
/** Web reads the newest 300 messages of the listed conversations for unread + preview. */
export const CHAT_RECENT_LIMIT = 300;
/** Web reads the newest 200 messages of an open thread. */
export const CHAT_THREAD_LIMIT = 200;

export interface StaffConversation {
  id: string;
  tenantId: string;
  propertyId: string;
  studentId: string | null;
  studentName: string | null;
  admissionNumber: string | null;
  subject: string | null;
  updatedAt: string;
  lastReadAt: string | null;
  unread: number;
  preview: string | null;
  previewIsMine: boolean;
}

export interface RecentMessage {
  conversation_id: string;
  sender_user_id: string;
  body: string | null;
  sent_at: string;
}

export interface ChatMessage {
  id: string;
  body: string | null;
  senderUserId: string;
  sentAt: string;
  messageType: string;
}

/** Unread count and newest preview per conversation (web unreadByConversation / lastMessageByConversation). */
export function summariseRecent(
  messages: readonly RecentMessage[],
  lastRead: ReadonlyMap<string, string | null>,
  userId: string,
): Map<string, { unread: number; preview: string | null; previewIsMine: boolean }> {
  const out = new Map<string, { unread: number; preview: string | null; previewIsMine: boolean }>();
  // `messages` is newest first: the first row with a body per conversation is its preview.
  for (const m of messages) {
    const cur = out.get(m.conversation_id) ?? { unread: 0, preview: null, previewIsMine: false };
    if (cur.preview === null && m.body) {
      cur.preview = m.body;
      cur.previewIsMine = m.sender_user_id === userId;
    }
    if (m.sender_user_id !== userId) {
      const readAt = lastRead.get(m.conversation_id);
      if (!readAt || new Date(m.sent_at).getTime() > new Date(readAt).getTime()) cur.unread += 1;
    }
    out.set(m.conversation_id, cur);
  }
  return out;
}

/** "9+" badge text, as web. */
export function unreadBadge(n: number): string {
  return n > 9 ? "9+" : String(n);
}

/** PostgREST or()/ilike treats , ( ) * % \ specially: keep them out of the search term. */
export function chatSearchTerm(q: string): string {
  return q.replace(/[,()*%\\]/g, " ").trim();
}

/** Messages grouped by property-local day for the thread's day separators. */
export function groupByDay<T extends { sentAt: string }>(
  rows: readonly T[],
  dayKey: (iso: string) => string,
): Array<{ day: string; items: T[] }> {
  const groups: Array<{ day: string; items: T[] }> = [];
  for (const row of rows) {
    const day = dayKey(row.sentAt);
    const last = groups.at(-1);
    if (last && last.day === day) last.items.push(row);
    else groups.push({ day, items: [row] });
  }
  return groups;
}
