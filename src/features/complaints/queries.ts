/**
 * Student complaint data (web src/components/student/complaints/queries.ts,
 * details/queries.ts, help/queries.ts and create-complaint.ts).
 *
 * Every write is one web makes with the STUDENT's own JWT, so RLS and the
 * triggers stay the boundary (no Edge Function exists for these, none is
 * needed):
 * - Create: `complaints` insert (`complaints student self insert` =
 *   can_student_edit_complaints: own row + `student_complaints_edit` + KYC
 *   verified). Triggers fill the number, SLA, priority (never sent: CMP1
 *   classifies it from the title + description; before CMP1 the column
 *   default becomes the category default) and the warden assignment.
 *   `created_by` = the student (B10 needs it). The content is immutable
 *   once inserted (CMP1), so there is no edit write.
 * - Photos: storage + `documents` insert (see photos.ts), rollback via B10.
 * - Comment: `complaint_comments` insert (`complaint comments student insert`).
 * - Reopen: `status = REOPENED` where status = RESOLVED (guard trigger: own,
 *   inside reopen_until), then the reason as a comment.
 * - Rate: `rating`, `rating_comment` on a RESOLVED / CLOSED complaint.
 * Students can never cancel, close or resolve (guard trigger), so there is
 * no such write.
 *
 * Live updates: `complaints` is in the realtime publication (one channel in
 * the student tabs layout); `complaint_comments` is not, so staff replies
 * arrive through the COMPLAINT_MESSAGE notification (src/lib/notifications.ts)
 * plus a 30 s poll while the conversation is on screen (web).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId } from "react";

import { useWorkspace } from "@/features/auth/use-workspace";
import { StorageUploadError } from "@/lib/storage-upload";
import { useActiveTenantId } from "@/lib/student-queries";
import { nextChannelSuffix, useRealtimeGate } from "@/lib/app-active";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { callPendingRpc, isNotDeployedError } from "@/lib/db.pending";
import { supabase } from "@/lib/supabase";
import {
  complaintCommentSchema,
  complaintFormSchema,
  complaintRatingSchema,
  type ComplaintFormInput,
} from "@/schemas/complaint";

import { complaintKeys, isComplaintQueryKey } from "./keys";
import {
  COMPLAINT_MEDIA_BUCKET,
  MAX_COMPLAINT_PHOTOS,
  STUDENT_COMPLAINT_COLUMNS,
  complaintErrorKey,
  toStudentComplaint,
  type ComplaintAttachment,
  type ComplaintCategory,
  type ComplaintComment,
  type ComplaintFeedRow,
  type StudentComplaint,
} from "./model";
import { attachComplaintPhoto, rollbackFailedComplaint, type PickedPhoto } from "./photos";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidComplaintId(id: string | null | undefined): id is string {
  return typeof id === "string" && UUID_RE.test(id);
}

/** Newest complaints loaded for the list (the student's own; web loads all). */
export const MY_COMPLAINTS_LIMIT = 200;
/**
 * Web COMMENTS_POLL_MS. Before B24 comments are not in the realtime publication, so the open
 * conversation polls; with B24 it listens on complaint_comments instead (see useComplaintComments).
 */
const COMMENTS_POLL_MS = 30_000;
/** Web ATTACHMENT_URL_SECONDS: signed for 5 min, re-signed a minute early. */
const PHOTO_URL_SECONDS = 300;

/** A write the app explains with a translated message (`key`). */
export class ComplaintWriteError extends Error {
  readonly key: string;
  constructor(key: string, message?: string) {
    super(message ?? key);
    this.name = "ComplaintWriteError";
    this.key = key;
  }
}

const STORAGE_ERROR_KEYS: Record<StorageUploadError["reason"], string | null> = {
  too_large: "complaints.errors.photoTooLarge",
  unsupported: "complaints.errors.photoType",
  forbidden: "complaints.errors.forbidden",
  storage: null,
};

export function complaintWriteErrorKey(e: unknown, fallbackKey: string): string {
  if (e instanceof ComplaintWriteError) return e.key;
  if (e instanceof StorageUploadError) return STORAGE_ERROR_KEYS[e.reason] ?? fallbackKey;
  return complaintErrorKey(e, fallbackKey);
}

// ─── Reads ──────────────────────────────────────────────────────────────────

