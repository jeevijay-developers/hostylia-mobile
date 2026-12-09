/**
 * Chat message (parent ↔ warden conversation): web `sendInput` in
 * src/lib/messaging.functions.ts and the B8 contract ("body 1–4000").
 * Messages are i18n keys, resolved by the composer.
 */
import { z } from "zod";

export const CHAT_MESSAGE_MAX = 4000;

export const chatMessageSchema = z.object({
  conversation_id: z.string().uuid(),
  body: z.string().trim().min(1, "staffMessages.errors.empty").max(CHAT_MESSAGE_MAX, "staffMessages.errors.tooLong"),
});

export type ChatMessageInput = z.infer<typeof chatMessageSchema>;
