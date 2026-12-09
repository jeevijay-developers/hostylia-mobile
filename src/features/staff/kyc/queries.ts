/**
 * Staff KYC review (web src/lib/property-students.ts usePropertyKycQueue,
 * src/lib/kyc-review.ts useDecideKycDocument, KycDocumentViewButton).
 *
 * - Queue: one property's PENDING student documents, oldest first, paged in
 *   the database. `documents.owner_id` is polymorphic (no FK), so each page's
 *   students are looked up separately (bounded by the page).
 * - Decide: `fn_decide_kyc_document` (row lock, PENDING guard, review
 *   history, audit) — never a direct `documents` update. A rejection needs a
 *   reason (the student sees it). One decision per document at a time: a
 *   second swipe / tap on a document already in flight is ignored.
 * - View: the reviewer's own session resolves the bucket / path (documents
 *   RLS) and signs a 60 s URL (kyc-documents storage policies: admin
 *   tenant-wide, warden per property). The bucket stays private.
 *
 * Shared by the warden Students tab (KYC view), the student detail KYC tab,
 * the Brief and the admin Approvals tab.
 */
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";

import { isNetworkError, userErrorKey } from "@/lib/errors";
import { captureError } from "@/lib/sentry";
import { supabase } from "@/lib/supabase";

import { invalidateStaffDomains, staffKey } from "../keys";

export const KYC_PAGE_SIZE = 20;
const SIGNED_URL_SECONDS = 60;

export interface KycQueueRow {
  documentId: string;
  documentType: string;
  fileName: string | null;
  uploadedAt: string;
  ownerId: string;
  student: { id: string; full_name: string; admission_number: string } | null;
}

interface KycPage {
  rows: KycQueueRow[];
  total: number;
  nextOffset: number | null;
}

export function useKycQueue(tenantId: string | null, propertyId: string | null, enabled = true) {
  return useInfiniteQuery({
    queryKey: staffKey(tenantId, propertyId, "kyc", "queue"),
    enabled: enabled && !!tenantId && !!propertyId,
    initialPageParam: 0,
    getNextPageParam: (last: KycPage) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<KycPage> => {
      if (!tenantId || !propertyId) throw new Error("scope is required");
      const from = pageParam;
      const { data, error, count } = await supabase
        .from("documents")
        .select("id, document_type, original_filename, owner_id, created_at", { count: "exact" })
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .eq("owner_type", "STUDENT")
        .eq("verification_status", "PENDING")
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .order("id")
        .range(from, from + KYC_PAGE_SIZE - 1);
      if (error) throw new Error(error.message);
      const docs = data ?? [];
      const ownerIds = [...new Set(docs.map((d) => d.owner_id))];
      const owners = new Map<string, { id: string; full_name: string; admission_number: string }>();
      if (ownerIds.length > 0) {
        const { data: students, error: studentsError } = await supabase
          .from("students")
          .select("id, full_name, admission_number")
          .in("id", ownerIds);
        if (studentsError) throw new Error(studentsError.message);
        for (const s of students ?? []) owners.set(s.id, s);
      }
      const total = count ?? 0;
      const next = from + docs.length;
      return {
        total,
        nextOffset: docs.length === KYC_PAGE_SIZE && next < total ? next : null,
        rows: docs.map((d) => ({
          documentId: d.id,
          documentType: d.document_type,
          fileName: d.original_filename,
          uploadedAt: d.created_at,
          ownerId: d.owner_id,
          student: owners.get(d.owner_id) ?? null,
        })),
      };
    },
  });
}

/** Pending count for tab badges / segment labels (one head read). */
export function useKycPendingCount(tenantId: string | null, propertyId: string | null, enabled = true) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "kyc", "count"),
    enabled: enabled && !!tenantId && !!propertyId,
    staleTime: 30_000,
    queryFn: async (): Promise<number> => {
      if (!tenantId || !propertyId) return 0;
      const { count, error } = await supabase
        .from("documents")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .eq("owner_type", "STUDENT")
        .eq("verification_status", "PENDING")
        .is("deleted_at", null);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });
}

/**
 * One student document of the property, any status (KYC_SUBMITTED deep link:
 * `document_id`). `pending` is false once someone already decided it.
 */
export function useKycFocusDocument(tenantId: string | null, propertyId: string | null, documentId: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "kyc", "document", documentId),
    enabled: !!tenantId && !!propertyId && !!documentId,
    queryFn: async (): Promise<{ row: KycQueueRow; pending: boolean } | null> => {
      if (!tenantId || !propertyId || !documentId) return null;
      const { data: d, error } = await supabase
        .from("documents")
        .select("id, document_type, original_filename, owner_id, created_at, verification_status")
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .eq("owner_type", "STUDENT")
        .eq("id", documentId)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!d) return null;
      const { data: s, error: sError } = await supabase
        .from("students")
        .select("id, full_name, admission_number")
        .eq("id", d.owner_id)
        .maybeSingle();
      if (sError) throw new Error(sError.message);
      return {
        pending: d.verification_status === "PENDING",
        row: {
          documentId: d.id,
          documentType: d.document_type,
          fileName: d.original_filename,
          uploadedAt: d.created_at,
          ownerId: d.owner_id,
          student: s ?? null,
        },
      };
    },
  });
}

export type KycDecision = "VERIFIED" | "REJECTED";

export interface DecideKycInput {
  documentId: string;
  /** The student who owns the document (documents.owner_id). */
  ownerId: string;
  decision: KycDecision;
  /** Required when rejecting; shown to the student. */
  reason?: string;
}