export function useComplaintCategories(propertyId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: complaintKeys.categories(tenantId, propertyId),
    enabled: !!propertyId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<ComplaintCategory[]> => {
      if (!propertyId) return [];
      const { data, error } = await supabase
        .from("complaint_categories")
        .select("id, name, description, default_priority, sla_minutes, display_order")
        .eq("property_id", propertyId)
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("display_order");
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

function toComplaints(rows: readonly ComplaintFeedRow[] | null): StudentComplaint[] {
  return (rows ?? []).map(toStudentComplaint).filter((c): c is StudentComplaint => c !== null);
}

/** The student's own complaints, newest first (v_complaints_feed; shared by the tab, Home badge and detail placeholder). */
export function useMyComplaints(studentId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: complaintKeys.list(tenantId, studentId),
    enabled: !!studentId,
    queryFn: async (): Promise<StudentComplaint[]> => {
      if (!studentId) return [];
      const { data, error } = await supabase
        .from("v_complaints_feed")
        .select(STUDENT_COMPLAINT_COLUMNS)
        .eq("student_id", studentId)
        .order("created_at", { ascending: false })
        .limit(MY_COMPLAINTS_LIMIT);
      if (error) throw new Error(error.message);
      return toComplaints(data);
    },
  });
}

/** One complaint; RLS returns no row for someone else's → null ("not found"). */
export function useMyComplaint(studentId: string | null | undefined, complaintId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  const qc = useQueryClient();
  const isValid = isValidComplaintId(complaintId);
  return useQuery({
    queryKey: complaintKeys.detail(tenantId, studentId, isValid ? complaintId : ""),
    enabled: !!studentId && isValid,
    placeholderData: () =>
      qc
        .getQueryData<StudentComplaint[]>(complaintKeys.list(tenantId, studentId))
        ?.find((c) => c.id === complaintId),
    queryFn: async (): Promise<StudentComplaint | null> => {
      if (!studentId || !isValidComplaintId(complaintId)) return null;
      const { data, error } = await supabase
        .from("v_complaints_feed")
        .select(STUDENT_COMPLAINT_COLUMNS)
        .eq("id", complaintId)
        .eq("student_id", studentId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? toStudentComplaint(data) : null;
    },
  });
}

/** `reopened_at` is on the table but not in the view (web useComplaintReopenedAt). */
export function useComplaintReopenedAt(studentId: string | null | undefined, complaintId: string) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: complaintKeys.reopenedAt(tenantId, studentId, complaintId),
    enabled: !!studentId && isValidComplaintId(complaintId),
    queryFn: async (): Promise<string | null> => {
      const { data, error } = await supabase
        .from("complaints")
        .select("reopened_at")
        .eq("id", complaintId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data?.reopened_at ?? null;
    },
  });
}

/**
 * Who filed the complaint (`created_by`; not in the view). A parent sees
 * "Raised by you" on their own, and may add photos only to those (B14
 * `can_guardian_attach_complaint_document` requires created_by = them).
 * Filtered by the child too, so it never reads another student's row.
 */
export function useComplaintCreatedBy(studentId: string | null | undefined, complaintId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: complaintKeys.createdBy(tenantId, studentId, complaintId ?? ""),
    enabled: !!studentId && isValidComplaintId(complaintId),
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<string | null> => {
      if (!studentId || !isValidComplaintId(complaintId)) return null;
      const { data, error } = await supabase
        .from("complaints")
        .select("created_by")
        .eq("id", complaintId)
        .eq("student_id", studentId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data?.created_by ?? null;
    },
  });
}

/**
 * Which student a complaint belongs to, read under RLS by id only (a parent
 * gets a row only for a child whose complaints they may view). Used when a
 * notification names a complaint that is not the current child's
 * (COMPLAINT_RESOLVED_SUBMITTER carries no `student_id`); the caller still
 * checks the id against the linked list before switching.
 */
export function useComplaintOwner(
  scopeStudentId: string | null | undefined,
  complaintId: string | null | undefined,
  enabled: boolean,
) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: complaintKeys.owner(tenantId, scopeStudentId, complaintId ?? ""),
    enabled: enabled && !!tenantId && isValidComplaintId(complaintId),
    staleTime: 60_000,
    queryFn: async (): Promise<string | null> => {
      if (!isValidComplaintId(complaintId)) return null;
      const { data, error } = await supabase
        .from("v_complaints_feed")
        .select("student_id")
        .eq("id", complaintId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data?.student_id ?? null;
    },
  });
}

