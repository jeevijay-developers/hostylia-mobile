/**
 * KYC upload pipeline (web KycUploadForm + registerDocument, contract §B9):
 *
 *   pick (camera / photo library / Files)
 *     → prepare: images are re-encoded on device to a JPEG (longest edge
 *       ≤ 2400 px, quality stepped down until it fits), so HEIC / huge camera
 *       photos always land in an accepted format under 5 MB; PDFs are used
 *       as-is (size and per-type rules checked first)
 *     → upload to `kyc-documents/{tenant}/{property}/students/{student}/{TYPE}/{epoch}-{name}`
 *       with the user's JWT (storage policy `kyc student self write`), with
 *       byte progress
 *     → register: B9 `fn_register_kyc_document`; when B9 is not deployed the
 *       contract §5.2 fallback (direct `documents` insert) — only when the
 *       student has NO rejected document of that type, because a direct insert
 *       cannot supersede it and the gate would stay closed.
 *
 * Retries are idempotent: the storage path is fixed per (file, type) intent,
 * a repeated upload of the same path (409 Duplicate) counts as uploaded, and
 * a repeated registration (hint-less 23505) counts as registered.
 */
import { File as FsFile } from "expo-file-system";
import * as DocumentPicker from "expo-document-picker";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

import { PendingRpcError, isNotDeployedError, registerKycDocument } from "@/lib/db.pending";
import { StorageUploadError, uploadStorageObject } from "@/lib/storage-upload";
import { supabase } from "@/lib/supabase";

import {
  KYC_BUCKET,
  KYC_MAX_FILE_BYTES,
  fileExtension,
  resolveMimeType,
  type KycDocumentType,
} from "./rules";

export type KycSource = "camera" | "library" | "files";

/** A file ready to upload (already compressed when it is an image). */
export interface PreparedKycFile {
  /** Stable per pick: retries of the same file reuse the same storage path. */
  id: string;
  uri: string;
  /** Name stored as `original_filename` (extension matches `mimeType`). */
  name: string;
  mimeType: string;
  size: number;
  kind: "image" | "pdf" | "other";
  source: KycSource;
  width: number | null;
  height: number | null;
}

/** Typed failures the screen maps to localized copy. */
export class KycUploadError extends Error {
  readonly reason:
    | "camera_denied"
    | "unreadable"
    | "too_large"
    | "unsupported"
    | "forbidden"
    | "needs_web"
    | "storage"
    | "register";

  constructor(reason: KycUploadError["reason"], message?: string) {
    super(message ?? reason);
    this.name = "KycUploadError";
    this.reason = reason;
  }
}

const IMAGE_MAX_EDGE = 2400;
/** Aim well under the 5 MB limit so uploads stay quick on mobile data. */
const IMAGE_TARGET_BYTES = 1.5 * 1024 * 1024;
const IMAGE_QUALITIES = [0.85, 0.72, 0.6, 0.48, 0.36] as const;

let pickCounter = 0;
function newPickId(): string {
  pickCounter += 1;
  return `${Date.now().toString(36)}-${pickCounter}`;
}

function baseName(name: string): string {
  const ext = fileExtension(name);
  return ext ? name.slice(0, -(ext.length + 1)) : name;
}

function fileSize(uri: string): number {
  try {
    const f = new FsFile(uri);
    return f.exists ? f.size : 0;
  } catch {
    return 0;
  }
}

/**
 * Re-encodes an image as a JPEG under the 5 MB limit: longest edge capped at
 * {@link IMAGE_MAX_EDGE}, quality stepped down until it is under the target
 * (or, failing that, the smallest result under the hard limit).
 */
async function compressImage(
  uri: string,
  displayName: string,
  source: KycSource,
): Promise<PreparedKycFile> {
  const context = ImageManipulator.manipulate(uri);
  let rendered = await context.renderAsync();
  try {
    const longest = Math.max(rendered.width, rendered.height);
    if (longest > IMAGE_MAX_EDGE) {
      rendered.release();
      context.resize(
        rendered.width >= rendered.height ? { width: IMAGE_MAX_EDGE } : { height: IMAGE_MAX_EDGE },
      );
      rendered = await context.renderAsync();
    }
    let best: { uri: string; size: number; width: number; height: number } | null = null;
    for (const compress of IMAGE_QUALITIES) {
      const result = await rendered.saveAsync({ compress, format: SaveFormat.JPEG });
      const size = fileSize(result.uri);
      if (size <= 0) continue;
      if (!best || size < best.size) {
        best = { uri: result.uri, size, width: result.width, height: result.height };
      }
      if (size <= IMAGE_TARGET_BYTES) break;
    }
    if (!best) throw new KycUploadError("unreadable");
    if (best.size > KYC_MAX_FILE_BYTES) throw new KycUploadError("too_large");
    return {
      id: newPickId(),
      uri: best.uri,
      name: `${baseName(displayName) || "kyc-image"}.jpg`,
      mimeType: "image/jpeg",
      size: best.size,
      kind: "image",
      source,
      width: best.width,
      height: best.height,
    };
  } catch (e) {
    if (e instanceof KycUploadError) throw e;
    throw new KycUploadError("unreadable", e instanceof Error ? e.message : undefined);
  } finally {
    rendered.release();
    context.release();
  }
}