/** Thrown for a decision the hook refused before calling the server. */
export class KycDecisionError extends Error {
  /** i18n key. */
  readonly key: string;
  constructor(key: string) {
    super(key);
    this.name = "KycDecisionError";
    this.key = key;
  }
}

/**
 * `fn_decide_kyc_document` raises plain-text exceptions (web
 * 20261119130556 / 20261208090300). The ones a reviewer can hit map to en.json
 * copy; anything else stays a plain Error (generic copy, sent to Sentry).
 */
const KYC_DECISION_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/already been reviewed/i, "staffKyc.alreadyDecided"],
  [/not authorized to review/i, "staffKyc.errors.forbidden"],
  [/^document not found/i, "staffKyc.errors.notFound"],
  [/reason is required to reject/i, "staffKyc.errors.reasonRequired"],
];

function kycDecisionError(message: string): Error {
  const key = KYC_DECISION_PATTERNS.find(([re]) => re.test(message))?.[1];
  return key ? new KycDecisionError(key) : new Error(message);
}

/** en.json key for a failed decision: the mapped reason, else offline / generic. Never server text (QA UX-1). */
export function kycDecisionMessageKey(e: unknown): string {
  return e instanceof KycDecisionError ? e.key : userErrorKey(e, "common.errorGeneric");
}

/**
 * Approve / reject one document. `decide` resolves after the server answered
 * AND the queues refetched, so a decided row cannot be acted on again;
 * `isBusy(id)` is true for a document in flight (swipe and buttons disable).
 */
export function useDecideKycDocument() {
  const qc = useQueryClient();
  const inFlight = useRef(new Set<string>());
  const [busy, setBusy] = useState<ReadonlySet<string>>(() => new Set());

  const mutation = useMutation({
    mutationFn: async ({ documentId, decision, reason }: DecideKycInput) => {
      const trimmed = reason?.trim() ?? "";
      if (decision === "REJECTED" && trimmed.length === 0) throw new KycDecisionError("staffKyc.errors.reasonRequired");
      const { error } = await supabase.rpc("fn_decide_kyc_document", {
        p_document_id: documentId,
        p_decision: decision,
        ...(decision === "REJECTED" ? { p_rejection_reason: trimmed } : {}),
      });
      // "This document has already been reviewed" (another reviewer won) → staffKyc.alreadyDecided.
      if (error) throw kycDecisionError(error.message);
    },
    onError: (e) => {
      if (e instanceof KycDecisionError || isNetworkError(e)) return;
      captureError(e, { where: "staff.kyc.decide" });
    },
    // Refresh on success AND failure: a failure is often "already reviewed".
    onSettled: (_data, _error, { ownerId }) =>
      Promise.all([
        invalidateStaffDomains(qc, ["kyc"]),
        qc.invalidateQueries({ queryKey: ["kyc-pending-queue"] }),
        qc.invalidateQueries({ queryKey: ["kyc-complete", ownerId] }),
        qc.invalidateQueries({ queryKey: ["student-docs-status", ownerId] }),
      ]),
  });

  const { mutateAsync } = mutation;
  const decide = useCallback(
    async (input: DecideKycInput): Promise<"done" | "ignored"> => {
      if (inFlight.current.has(input.documentId)) return "ignored";
      inFlight.current.add(input.documentId);
      setBusy(new Set(inFlight.current));
      try {
        await mutateAsync(input);
        return "done";
      } finally {
        inFlight.current.delete(input.documentId);
        setBusy(new Set(inFlight.current));
      }
    },
    [mutateAsync],
  );

  return { decide, isBusy: (documentId: string) => busy.has(documentId), isAnyBusy: busy.size > 0 };
}

export type KycFileKind = "image" | "pdf" | "other";

export interface SignedKycDocument {
  url: string;
  kind: KycFileKind;
  mimeType: string;
  fileName: string | null;
}

/** Resolves and signs one document for viewing (60 s URL, reviewer's session). */
export async function signKycDocument(documentId: string): Promise<SignedKycDocument> {
  const { data: doc, error } = await supabase
    .from("documents")
    .select("storage_bucket, storage_path, mime_type, original_filename")
    .eq("id", documentId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw new KycDecisionError("staffKyc.viewer.loadFailed");
  if (!doc) throw new KycDecisionError("staffKyc.viewer.notFound");
  const path = doc.storage_path.replace(/^\/+/, "").trim();
  if (!path) throw new KycDecisionError("staffKyc.viewer.notFound");
  const { data: signed, error: signError } = await supabase.storage
    .from(doc.storage_bucket || "kyc-documents")
    .createSignedUrl(path, SIGNED_URL_SECONDS);
  if (signError || !signed?.signedUrl) {
    throw new KycDecisionError(
      /not found/i.test(signError?.message ?? "") ? "staffKyc.viewer.notFound" : "staffKyc.viewer.loadFailed",
    );
  }
  const mime = (doc.mime_type ?? "").toLowerCase();
  const lowerName = (doc.original_filename ?? path).toLowerCase();
  const kind: KycFileKind =
    mime.startsWith("image/") || /\.(jpe?g|png|webp)$/.test(lowerName)
      ? "image"
      : mime === "application/pdf" || lowerName.endsWith(".pdf")
        ? "pdf"
        : "other";
  return { url: signed.signedUrl, kind, mimeType: mime, fileName: doc.original_filename };
}