/**
 * Who resolved it (web useResolvedByLabel): "Hostylia support" for a super
 * admin, else the profile name when RLS lets the student read it (usually
 * not: profiles are self-only), else null → "the hostel team".
 */
/**
 * Whether a platform Super Admin resolved this complaint. The role helpers only answer a client
 * about itself (backend migration 20261208092700, capability BWR6), so this asks
 * fn_complaint_resolved_by_support, which answers for a complaint the caller can read. Before that
 * migration is deployed the function is missing and is_super_admin still answers about others.
 */
export async function fetchResolvedBySupport(complaintId: string, resolvedBy: string): Promise<boolean> {
  try {
    return await callPendingRpc("fn_complaint_resolved_by_support", { _complaint_id: complaintId }, (raw) => raw === true);
  } catch (e) {
    if (!isNotDeployedError(e)) return false;
  }
  const { data } = await supabase.rpc("is_super_admin", { _user_id: resolvedBy });
  return data === true;
}

export function useResolvedByLabel(
  studentId: string | null | undefined,
  complaintId: string | null | undefined,
  resolvedBy: string | null | undefined,
) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: complaintKeys.resolvedBy(tenantId, studentId, resolvedBy ?? ""),
    enabled: !!resolvedBy && !!complaintId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<{ kind: "support" } | { kind: "name"; name: string } | null> => {
      if (!resolvedBy || !complaintId) return null;
      if (await fetchResolvedBySupport(complaintId, resolvedBy)) return { kind: "support" };
      const { data } = await supabase.from("profiles").select("full_name").eq("id", resolvedBy).maybeSingle();
      const name = data?.full_name?.trim();
      return name ? { kind: "name", name } : null;
    },
  });
}

/** Bed code for the location row ("beds student self read": own allocations only). */
export function useComplaintBedCode(studentId: string | null | undefined, bedId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: complaintKeys.bedCode(tenantId, studentId, bedId ?? ""),
    enabled: !!bedId,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<string | null> => {
      if (!bedId) return null;
      const { data, error } = await supabase.from("beds").select("code").eq("id", bedId).maybeSingle();
      if (error) return null;
      return data?.code?.trim() || null;
    },
  });
}

/** Photo metadata (documents owner_type COMPLAINT; RLS `documents student complaint read`). Paths never leave this hook. */
export function useComplaintAttachments(studentId: string | null | undefined, complaintId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: complaintKeys.attachments(tenantId, studentId, complaintId ?? ""),
    enabled: !!studentId && isValidComplaintId(complaintId),
    queryFn: async (): Promise<ComplaintAttachment[]> => {
      if (!isValidComplaintId(complaintId)) return [];
      const { data, error } = await supabase
        .from("documents")
        .select("id, original_filename, mime_type, size_bytes, created_at")
        .eq("owner_type", "COMPLAINT")
        .eq("owner_id", complaintId)
        .is("deleted_at", null)
        .order("created_at", { ascending: true });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

/** Signs a short-lived URL for one photo with the student's session (documents + complaint-media RLS). */
export async function signComplaintPhoto(documentId: string, seconds: number = PHOTO_URL_SECONDS): Promise<string> {
  const { data: doc, error } = await supabase
    .from("documents")
    .select("storage_bucket, storage_path")
    .eq("id", documentId)
    .eq("owner_type", "COMPLAINT")
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!doc) throw new ComplaintWriteError("complaints.photos.gone");
  const { data: signed, error: sErr } = await supabase.storage
    .from(doc.storage_bucket || COMPLAINT_MEDIA_BUCKET)
    .createSignedUrl(doc.storage_path, seconds);
  if (sErr || !signed) throw new ComplaintWriteError("complaints.photos.signFailed");
  return signed.signedUrl;
}

/**
 * Signed URL for one photo (web useComplaintAttachmentUrl): 5 minutes,
 * re-signed a minute early while on screen. Enable only when visible.
 */
export function useComplaintPhotoUrl(
  studentId: string | null | undefined,
  documentId: string | null | undefined,
  enabled = true,
) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: complaintKeys.photoUrl(tenantId, studentId, documentId ?? ""),
    enabled: enabled && !!documentId,
    staleTime: (PHOTO_URL_SECONDS - 60) * 1000,
    gcTime: PHOTO_URL_SECONDS * 1000,
    refetchInterval: (PHOTO_URL_SECONDS - 60) * 1000,
    refetchIntervalInBackground: false,
    queryFn: () => {
      if (!documentId) throw new ComplaintWriteError("complaints.photos.gone");
      return signComplaintPhoto(documentId);
    },
  });
}

