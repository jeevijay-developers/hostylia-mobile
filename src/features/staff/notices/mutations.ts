/**
 * Staff Notices writes. Nothing is optimistic; every success refreshes the
 * "notices" domain (list, counts, the open notice).
 *
 * B7 (`publish-notice`) once deployed: publish / edit / archive / restore /
 * delete, validated server-side exactly like web notice.functions.ts, written
 * with the caller's JWT, publish idempotent on `idempotency_key`
 * (`notices.client_request_id`).
 *
 * Fallback (contract §5.2, B7 not deployed or answering "not deployed"),
 * direct writes under the live policies (insert: author + can_manage_notices;
 * update: author or Hostel Admin), with web's phase rules:
 * - Publish: channels In-app only; the row is inserted as SCHEDULED with
 *   publish_at = now (or the picked time), so the 5-minute scheduler
 *   (fn_publish_scheduled_notices) fans it out ("goes out within 5
 *   minutes"). The notice id is the compose intent's UUID, so a retry that
 *   hits the primary key (23505) is a replay, not a second notice. CUSTOM:
 *   individual residents only (no blocks): inserted as DRAFT, recipients
 *   added (ON CONFLICT DO NOTHING, so a replay can finish them), then
 *   switched to SCHEDULED; a failed recipient insert discards the draft.
 * - Edit: wording / category / priority always; audience, channels and the
 *   publish time only while SCHEDULED (a new time re-queues it as
 *   SCHEDULED); expiry unless ARCHIVED. The recipient list of a CUSTOM
 *   notice cannot change here (no delete policy on notice_recipients).
 * - Archive: SCHEDULED → CANCELLED, ACTIVE → EXPIRED with expires_at = now.
 * - Restore: a notice that went out → PUBLISHED with the new expiry; one that
 *   never did → SCHEDULED at a future time (CUSTOM keeps its stored list,
 *   which must not be empty).
 * - Delete: soft delete (deleted_at); a not-yet-sent notice is also cancelled.
 * Every update is guarded on the status it was read with, so a concurrent
 * change is reported (NOTICE_CHANGED) instead of overwritten.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";

import type { CapabilityStatus } from "@/lib/backend-capabilities";
import {
  EdgeFunctionError,
  isNotDeployedError,
  noticeArchive,
  noticeDelete,
  noticeEdit,
  noticePublish,
  noticeRestore,
  type NoticePublishResult,
} from "@/lib/db.pending";
import { supabase, type TablesUpdate } from "@/lib/supabase";
import {
  noticeContentSchema,
  noticeDeliverySchema,
  type NoticeAudience,
  type NoticeCategory,
  type NoticeChannel,
  type NoticePriority,
} from "@/schemas/notice";

import { invalidateStaffDomains } from "../keys";
import { NoticeActionError, PENDING_STATUSES, wasPublished, type NoticePhase, type StaffNotice } from "./model";

export interface NoticeWriteScope {
  tenantId: string | null;
  propertyId: string | null;
}

async function requireUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new NoticeActionError("staffNotices.errors.session");
  return userId;
}

const iso = (ms: number | null) => (ms === null ? null : new Date(ms).toISOString());

/** Try B7 unless it is known to be missing; `null` = use the fallback. */
async function viaB7<T>(b7: CapabilityStatus, run: () => Promise<T>): Promise<{ value: T } | null> {
  if (b7 === "unavailable") return null;
  try {
    return { value: await run() };
  } catch (e) {
    if (isNotDeployedError(e)) return null;
    throw e;
  }
}

function hasCode(e: unknown, code: string): boolean {
  return e instanceof EdgeFunctionError && e.code === code;
}

/** Guarded update: 0 rows means someone changed (or removed) the notice meanwhile. */
async function updateNotice(id: string, patch: TablesUpdate<"notices">, guard: readonly string[]): Promise<void> {
  const { data, error } = await supabase
    .from("notices")
    .update(patch)
    .eq("id", id)
    .is("deleted_at", null)
    .in("status", [...guard])
    .select("id");
  if (error) throw error;
  if (!data || data.length === 0) throw new NoticeActionError("staffNotices.errors.NOTICE_CHANGED");
}

