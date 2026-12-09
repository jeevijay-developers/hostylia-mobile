/**
 * KYC document rules — PORT of web `src/schemas/student.ts` (KYC section).
 *
 * The hard limits live in three places that must stay in sync (checked
 * read-only against the live project on 2026-12-07):
 * - bucket `kyc-documents`: private, `file_size_limit` 5 MB (5242880),
 *   `allowed_mime_types` image/jpeg, image/png, image/webp, application/pdf;
 * - trigger `fn_validate_kyc_document` (per-type extension + MIME + size, also
 *   checked against the stored object's metadata);
 * - this file (UX only — the server rejects anything that slips through).
 *
 * KYC needs ONE document (web KycUploadForm): any of Aadhaar, College ID,
 * Photo or Other. Once anything is PENDING or VERIFIED the upload locks; a
 * REJECTED-only history re-opens it.
 */
import type { TFunction } from "i18next";

export const KYC_DOCUMENT_TYPES = ["AADHAAR", "COLLEGE_ID", "PHOTO", "OTHER"] as const;
export type KycDocumentType = (typeof KYC_DOCUMENT_TYPES)[number];

export const KYC_BUCKET = "kyc-documents";
export const KYC_MAX_FILE_BYTES = 5 * 1024 * 1024;

export function isKycDocumentType(value: string): value is KycDocumentType {
  return (KYC_DOCUMENT_TYPES as readonly string[]).includes(value);
}

const MIME_BY_EXTENSION: Readonly<Record<string, string>> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
};

export const KYC_DOCUMENT_RULES: Readonly<
  Record<KycDocumentType, { extensions: readonly string[]; mimeTypes: readonly string[]; allowsPdf: boolean }>
> = {
  AADHAAR: {
    extensions: ["jpg", "jpeg", "png", "pdf"],
    mimeTypes: ["image/jpeg", "image/png", "application/pdf"],
    allowsPdf: true,
  },
  COLLEGE_ID: {
    extensions: ["jpg", "jpeg", "png", "pdf"],
    mimeTypes: ["image/jpeg", "image/png", "application/pdf"],
    allowsPdf: true,
  },
  PHOTO: {
    extensions: ["jpg", "jpeg", "png"],
    mimeTypes: ["image/jpeg", "image/png"],
    allowsPdf: false,
  },
  // Flexible: whatever the bucket accepts.
  OTHER: {
    extensions: ["jpg", "jpeg", "png", "webp", "pdf"],
    mimeTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
    allowsPdf: true,
  },
};

export function fileExtension(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  return dot < 0 ? "" : fileName.slice(dot + 1).toLowerCase();
}

/** Pickers sometimes report no MIME type; fall back to the extension (web resolveKycMimeType). */
export function resolveMimeType(fileName: string, reported: string | null | undefined): string {
  if (reported) return reported.toLowerCase();
  return MIME_BY_EXTENSION[fileExtension(fileName)] ?? "";
}

/** Friendly document-type label ("COLLEGE_ID" → "College ID"); unknown types are humanised. */
export function kycTypeLabel(t: TFunction, type: string): string {
  return isKycDocumentType(type)
    ? t(`studentKyc.types.${type}`)
    : type.replace(/_/g, " ");
}

/** "Allowed formats for Aadhaar: JPG, PNG or PDF, up to 5 MB." */
export function kycAllowedLabel(t: TFunction, type: KycDocumentType): string {
  return t("studentKyc.allowed", {
    type: kycTypeLabel(t, type),
    formats: t(`studentKyc.formats.${type}`),
  });
}

export function formatMegabytes(bytes: number): string {
  return (bytes / 1024 / 1024).toFixed(1);
}

/**
 * User-facing reason a file cannot be used for `type`, or null — same order
 * as web `validateKycFile`: extension, MIME, extension/MIME agreement, size.
 */
export function validateKycFile(
  t: TFunction,
  file: { name: string; mimeType: string; size: number },
  type: KycDocumentType,
): string | null {
  const rule = KYC_DOCUMENT_RULES[type];
  const allowed = kycAllowedLabel(t, type);
  const ext = fileExtension(file.name);
  const mime = resolveMimeType(file.name, file.mimeType);
  if (!rule.extensions.includes(ext)) {
    return t("studentKyc.errors.extension", { name: file.name, allowed });
  }
  if (!rule.mimeTypes.includes(mime)) {
    return t("studentKyc.errors.format", { mime: mime || "?", allowed });
  }
  if (MIME_BY_EXTENSION[ext] !== mime) {
    return t("studentKyc.errors.mismatch", { ext, mime, allowed });
  }
  if (file.size <= 0) return t("studentKyc.errors.empty");
  if (file.size > KYC_MAX_FILE_BYTES) {
    return t("studentKyc.errors.tooLarge", { size: formatMegabytes(file.size), allowed });
  }
  return null;
}

/** Storage-safe file name: ASCII letters, digits, dot, dash, underscore; extension kept. */
export function safeStorageFileName(name: string): string {
  const ext = fileExtension(name);
  const base = (ext ? name.slice(0, -(ext.length + 1)) : name)
    .normalize("NFKD")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 60);
  const safeBase = base || "document";
  return ext ? `${safeBase}.${ext}` : safeBase;
}

/**
 * The web path the `"kyc student self write"` storage policy and B9 expect:
 * `{tenant}/{property}/students/{student}/{TYPE}/{epoch_ms}-{safe_filename}`.
 */
export function kycStoragePath(input: {
  tenantId: string;
  propertyId: string;
  studentId: string;
  type: KycDocumentType;
  fileName: string;
  epochMs: number;
}): string {
  return [
    input.tenantId,
    input.propertyId,
    "students",
    input.studentId,
    input.type,
    `${input.epochMs}-${safeStorageFileName(input.fileName)}`,
  ].join("/");
}

/** documents.verification_status → overall KYC state (web kycOverallStatus). */
export type KycOverall = "none" | "pending" | "rejected" | "verified";

export function kycOverallStatus(docs: ReadonlyArray<{ verification_status: string }>): KycOverall {
  if (docs.length === 0) return "none";
  if (docs.some((d) => d.verification_status === "REJECTED")) return "rejected";
  if (docs.every((d) => d.verification_status === "VERIFIED")) return "verified";
  return "pending";
}

/** StatusBadge status key for the overall state (`design.status.*`). */
export function kycOverallBadgeStatus(overall: KycOverall): string {
  return overall === "none" ? "not_submitted" : overall;
}
