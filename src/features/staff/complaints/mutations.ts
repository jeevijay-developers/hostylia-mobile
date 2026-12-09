/**
 * Staff Complaints writes. Each is the write web makes, with the staff
 * member's own JWT (RLS + triggers stay the boundary); nothing is optimistic.
 *
 * - Status move (Start working / Resolve), web setStaffComplaintStatus for
 *   Warden (and Accountant): re-read the status, no-op when unchanged, check
 *   the transition, then `update complaints` (+ resolution_summary and
 *   resolved_by on RESOLVED) under "complaints warden update"
 *   (can_manage_complaints, block-scoped). The update is guarded with
 *   `.eq("status", <read status>)` so a concurrent change is reported
 *   instead of overwritten; a 0-row result is told apart (changed vs not
 *   allowed). Contract §5.2 B22 keeps this path for staff.
 *   Hostel Admin: B22 `fn_admin_update_complaint` once deployed (audit
 *   server-side, web saveAdminComplaint), else the same direct update
 *   ("complaints admin all").
 * - Reply: `complaint_comments` insert ("complaint comments staff":
 *   can_view_complaints, author = caller), web ComplaintCommentThread.
 * - Reopen override (Hostel Admin): `fn_admin_reopen_complaint(id, reason)`,
 *   which checks the permission, the reason (10–1000) and the status, writes
 *   the audit row and the history comment.
 * There is no content edit (CMP1): a raised complaint's title, description,
 * category, priority and place never change; the database refuses it for
 * every role (42501 COMPLAINT_IMMUTABLE).
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { useBackendCapability } from "@/lib/backend-capabilities";
import { adminUpdateComplaint, isNotDeployedError, type AdminComplaintPatch } from "@/lib/db.pending";
import { supabase, type TablesUpdate } from "@/lib/supabase";
import { complaintCommentSchema, reopenOverrideReasonSchema, resolutionSummarySchema } from "@/schemas/complaint";

import { invalidateStaffDomains } from "../keys";
import type { StaffRole } from "../staff-scope";
import { isAllowedTransition, type StaffComplaint, type StaffStatusMove } from "./model";

/** A write the app explains with a translated message (`key`). */
export class ComplaintActionError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "ComplaintActionError";
    this.key = key;
  }
}

async function requireUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new ComplaintActionError("staffComplaints.errors.session");
  return userId;
}

function firstIssueKey(result: { success: false; error: { issues: ReadonlyArray<{ message: string }> } }, fallback: string) {
  return result.error.issues[0]?.message ?? fallback;
}

async function setStatusDirect(complaintId: string, target: StaffStatusMove, summary: string | null): Promise<boolean> {
  const userId = await requireUserId();
  const { data: existing, error: loadError } = await supabase
    .from("complaints")
    .select("id, status")
    .eq("id", complaintId)
    .is("deleted_at", null)
    .maybeSingle();
  if (loadError) throw loadError;
  if (!existing) throw new ComplaintActionError("staffComplaints.errors.notFound");
  // Web: a move to the current status is a no-op.
  if (existing.status === target) return false;
  if (!isAllowedTransition(existing.status, target)) throw new ComplaintActionError("staffComplaints.errors.statusChanged");

  const patch: TablesUpdate<"complaints"> =
    target === "RESOLVED" ? { status: target, resolution_summary: summary, resolved_by: userId } : { status: target };
  const { data: updated, error } = await supabase
    .from("complaints")
    .update(patch)
    .eq("id", complaintId)
    .eq("status", existing.status)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (updated) return true;
  // 0 rows: either someone changed it meanwhile, or RLS (block scope) refused.
  const { data: now } = await supabase.from("complaints").select("status").eq("id", complaintId).maybeSingle();
  if (now && now.status !== existing.status) throw new ComplaintActionError("staffComplaints.errors.statusChanged");
  throw new ComplaintActionError("staffComplaints.errors.outsideBlock");
}

export interface StatusMoveInput {
  complaint: Pick<StaffComplaint, "id">;
  target: StaffStatusMove;
  /** Required for RESOLVED (3–2000 characters). */
  summary?: string;
}

