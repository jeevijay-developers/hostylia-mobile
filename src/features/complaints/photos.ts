/**
 * Complaint photos (web ComplaintPhotoPicker + submitStudentComplaint, contract
 * §B10 / §B14 upload rules):
 *
 *   pick (camera, or up to the remaining slots from the photo library)
 *     → prepare: re-encoded on the device to a JPEG (longest edge ≤ 2048 px,
 *       quality stepped down) so HEIC / huge camera shots always fit the
 *       bucket (`complaint-media`: JPG / PNG / WebP, 2 MB)
 *     → upload to `{tenant}/{property}/{complaint}/{epoch}-{index}-{name}` with
 *       the user's JWT (`complaint-media student insert own`)
 *     → register: direct `documents` insert (`documents student complaint
 *       insert`, the same row web's registerDocument writes), no `.select()`.
 *
 * Rollback when the FIRST photo fails (web parity, contract §B10 order):
 * remove the uploaded object if there is one, call B10
 * `fn_discard_own_failed_complaint`, remove the objects it lists, then show
 * the error so a retry never leaves a photo-less duplicate. When B10 is not
 * deployed (or keeps the complaint) the complaint stays filed and the student
 * adds the photo from the complaint (contract §5.2). Later photos failing
 * keep the complaint (web).
 */
import { File as FsFile } from "expo-file-system";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

import { discardOwnFailedComplaint } from "@/lib/db.pending";
import { StorageUploadError, uploadStorageObject } from "@/lib/storage-upload";
import { supabase } from "@/lib/supabase";

import {
  COMPLAINT_MEDIA_BUCKET,
  MAX_COMPLAINT_PHOTO_BYTES,
  complaintPhotoPath,
} from "./model";

/** A photo ready to upload (always a JPEG under the bucket limit). */
export interface PickedPhoto {
  id: string;
  uri: string;
  name: string;
  mimeType: "image/jpeg";
  size: number;
  width: number;
  height: number;
}

export type PhotoPickErrorReason = "camera_denied" | "unreadable" | "too_large";

export class PhotoPickError extends Error {
  readonly reason: PhotoPickErrorReason;
  constructor(reason: PhotoPickErrorReason, message?: string) {
    super(message ?? reason);
    this.name = "PhotoPickError";
    this.reason = reason;
  }
}

const MAX_EDGE = 2048;
/** Aim well under the 2 MB bucket limit so uploads stay quick on mobile data. */
const TARGET_BYTES = 900 * 1024;
const QUALITIES = [0.82, 0.7, 0.58, 0.46, 0.34] as const;

let pickCounter = 0;
function newPhotoId(): string {
  pickCounter += 1;
  return `p-${Date.now().toString(36)}-${pickCounter}`;
}

function fileSize(uri: string): number {
  try {
    const f = new FsFile(uri);
    return f.exists ? f.size : 0;
  } catch {
    return 0;
  }
}

function baseName(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

async function compressPhoto(uri: string, displayName: string): Promise<PickedPhoto> {
  const context = ImageManipulator.manipulate(uri);
  let rendered = await context.renderAsync();
  try {
    const longest = Math.max(rendered.width, rendered.height);
    if (longest > MAX_EDGE) {
      rendered.release();
      context.resize(rendered.width >= rendered.height ? { width: MAX_EDGE } : { height: MAX_EDGE });
      rendered = await context.renderAsync();
    }
    let best: { uri: string; size: number; width: number; height: number } | null = null;
    for (const compress of QUALITIES) {
      const result = await rendered.saveAsync({ compress, format: SaveFormat.JPEG });
      const size = fileSize(result.uri);
      if (size <= 0) continue;
      if (!best || size < best.size) best = { uri: result.uri, size, width: result.width, height: result.height };
      if (size <= TARGET_BYTES) break;
    }
    if (!best) throw new PhotoPickError("unreadable");
    if (best.size > MAX_COMPLAINT_PHOTO_BYTES) throw new PhotoPickError("too_large");
    return {
      id: newPhotoId(),
      uri: best.uri,
      name: `${baseName(displayName) || "photo"}.jpg`,
      mimeType: "image/jpeg",
      size: best.size,
      width: best.width,
      height: best.height,
    };
  } catch (e) {
    if (e instanceof PhotoPickError) throw e;
    throw new PhotoPickError("unreadable", e instanceof Error ? e.message : undefined);
  } finally {
    rendered.release();
    context.release();
  }
}

/** Camera capture (permission asked here). Empty when cancelled. */
export async function capturePhoto(): Promise<PickedPhoto[]> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new PhotoPickError("camera_denied");
  const result = await ImagePicker.launchCameraAsync({
    mediaTypes: ["images"],
    quality: 1,
    allowsEditing: false,
    exif: false,
  });
  const asset = result.canceled ? null : (result.assets[0] ?? null);
  if (!asset) return [];
  return [await compressPhoto(asset.uri, `photo-${Date.now()}.jpg`)];
}

