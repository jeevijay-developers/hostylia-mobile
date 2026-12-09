/**
 * Parent chats writes, direct RLS exactly as web and the B8 contract
 * ("sending a message and marking it read are direct RLS"):
 *
 * - send: insert into `messages` with `sender_user_id = uid`,
 *   `message_type 'TEXT'`, body 1–4000 (messages_insert: sender is the caller
 *   AND a participant; trigger validate_message_sender). Never optimistic:
 *   the thread re-reads after the insert.
 * - mark read: the caller's own participant row (`cp_update_self`).
 * - mark all read: every listed conversation in one update (web
 *   markAllAsRead), the inbox re-reads after.
 *
 * Staff cannot open a new chat: web has no staff path and B8 `open-parent-chat`
 * is parent-only (a linked guardian), so there is no "start chat" here.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import { chatMessageSchema } from "@/schemas/message";

import { invalidateStaffDomains } from "../keys";
import type { ConversationMeta } from "./queries";

export class ChatWriteError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "ChatWriteError";
    this.key = key;
  }
}

export function useSendChatMessage(meta: Pick<ConversationMeta, "id" | "tenantId" | "propertyId"> | null, userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (body: string) => {
      if (!meta || !userId) throw new ChatWriteError("staffMessages.errors.sendFailed");
      const parsed = chatMessageSchema.safeParse({ conversation_id: meta.id, body });
      if (!parsed.success) throw new ChatWriteError(parsed.error.issues[0]?.message ?? "staffMessages.errors.empty");
      const { error } = await supabase.from("messages").insert({
        conversation_id: parsed.data.conversation_id,
        tenant_id: meta.tenantId,
        property_id: meta.propertyId,
        sender_user_id: userId,
        message_type: "TEXT",
        body: parsed.data.body,
      });
      if (error) {
        const denied = error.code === "42501" || error.message.toLowerCase().includes("row-level security");
        throw new ChatWriteError(denied ? "staffMessages.errors.notParticipant" : "staffMessages.errors.sendFailed", error.message);
      }
    },
    onSettled: () => invalidateStaffDomains(qc, ["messages"]),
  });
}

/** Marks one conversation read for the caller (cp_update_self). Errors are silent, as web. */
export async function markConversationRead(conversationId: string, userId: string): Promise<void> {
  await supabase
    .from("conversation_participants")
    .update({ last_read_at: new Date().toISOString() })
    .eq("conversation_id", conversationId)
    .eq("user_id", userId)
    .is("left_at", null);
}

export function useMarkAllChatsRead(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (conversationIds: readonly string[]) => {
      if (!userId || conversationIds.length === 0) return;
      const { error } = await supabase
        .from("conversation_participants")
        .update({ last_read_at: new Date().toISOString() })
        .eq("user_id", userId)
        .in("conversation_id", [...conversationIds])
        .is("left_at", null);
      if (error) throw new ChatWriteError("staffMessages.errors.markReadFailed", error.message);
    },
    onSettled: () => invalidateStaffDomains(qc, ["messages"]),
  });
}

export function chatWriteErrorKey(error: unknown, fallback: string): string {
  return error instanceof ChatWriteError ? error.key : fallback;
}