function guardFor(notice: StaffNotice, phase: NoticePhase): readonly string[] {
  if (phase === "SCHEDULED") return PENDING_STATUSES;
  if (phase === "ACTIVE") return ["PUBLISHED"];
  return [notice.status];
}

// ─── Publish ────────────────────────────────────────────────────────────────

export interface PublishNoticeInput {
  title: string;
  body: string;
  priority: NoticePriority;
  category: NoticeCategory;
  audience: NoticeAudience;
  channels: readonly NoticeChannel[];
  customStudentIds: readonly string[];
  customBlockIds: readonly string[];
  publishNow: boolean;
  publishAtMs: number | null;
  expiresAtMs: number | null;
  /** One UUID per compose intent, reused on retry. */
  idempotencyKey: string;
}

function parseContent(input: { title: string; body: string; priority: NoticePriority; category: NoticeCategory }) {
  const parsed = noticeContentSchema.safeParse(input);
  if (!parsed.success) throw new NoticeActionError(parsed.error.issues[0]?.message ?? "staffNotices.errors.VALIDATION_FAILED");
  return parsed.data;
}

async function publishFallback(scope: { tenantId: string; propertyId: string }, input: PublishNoticeInput): Promise<NoticePublishResult> {
  if (input.channels.some((c) => c !== "IN_APP")) throw new NoticeActionError("staffNotices.errors.NOTICE_CHANNEL_UNAVAILABLE");
  if (input.audience === "CUSTOM" && input.customBlockIds.length > 0) {
    throw new NoticeActionError("staffNotices.errors.fallbackBlocks");
  }
  if (input.audience === "CUSTOM" && input.customStudentIds.length === 0) {
    throw new NoticeActionError("staffNotices.errors.NOTICE_NO_RECIPIENTS");
  }
  const userId = await requireUserId();
  const isCustom = input.audience === "CUSTOM";
  const publishAt = input.publishNow ? new Date().toISOString() : iso(input.publishAtMs);
  const id = input.idempotencyKey;
  let replayed = false;

  const { error: insertError } = await supabase.from("notices").insert({
    id,
    tenant_id: scope.tenantId,
    property_id: scope.propertyId,
    title: input.title,
    body: input.body,
    priority: input.priority,
    category: input.category,
    audience_type: input.audience,
    channels: ["IN_APP"],
    status: isCustom ? "DRAFT" : "SCHEDULED",
    publish_at: publishAt,
    expires_at: iso(input.expiresAtMs),
    created_by: userId,
  });
  if (insertError) {
    if (insertError.code !== "23505") throw insertError;
    // Same intent sent again: the first attempt's row is the notice.
    replayed = true;
  }

  if (isCustom) {
    const { data: current } = await supabase.from("notices").select("status").eq("id", id).maybeSingle();
    if (!current) throw new NoticeActionError("staffNotices.errors.NOTICE_CHANGED");
    if (current.status === "DRAFT") {
      const { error: recipientsError } = await supabase.from("notice_recipients").upsert(
        input.customStudentIds.map((studentId) => ({
          notice_id: id,
          student_id: studentId,
          tenant_id: scope.tenantId,
          property_id: scope.propertyId,
        })),
        { onConflict: "notice_id,student_id", ignoreDuplicates: true },
      );
      if (recipientsError) {
        // Never leave a half-made draft behind.
        await supabase
          .from("notices")
          .update({ status: "CANCELLED", deleted_at: new Date().toISOString() })
          .eq("id", id)
          .eq("status", "DRAFT");
        throw new NoticeActionError("staffNotices.errors.NOTICE_AUDIENCE_INVALID", recipientsError.message);
      }
      await updateNotice(id, { status: "SCHEDULED" }, ["DRAFT"]);
    }
  }

  return {
    noticeId: id,
    status: "SCHEDULED",
    replayed,
    recipientCount: isCustom ? input.customStudentIds.length : null,
    delivered: null,
  };
}