/**
 * Photo library (system picker, no permission prompt on iOS 14+ /
 * Android 13+), up to `limit` photos. Photos that cannot be prepared are
 * skipped and counted in `failed`.
 */
export async function pickPhotos(limit: number): Promise<{ photos: PickedPhoto[]; failed: number; tooLarge: number }> {
  if (limit <= 0) return { photos: [], failed: 0, tooLarge: 0 };
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    quality: 1,
    allowsEditing: false,
    allowsMultipleSelection: limit > 1,
    selectionLimit: limit,
    orderedSelection: true,
    exif: false,
  });
  if (result.canceled) return { photos: [], failed: 0, tooLarge: 0 };
  const photos: PickedPhoto[] = [];
  let failed = 0;
  let tooLarge = 0;
  for (const asset of result.assets.slice(0, limit)) {
    try {
      photos.push(await compressPhoto(asset.uri, asset.fileName ?? `photo-${Date.now()}.jpg`));
    } catch (e) {
      if (e instanceof PhotoPickError && e.reason === "too_large") tooLarge += 1;
      else failed += 1;
    }
  }
  return { photos, failed, tooLarge };
}

// ─── Upload + register ──────────────────────────────────────────────────────

export interface ComplaintRef {
  id: string;
  tenant_id: string;
  property_id: string;
}

/**
 * Uploads one photo and registers its `documents` row. Throws the storage
 * error or the insert error. When the upload worked but the insert failed,
 * the object is removed first (contract §B10 step 1; the creator's delete
 * policy covers a fresh, unregistered object, and before B10 ships the
 * removal is a harmless no-op).
 */
export async function attachComplaintPhoto(
  complaint: ComplaintRef,
  photo: PickedPhoto,
  index: number,
  userId: string,
): Promise<void> {
  const path = complaintPhotoPath(complaint, index, photo.name);
  await uploadStorageObject(COMPLAINT_MEDIA_BUCKET, photo, path);
  // Contract §B14: insert without `.select()` (return=minimal).
  const { error } = await supabase.from("documents").insert({
    tenant_id: complaint.tenant_id,
    property_id: complaint.property_id,
    owner_type: "COMPLAINT",
    owner_id: complaint.id,
    document_type: "PHOTO",
    storage_bucket: COMPLAINT_MEDIA_BUCKET,
    storage_path: path,
    original_filename: photo.name,
    mime_type: photo.mimeType,
    size_bytes: photo.size,
    status: "AVAILABLE",
    verification_status: "NOT_REQUIRED",
    created_by: userId,
  });
  if (error && error.code !== "23505") {
    // Best effort: the creator may delete a fresh, unregistered object (B10 policy).
    await supabase.storage.from(COMPLAINT_MEDIA_BUCKET).remove([path]).catch(() => undefined);
    throw Object.assign(new Error(error.message), { code: error.code });
  }
}

/** Outcome of the first-photo rollback. */
export type RollbackOutcome = "discarded" | "kept";

/**
 * B10 rollback after the FIRST photo failed. `discarded`: the complaint is
 * gone (the student retries the whole form). `kept`: B10 is not deployed or
 * refused (too old, already has a comment / attachment), so the complaint
 * stays and the photo is added from the complaint.
 */
export async function rollbackFailedComplaint(complaintId: string): Promise<RollbackOutcome> {
  try {
    const result = await discardOwnFailedComplaint(complaintId);
    if (!result.discarded) return result.reason === "not_found" ? "discarded" : "kept";
    if (result.storagePaths.length > 0) {
      await supabase.storage.from(COMPLAINT_MEDIA_BUCKET).remove(result.storagePaths).catch(() => undefined);
    }
    return "discarded";
  } catch {
    // NotDeployedError (contract §5.2), PendingRpcError or network: keep it.
    return "kept";
  }
}

export function isStorageUploadError(e: unknown): e is StorageUploadError {
  return e instanceof StorageUploadError;
}