/** Start working / Resolve. Resolves `true` when the status changed (false = it already had it). */
export function useSetComplaintStatus(role: StaffRole) {
  const qc = useQueryClient();
  const b22 = useBackendCapability("B22");
  const useB22 = role === "HOSTEL_ADMIN" && b22.status === "available";
  return useMutation<boolean, Error, StatusMoveInput>({
    mutationFn: async ({ complaint, target, summary }) => {
      let cleanSummary: string | null = null;
      if (target === "RESOLVED") {
        const parsed = resolutionSummarySchema.safeParse(summary ?? "");
        if (!parsed.success) throw new ComplaintActionError(firstIssueKey(parsed, "staffComplaints.errors.summaryRequired"));
        cleanSummary = parsed.data;
      }
      if (useB22) {
        try {
          const res = await adminUpdateComplaint(complaint.id, {
            status: target,
            ...(target === "RESOLVED" ? { resolution_summary: cleanSummary } : {}),
          });
          return res.changed.length > 0;
        } catch (e) {
          // Not deployed after all (stale capability): the direct admin write is allowed (contract §5.2).
          if (!isNotDeployedError(e)) throw e;
        }
      }
      return setStatusDirect(complaint.id, target, cleanSummary);
    },
    onSettled: () => invalidateStaffDomains(qc, ["complaints"]),
  });
}

/** A staff reply in the complaint's conversation (1–2000 characters). */
export function useAddStaffComplaintComment(complaint: Pick<StaffComplaint, "id" | "tenant_id" | "property_id"> | null) {
  const qc = useQueryClient();
  return useMutation<void, Error, { body: string }>({
    mutationFn: async ({ body }) => {
      if (!complaint) throw new ComplaintActionError("staffComplaints.errors.notFound");
      const parsed = complaintCommentSchema.safeParse({ body });
      if (!parsed.success) throw new ComplaintActionError(firstIssueKey(parsed, "complaints.chat.errors.empty"));
      const userId = await requireUserId();
      const { error } = await supabase.from("complaint_comments").insert({
        tenant_id: complaint.tenant_id,
        property_id: complaint.property_id,
        complaint_id: complaint.id,
        author_user_id: userId,
        body: parsed.data.body,
      });
      if (error) throw error;
    },
    onSettled: () => invalidateStaffDomains(qc, ["complaints"]),
  });
}

/** Hostel Admin reopen override (web reopenComplaintWithOverride). */
export function useReopenOverride() {
  const qc = useQueryClient();
  return useMutation<void, Error, { complaintId: string; reason: string }>({
    mutationFn: async ({ complaintId, reason }) => {
      const parsed = reopenOverrideReasonSchema.safeParse(reason);
      if (!parsed.success) throw new ComplaintActionError(firstIssueKey(parsed, "staffComplaints.errors.reasonRequired"));
      const { error } = await supabase.rpc("fn_admin_reopen_complaint", {
        p_complaint_id: complaintId,
        p_reason: parsed.data,
      });
      if (error) throw error;
    },
    onSettled: () => invalidateStaffDomains(qc, ["complaints"]),
  });
}

/**
 * Hostel Admin Assign / Reassign warden through B22 `fn_admin_update_complaint`
 * (web saveAdminComplaint update branch, audit server-side); the patch type
 * only allows status / resolution summary / assignee (CMP1). No direct-update
 * fallback: contract §5.2 B22 keeps Assign on web until the RPC is deployed,
 * so a NotDeployedError surfaces as "Continue on web".
 * Resolves the changed keys (empty = nothing changed). Nothing optimistic.
 */
export function useAdminUpdateComplaint() {
  const qc = useQueryClient();
  return useMutation<string[], Error, { complaintId: string; patch: AdminComplaintPatch }>({
    mutationFn: async ({ complaintId, patch }) => {
      if (Object.keys(patch).length === 0) return [];
      const res = await adminUpdateComplaint(complaintId, patch);
      return res.changed;
    },
    onSettled: () => invalidateStaffDomains(qc, ["complaints"]),
  });
}