/**
 * The conversation (v_complaint_comments_feed: anonymous authors' names are
 * nulled by the view). While `isPolling` (on screen): live from complaint_comments
 * once B24 has published it (RLS decides which comments arrive), else polled
 * every 30 s (web).
 */
export function useComplaintComments(
  studentId: string | null | undefined,
  complaintId: string | null | undefined,
  isPolling: boolean,
) {
  const tenantId = useActiveTenantId();
  const qc = useQueryClient();
  const instanceId = useId();
  const isLive = useBackendCapability("B24").status === "available";
  const queryKey = complaintKeys.comments(tenantId, studentId, complaintId ?? "");
  // Closed in the background; resuming refetches what it may have missed.
  const isActive = useRealtimeGate(() => {
    if (isValidComplaintId(complaintId)) {
      void qc.invalidateQueries({ queryKey: complaintKeys.comments(tenantId, studentId, complaintId) });
    }
  });
  const listen = isPolling && isLive && isActive && !!studentId && isValidComplaintId(complaintId);

  useEffect(() => {
    if (!listen || !complaintId) return;
    const key = complaintKeys.comments(tenantId, studentId, complaintId);
    const channel = supabase
      .channel(`complaint-comments-${complaintId}-${instanceId}-${nextChannelSuffix()}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "complaint_comments", filter: `complaint_id=eq.${complaintId}` },
        () => {
          void qc.invalidateQueries({ queryKey: key });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [listen, complaintId, instanceId, qc, studentId, tenantId]);

  return useQuery({
    queryKey,
    enabled: !!studentId && isValidComplaintId(complaintId),
    refetchInterval: isPolling && !isLive ? COMMENTS_POLL_MS : false,
    refetchIntervalInBackground: false,
    queryFn: async (): Promise<ComplaintComment[]> => {
      if (!isValidComplaintId(complaintId)) return [];
      const { data, error } = await supabase
        .from("v_complaint_comments_feed")
        .select("id, author_user_id, author_role, author_full_name, is_anonymous_author, body, created_at")
        .eq("complaint_id", complaintId)
        .order("created_at", { ascending: true });
      if (error) throw new Error(error.message);
      const out: ComplaintComment[] = [];
      for (const r of data ?? []) {
        if (!r.id || !r.created_at) continue;
        out.push({
          id: r.id,
          author_user_id: r.author_user_id,
          author_role: r.author_role,
          author_full_name: r.author_full_name,
          is_anonymous_author: r.is_anonymous_author === true,
          body: r.body ?? "",
          created_at: r.created_at,
        });
      }
      return out;
    },
  });
}

export interface OfficeContact {
  name: string;
  phone: string | null;
  email: string | null;
}

/** The hostel office phone / email (web useHostelContact; RLS properties_select_student). */
export function useOfficeContact(propertyId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: complaintKeys.officeContact(tenantId, propertyId),
    enabled: !!propertyId,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<OfficeContact | null> => {
      if (!propertyId) return null;
      const { data, error } = await supabase
        .from("properties")
        .select("name, phone, email")
        .eq("id", propertyId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      const clean = (v: string | null | undefined) => v?.trim() || null;
      return { name: data.name, phone: clean(data.phone), email: clean(data.email) };
    },
  });
}

/** `tel:` URL for a stored phone (keeps digits and a leading +). */
export function telUrl(phone: string): string {
  const trimmed = phone.trim();
  return `tel:${trimmed.startsWith("+") ? "+" : ""}${trimmed.replace(/[^\d]/g, "")}`;
}

/**
 * Live status: any change to the student's complaints (assignment, status,
 * resolution, rating on another device) refetches the complaint reads.
 * `complaints` is in the supabase_realtime publication; RLS filters rows.
 */
export function useComplaintsRealtime(studentId: string | null | undefined) {
  const qc = useQueryClient();
  const instanceId = useId();
  // Closed in the background; resuming refetches what it may have missed.
  const isActive = useRealtimeGate(() => {
    void qc.invalidateQueries({ predicate: (q) => isComplaintQueryKey(q.queryKey) });
  });
  useEffect(() => {
    if (!studentId || !isActive) return;
    const channel = supabase
      .channel(`student-complaints-${studentId}-${instanceId}-${nextChannelSuffix()}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "complaints", filter: `student_id=eq.${studentId}` },
        () => {
          void qc.invalidateQueries({ predicate: (q) => isComplaintQueryKey(q.queryKey) });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [instanceId, isActive, qc, studentId]);
}

// ─── Writes ─────────────────────────────────────────────────────────────────

/**
 * Who the complaint is for, and who files it.
 * - `student` (default): the student's own complaint, tagged with their open
 *   allocation, optionally anonymous (`complaints student self insert`).
 * - `guardian`: a linked parent raising it on the child's behalf (web
 *   ParentRaiseComplaintCard; `complaints parent insert` = created_by = the
 *   parent + guardian link + `can_create_complaints`). Never anonymous, and no
 *   block / room / bed (web sends none: a parent cannot read the bed ids).
 */
export interface ComplaintStudent {
  id: string;
  tenant_id: string;
  property_id: string;
  allocation: { block_id: string | null; room_id: string | null; bed_id: string | null } | null;
  author?: "student" | "guardian";
}

export interface SubmitComplaintResult {
  id: string;
  /** Photos that could not be attached (the complaint itself was filed). */
  failedPhotos: number;
  /**
   * The first photo failed and the complaint could not be rolled back (B10
   * not deployed, or it refused): the student adds the photos from the detail.
   */
  isPhotoRetryNeeded: boolean;
}

async function requireUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new ComplaintWriteError("complaints.errors.session");
  return userId;
}

function invalidateComplaints(qc: ReturnType<typeof useQueryClient>) {
  void qc.invalidateQueries({ predicate: (q) => isComplaintQueryKey(q.queryKey) });
}

/**
 * Files a complaint for the student (web submitStudentComplaint): block /
 * room / bed from the open allocation, then the photos. When the FIRST photo
 * fails the complaint is rolled back through B10 and the error is thrown
 * (`ComplaintWriteError("complaints.form.errors.photoRolledBack")`), so a
 * retry never files a duplicate.
 */
export function useCreateComplaint(student: ComplaintStudent | null | undefined) {
  const qc = useQueryClient();
  return useMutation<SubmitComplaintResult, Error, { values: ComplaintFormInput; photos: readonly PickedPhoto[] }>({
    mutationFn: async ({ values, photos }) => {
      if (!student) throw new ComplaintWriteError("complaints.errors.noStudent");
      const parsed = complaintFormSchema.parse(values);
      if (photos.length > MAX_COMPLAINT_PHOTOS) throw new ComplaintWriteError("complaints.photos.max");
      const userId = await requireUserId();
      const isGuardian = student.author === "guardian";
      const allocation = isGuardian ? null : student.allocation;

      const { data: inserted, error } = await supabase
        .from("complaints")
        .insert({
          tenant_id: student.tenant_id,
          property_id: student.property_id,
          student_id: student.id,
          block_id: allocation?.block_id ?? null,
          room_id: allocation?.room_id ?? null,
          bed_id: allocation?.bed_id ?? null,
          category_id: parsed.category_id,
          title: parsed.title,
          description: parsed.description,
          is_anonymous: isGuardian ? false : parsed.is_anonymous,
          created_by: userId,
          complaint_number: "", // trigger fills
          sla_due_at: new Date().toISOString(), // trigger overwrites
        })
        .select("id, tenant_id, property_id")
        .single();
      if (error) throw new ComplaintWriteError(complaintErrorKey(error, "complaints.form.errors.submit"), error.message);

      let failedPhotos = 0;
      for (const [index, photo] of photos.entries()) {
        try {
          await attachComplaintPhoto(inserted, photo, index, userId);
        } catch (e) {
          if (index > 0) {
            failedPhotos += 1;
            continue;
          }
          const outcome = await rollbackFailedComplaint(inserted.id);
          if (outcome === "discarded") {
            throw new ComplaintWriteError(
              "complaints.form.errors.photoRolledBack",
              e instanceof Error ? e.message : undefined,
            );
          }
          // Contract §5.2 (B10): keep the complaint; photos are added from it.
          return { id: inserted.id, failedPhotos: photos.length, isPhotoRetryNeeded: true };
        }
      }
      return { id: inserted.id, failedPhotos, isPhotoRetryNeeded: false };
    },
    onSettled: () => invalidateComplaints(qc),
  });
}

/** Adds photos to an existing complaint (B10 fallback "add it from the complaint"). */
export function useAddComplaintPhotos(
  complaint: { id: string; tenant_id: string; property_id: string },
  existingCount: number,
) {
  const qc = useQueryClient();
  return useMutation<{ added: number; failed: number }, Error, readonly PickedPhoto[]>({
    mutationFn: async (photos) => {
      const room = MAX_COMPLAINT_PHOTOS - existingCount;
      if (room <= 0) throw new ComplaintWriteError("complaints.photos.max");
      const userId = await requireUserId();
      let added = 0;
      let failed = 0;
      let lastError: unknown = null;
      for (const [i, photo] of photos.slice(0, room).entries()) {
        try {
          await attachComplaintPhoto(complaint, photo, existingCount + i, userId);
          added += 1;
        } catch (e) {
          failed += 1;
          lastError = e;
        }
      }
      if (added === 0 && lastError) {
        throw new ComplaintWriteError(complaintWriteErrorKey(lastError, "complaints.photos.uploadFailed"));
      }
      return { added, failed };
    },
    onSettled: () => invalidateComplaints(qc),
  });
}

async function insertComment(complaint: { id: string; tenant_id: string; property_id: string }, body: string) {
  const parsed = complaintCommentSchema.parse({ body });
  const userId = await requireUserId();
  const { error } = await supabase.from("complaint_comments").insert({
    tenant_id: complaint.tenant_id,
    property_id: complaint.property_id,
    complaint_id: complaint.id,
    author_user_id: userId,
    body: parsed.body,
  });
  if (error) throw error;
}

/** Comment on the student's own complaint (never optimistic; the list re-reads). */
export function useAddComplaintComment(complaint: { id: string; tenant_id: string; property_id: string }) {
  const qc = useQueryClient();
  return useMutation<void, Error, { body: string }>({
    mutationFn: async ({ body }) => {
      try {
        await insertComment(complaint, body);
      } catch (e) {
        if (e instanceof ComplaintWriteError) throw e;
        throw new ComplaintWriteError(complaintErrorKey(e, "complaints.chat.errors.send"));
      }
    },
    onSettled: () => invalidateComplaints(qc),
  });
}

/**
 * Reopen inside the 48 h window (web useReopenComplaint): `.eq("status",
 * "RESOLVED")` + `.select()` so a repeat tap matches 0 rows instead of
 * re-posting the reason; the reason is then posted as a comment.
 */
export function useReopenComplaint(complaint: { id: string; tenant_id: string; property_id: string }) {
  const qc = useQueryClient();
  return useMutation<{ isReasonSaved: boolean }, Error, { reason: string }>({
    mutationFn: async ({ reason }) => {
      const { data, error } = await supabase
        .from("complaints")
        .update({ status: "REOPENED" })
        .eq("id", complaint.id)
        .eq("status", "RESOLVED")
        .select("id");
      if (error) throw new ComplaintWriteError(complaintErrorKey(error, "complaints.reopen.errors.failed"), error.message);
      if (!data || data.length === 0) throw new ComplaintWriteError("complaints.reopen.errors.changed");
      try {
        await insertComment(complaint, reason);
        return { isReasonSaved: true };
      } catch {
        return { isReasonSaved: false };
      }
    },
    onSettled: () => invalidateComplaints(qc),
  });
}

/** 1..5 stars (+ optional comment) once, on RESOLVED / CLOSED (web useRateComplaint). */
export function useRateComplaint(complaintId: string) {
  const qc = useQueryClient();
  return useMutation<void, Error, { rating: number; comment: string }>({
    mutationFn: async ({ rating, comment }) => {
      const parsed = complaintRatingSchema.parse({ rating, rating_comment: comment });
      const { data, error } = await supabase
        .from("complaints")
        .update({ rating: parsed.rating, rating_comment: parsed.rating_comment })
        .eq("id", complaintId)
        .is("rating", null)
        .select("id");
      if (error) throw new ComplaintWriteError(complaintErrorKey(error, "complaints.rating.errors.failed"), error.message);
      if (!data || data.length === 0) throw new ComplaintWriteError("complaints.rating.errors.changed");
    },
    onSettled: () => invalidateComplaints(qc),
  });
}

/** The signed-in user id (to tell "my" chat bubbles apart). */
export function useCurrentUserId(): string | null {
  return useWorkspace().userId;
}