export function usePublishNotice(scope: NoticeWriteScope, b7: CapabilityStatus) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: PublishNoticeInput): Promise<NoticePublishResult> => {
      const { tenantId, propertyId } = scope;
      if (!tenantId || !propertyId) throw new NoticeActionError("staffNotices.errors.scope");
      const content = parseContent(input);
      const delivery = noticeDeliverySchema.safeParse({
        audience: input.audience,
        channels: [...input.channels],
        customStudentIds: [...input.customStudentIds],
        customBlockIds: [...input.customBlockIds],
      });
      if (!delivery.success) {
        throw new NoticeActionError(delivery.error.issues[0]?.message ?? "staffNotices.errors.VALIDATION_FAILED");
      }
      const values: PublishNoticeInput = { ...input, ...content, channels: delivery.data.channels };
      const viaEf = await viaB7(b7, () =>
        noticePublish({
          tenantId,
          propertyId,
          title: values.title,
          body: values.body,
          priority: values.priority,
          category: values.category,
          audienceType: values.audience,
          channels: values.channels,
          publishNow: values.publishNow,
          publishAt: values.publishNow ? null : iso(values.publishAtMs),
          expiresAt: iso(values.expiresAtMs),
          customStudentIds: values.audience === "CUSTOM" ? values.customStudentIds : [],
          customBlockIds: values.audience === "CUSTOM" ? values.customBlockIds : [],
          idempotencyKey: values.idempotencyKey,
        }),
      );
      return viaEf ? viaEf.value : publishFallback({ tenantId, propertyId }, values);
    },
    onSettled: () => invalidateStaffDomains(qc, ["notices"]),
  });
}

// ─── Edit ───────────────────────────────────────────────────────────────────

export interface EditNoticeInput {
  notice: StaffNotice;
  phase: NoticePhase;
  title: string;
  body: string;
  priority: NoticePriority;
  category: NoticeCategory;
  /** Only while SCHEDULED; undefined = unchanged. */
  audience?: NoticeAudience;
  customRecipients?: { studentIds: readonly string[]; blockIds: readonly string[] };
  channels?: readonly NoticeChannel[];
  publishNow?: boolean;
  publishAtMs?: number;
  /** undefined = unchanged, null = no expiry. */
  expiresAtMs?: number | null;
}

export interface EditNoticeResult {
  /** A send-now went out at once (B7) or waits for the scheduler's next run. */
  publishedNow: boolean;
  queuedForNextRun: boolean;
}

async function editFallback(input: EditNoticeInput): Promise<EditNoticeResult> {
  const { notice, phase } = input;
  if (input.customRecipients) throw new NoticeActionError("staffNotices.errors.fallbackRecipients");
  if (input.audience === "CUSTOM" && notice.audience_type !== "CUSTOM") {
    throw new NoticeActionError("staffNotices.errors.fallbackRecipients");
  }
  const patch: TablesUpdate<"notices"> = {
    title: input.title,
    body: input.body,
    priority: input.priority,
    category: input.category,
  };
  let queued = false;
  if (phase === "SCHEDULED") {
    if (input.audience !== undefined) patch.audience_type = input.audience;
    if (input.channels !== undefined) {
      const added = input.channels.filter((c) => c !== "IN_APP" && !notice.channels.includes(c));
      if (added.length > 0) throw new NoticeActionError("staffNotices.errors.NOTICE_CHANNEL_UNAVAILABLE");
      patch.channels = [...input.channels];
    }
    if (input.publishNow) {
      patch.publish_at = new Date().toISOString();
      patch.status = "SCHEDULED";
      queued = true;
    } else if (input.publishAtMs !== undefined) {
      patch.publish_at = new Date(input.publishAtMs).toISOString();
      patch.status = "SCHEDULED";
    }
  }
  if (phase !== "ARCHIVED" && input.expiresAtMs !== undefined) patch.expires_at = iso(input.expiresAtMs);
  await updateNotice(notice.id, patch, guardFor(notice, phase));
  return { publishedNow: false, queuedForNextRun: queued };
}