/** Camera capture (permission asked here). Null when cancelled. */
export async function captureKycPhoto(): Promise<PreparedKycFile | null> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new KycUploadError("camera_denied");
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ["images"],
    quality: 1,
    allowsEditing: false,
    exif: false,
  });
  const asset = result.canceled ? null : (result.assets[0] ?? null);
  if (!asset) return null;
  return compressImage(asset.uri, `kyc-photo-${Date.now()}.jpg`, "camera");
}

/** Photo library (system picker; no library permission needed on iOS 14+ / Android 13+). */
export async function pickKycImage(): Promise<PreparedKycFile | null> {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    quality: 1,
    allowsEditing: false,
    allowsMultipleSelection: false,
    exif: false,
  });
  const asset = result.canceled ? null : (result.assets[0] ?? null);
  if (!asset) return null;
  return compressImage(asset.uri, asset.fileName ?? `kyc-image-${Date.now()}.jpg`, "library");
}

/**
 * Files app / Drive / Downloads. Images are re-encoded like photos; a PDF is
 * kept as-is (when the type allows PDFs); anything else is returned as
 * `kind: "other"` so the per-type rules can explain why it is refused.
 */
export async function pickKycDocument(allowsPdf: boolean): Promise<PreparedKycFile | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: allowsPdf ? ["image/*", "application/pdf"] : ["image/*"],
    copyToCacheDirectory: true,
    multiple: false,
  });
  const asset = result.canceled ? null : (result.assets[0] ?? null);
  if (!asset) return null;
  const mime = resolveMimeType(asset.name, asset.mimeType);
  if (mime.startsWith("image/")) {
    return compressImage(asset.uri, asset.name, "files");
  }
  const size = asset.size ?? fileSize(asset.uri);
  return {
    id: newPickId(),
    uri: asset.uri,
    name: asset.name,
    mimeType: mime,
    size,
    kind: mime === "application/pdf" ? "pdf" : "other",
    source: "files",
    width: null,
    height: null,
  };
}

// ─── Upload ─────────────────────────────────────────────────────────────────

/**
 * Uploads the prepared file to `path` with byte progress (0..1), through the
 * shared Storage helper (src/lib/storage-upload.ts): native upload task with
 * the user's JWT, 409 Duplicate on a retry counts as uploaded.
 */
export async function uploadKycObject(
  file: PreparedKycFile,
  path: string,
  onProgress: (fraction: number) => void,
): Promise<void> {
  try {
    await uploadStorageObject(KYC_BUCKET, file, path, onProgress);
  } catch (e) {
    if (e instanceof StorageUploadError) throw new KycUploadError(e.reason, e.message);
    throw new KycUploadError("storage", e instanceof Error ? e.message : undefined);
  }
}

// ─── Register ───────────────────────────────────────────────────────────────

export interface KycRegisterInput {
  userId: string;
  tenantId: string;
  propertyId: string;
  studentId: string;
  type: KycDocumentType;
  path: string;
  file: PreparedKycFile;
  /** The student has a live REJECTED document of this type (needs B9 to supersede). */
  hasRejectedOfType: boolean;
}

/**
 * B9 first; contract §5.2 fallback when it is not deployed. Throws
 * `PendingRpcError` (map `hint`), `KycUploadError("needs_web")` or
 * `KycUploadError("register", message)`.
 */
export async function registerKyc(input: KycRegisterInput): Promise<void> {
  try {
    await registerKycDocument({
      studentId: input.studentId,
      documentType: input.type,
      storagePath: input.path,
      originalFilename: input.file.name,
      mimeType: input.file.mimeType,
      sizeBytes: input.file.size,
    });
    return;
  } catch (e) {
    if (e instanceof PendingRpcError && e.code === "23505" && !e.hint) return; // already registered
    if (!isNotDeployedError(e)) throw e;
  }

  if (input.hasRejectedOfType) throw new KycUploadError("needs_web");

  // B9 not deployed: web `registerDocument`'s insert under RLS
  // (`documents student self insert`); the trigger enforces format and size.
  const { error } = await supabase.from("documents").insert({
    tenant_id: input.tenantId,
    property_id: input.propertyId,
    owner_type: "STUDENT",
    owner_id: input.studentId,
    document_type: input.type,
    storage_bucket: KYC_BUCKET,
    storage_path: input.path,
    original_filename: input.file.name,
    mime_type: input.file.mimeType,
    size_bytes: input.file.size,
    status: "AVAILABLE",
    verification_status: "PENDING",
    created_by: input.userId,
  });
  if (error) {
    if (error.code === "23505") return; // same path already registered (retry)
    if (error.code === "42501") throw new KycUploadError("forbidden");
    throw new KycUploadError("register", error.message);
  }
}
