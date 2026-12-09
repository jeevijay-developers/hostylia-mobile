/**
 * Support writes (web support-ticket.functions.ts, Hostel Admin branch). Every
 * path is the caller's JWT; nothing is optimistic: the support reads refresh
 * after each write (success or failure).
 *
 * - New ticket: the `support_tickets` insert web's createSupportTicket does
 *   with the user's client (RLS support_tickets_insert_admin: HOSTEL_ADMIN of
 *   the tenant, created_by = me).
 * - Reply: B18 `fn_add_support_ticket_reply` when `backend_capabilities` has
 *   B18; otherwise the contract §5.2 fallback (a direct insert with
 *   `tenant_id` read from the ticket row, `author_id = me`, never an internal
 *   note), exactly web's addSupportTicketMessage.
 * - Attachment: uploaded after the reply is saved; a failed upload is
 *   reported as such, never as a failed reply (web), so nobody sends the same
 *   reply twice.
 * - Close: `fn_close_own_support_ticket` (RESOLVED → CLOSED, audited).
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useBackendCapability } from "@/lib/backend-capabilities";
import { addSupportTicketReply } from "@/lib/db.pending";
import { dismissNotifications } from "@/lib/notifications";
import { uploadStorageObject } from "@/lib/storage-upload";
import { supabase } from "@/lib/supabase";
import type { CreateSupportTicketInput } from "@/schemas/support-ticket";

import { invalidateStaffDomains } from "@/features/staff/keys";
import type { PickedPhoto } from "@/features/complaints/photos";

import { SUPPORT_ATTACHMENT_BUCKET } from "./model";

function postgrestError(error: { message: string; code?: string; hint?: string | null }): Error {
  return Object.assign(new Error(error.message), { code: error.code, hint: error.hint ?? null });
}

export function useCreateSupportTicket(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateSupportTicketInput): Promise<string> => {
      if (!userId) throw new Error("Not signed in");
      const { data, error } = await supabase
        .from("support_tickets")
        .insert({
          tenant_id: input.tenant_id,
          created_by: userId,
          subject: input.subject,
          category: input.category,
          priority: input.priority,
          description: input.description,
        })
        .select("id")
        .single();
      if (error) throw postgrestError(error);
      return data.id;
    },
    onSettled: () => invalidateStaffDomains(qc, ["support"]),
  });
}

/** `{tenant}/{ticket}/{message}/{file}` (web path; the storage policy reads the tenant folder). */
export function supportAttachmentPath(tenantId: string, ticketId: string, messageId: string, fileName: string): string {
  const safe = fileName.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "attachment.jpg";
  return `${tenantId}/${ticketId}/${messageId}/${safe}`;
}

export interface SupportReplyInput {
  message: string;
  photo: PickedPhoto | null;
}

export interface SupportReplyOutcome {
  /** The reply was saved but the attachment was not (keep it for the next reply). */
  attachmentFailed: boolean;
}

export function useSendSupportReply(ticket: { id: string; tenant_id: string } | null, userId: string | null) {
  const qc = useQueryClient();
  const b18 = useBackendCapability("B18");
  return useMutation({
    mutationFn: async ({ message, photo }: SupportReplyInput): Promise<SupportReplyOutcome> => {
      if (!ticket || !userId) throw new Error("Not signed in");
      let messageId: string;
      if (b18.status === "available") {
        messageId = (await addSupportTicketReply(ticket.id, message)).id;
      } else {
        // Contract §5.2 B18 fallback. tenant_id comes from the ticket row the admin can read.
        const { data, error } = await supabase
          .from("support_ticket_messages")
          .insert({ ticket_id: ticket.id, tenant_id: ticket.tenant_id, author_id: userId, is_internal_note: false, message })
          .select("id")
          .single();
        if (error) throw postgrestError(error);
        messageId = data.id;
      }
      if (!photo) return { attachmentFailed: false };
      try {
        const path = supportAttachmentPath(ticket.tenant_id, ticket.id, messageId, photo.name);
        await uploadStorageObject(SUPPORT_ATTACHMENT_BUCKET, photo, path);
        const { error } = await supabase.from("documents").insert({
          tenant_id: ticket.tenant_id,
          owner_type: "SUPPORT_TICKET_MESSAGE",
          owner_id: messageId,
          document_type: "SUPPORT_ATTACHMENT",
          storage_bucket: SUPPORT_ATTACHMENT_BUCKET,
          storage_path: path,
          original_filename: photo.name,
          mime_type: photo.mimeType,
          size_bytes: photo.size,
          status: "AVAILABLE",
          verification_status: "NOT_REQUIRED",
          created_by: userId,
        });
        return { attachmentFailed: !!error };
      } catch {
        return { attachmentFailed: true };
      }
    },
    onSettled: () => invalidateStaffDomains(qc, ["support"]),
  });
}

export function useCloseSupportTicket() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (ticketId: string): Promise<void> => {
      const { error } = await supabase.rpc("fn_close_own_support_ticket", { p_ticket_id: ticketId });
      if (error) throw postgrestError(error);
    },
    onSettled: () => invalidateStaffDomains(qc, ["support"]),
  });
}

/** A signed link (60 s) to one attachment, opened in the in-app browser. */
export async function supportAttachmentUrl(bucket: string, path: string): Promise<string> {
  const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 60);
  if (error || !data) throw new Error(error?.message ?? "No signed URL");
  return data.signedUrl;
}

/**
 * Opening a ticket marks its notifications as handled (web markNotificationRead
 * on the ticket page). Mobile's rule: reading dismisses (lib/notifications).
 * Best effort; a failure only leaves the bell badge on.
 */
export async function dismissTicketNotifications(ticketId: string, userId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("notifications")
    .select("id")
    .eq("recipient_user_id", userId)
    .is("read_at", null)
    .eq("payload->>ticket_id", ticketId);
  if (error || !data || data.length === 0) return false;
  try {
    await dismissNotifications(data.map((n) => n.id));
    return true;
  } catch {
    return false;
  }
}