export function useEditNotice(b7: CapabilityStatus) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: EditNoticeInput): Promise<EditNoticeResult> => {
      const content = parseContent(input);
      const values = { ...input, ...content };
      const viaEf = await viaB7(b7, () =>
        noticeEdit({
          noticeId: values.notice.id,
          title: values.title,
          body: values.body,
          priority: values.priority,
          category: values.category,
          audienceType: values.audience,
          customRecipients: values.customRecipients,
          channels: values.channels,
          publishNow: values.publishNow,
          publishAt: values.publishAtMs !== undefined ? new Date(values.publishAtMs).toISOString() : undefined,
          expiresAt: values.expiresAtMs === undefined ? undefined : iso(values.expiresAtMs),
        }),
      );
      if (viaEf) {
        return { publishedNow: viaEf.value.publishedNow, queuedForNextRun: !!values.publishNow && !viaEf.value.publishedNow };
      }
      return editFallback(values);
    },
    onSettled: () => invalidateStaffDomains(qc, ["notices"]),
  });
}

// ─── Archive / restore / delete ─────────────────────────────────────────────

export function useArchiveNotice(b7: CapabilityStatus) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ notice, phase }: { notice: StaffNotice; phase: NoticePhase }): Promise<"CANCELLED" | "EXPIRED"> => {
      if (phase === "ARCHIVED") return notice.status === "CANCELLED" ? "CANCELLED" : "EXPIRED";
      try {
        const viaEf = await viaB7(b7, () => noticeArchive(notice.id));
        if (viaEf) return viaEf.value.archivedAs;
      } catch (e) {
        // A retry after a lost response: it is archived, which is what was asked.
        if (hasCode(e, "NOTICE_ALREADY_ARCHIVED")) return phase === "SCHEDULED" ? "CANCELLED" : "EXPIRED";
        throw e;
      }
      if (phase === "SCHEDULED") {
        await updateNotice(notice.id, { status: "CANCELLED" }, PENDING_STATUSES);
        return "CANCELLED";
      }
      await updateNotice(notice.id, { status: "EXPIRED", expires_at: new Date().toISOString() }, ["PUBLISHED"]);
      return "EXPIRED";
    },
    onSettled: () => invalidateStaffDomains(qc, ["notices"]),
  });
}

export interface RestoreNoticeInput {
  notice: StaffNotice;
  /** Required (future) for a notice that never went out. */
  publishAtMs: number | null;
  expiresAtMs: number | null;
}

export function useRestoreNotice(b7: CapabilityStatus) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ notice, publishAtMs, expiresAtMs }: RestoreNoticeInput): Promise<"PUBLISHED" | "SCHEDULED"> => {
      const sent = wasPublished(notice);
      if (!sent && publishAtMs === null) throw new NoticeActionError("staffNotices.errors.NOTICE_TIME_INVALID");
      const viaEf = await viaB7(b7, () =>
        noticeRestore({
          noticeId: notice.id,
          expiresAt: iso(expiresAtMs),
          ...(sent ? {} : { publishAt: iso(publishAtMs) }),
        }),
      );
      if (viaEf) return viaEf.value.restoredTo;
      if (sent) {
        await updateNotice(notice.id, { status: "PUBLISHED", expires_at: iso(expiresAtMs) }, [notice.status]);
        return "PUBLISHED";
      }
      if (notice.audience_type === "CUSTOM" && (notice.recipientCount ?? 0) === 0) {
        throw new NoticeActionError("staffNotices.errors.NOTICE_NO_RECIPIENTS");
      }
      await updateNotice(
        notice.id,
        { status: "SCHEDULED", publish_at: iso(publishAtMs), expires_at: iso(expiresAtMs) },
        [notice.status],
      );
      return "SCHEDULED";
    },
    onSettled: () => invalidateStaffDomains(qc, ["notices"]),
  });
}

export function useDeleteNotice(b7: CapabilityStatus) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ notice, phase }: { notice: StaffNotice; phase: NoticePhase }): Promise<void> => {
      const viaEf = await viaB7(b7, () => noticeDelete(notice.id));
      if (viaEf) return;
      const patch: TablesUpdate<"notices"> = { deleted_at: new Date().toISOString() };
      if (phase === "SCHEDULED") patch.status = "CANCELLED";
      await updateNotice(notice.id, patch, guardFor(notice, phase));
    },
    onSettled: () => invalidateStaffDomains(qc, ["notices"]),
  });
}
