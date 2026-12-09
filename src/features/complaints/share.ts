/**
 * Save / share one complaint photo (web ComplaintAttachments "Download").
 *
 * Web signs a fresh download URL on every tap and lets the browser save it.
 * On a phone the system share sheet is the save path ("Save Image" on iOS,
 * Photos / Files / Drive on Android), so: sign a fresh short-lived URL with
 * the student's session (documents + complaint-media RLS), download it into
 * a private cache folder, and open the share sheet.
 *
 * The copy stays in the app cache only until the next share or sign-out
 * (`clearSharedComplaintFiles`): deleting it right after `shareAsync` would
 * break Android receivers that read the file after the sheet closes.
 */
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";

import { safeFileName } from "./model";
import { ComplaintWriteError, signComplaintPhoto } from "./queries";

/** The URL is used once, straight away (web DOWNLOAD_URL_SECONDS is 60). */
const SHARE_URL_SECONDS = 60;
const SHARE_DIR_NAME = "complaint-share";

const EXT_BY_MIME: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function shareDir(): Directory {
  return new Directory(Paths.cache, SHARE_DIR_NAME);
}

/** Deletes every photo copied for sharing. Never throws (called from sign-out). */
export function clearSharedComplaintFiles(): void {
  try {
    const dir = shareDir();
    if (dir.exists) dir.delete();
  } catch {
    // best effort: the OS may also purge the cache
  }
}

/** `Photo-1.jpg`-style name with the right extension for the share sheet / saved file. */
function shareFileName(originalName: string | null, mimeType: string | null, fallback: string): string {
  const ext = (mimeType && EXT_BY_MIME[mimeType]) || "jpg";
  const base = safeFileName((originalName?.trim() || fallback).replace(/\.[A-Za-z0-9]{1,5}$/, ""));
  return `${base}.${ext}`;
}

export async function shareComplaintPhoto(photo: {
  id: string;
  original_filename: string | null;
  mime_type: string | null;
  fallbackName: string;
  dialogTitle: string;
}): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new ComplaintWriteError("complaints.photos.shareUnavailable");

  // Throws ComplaintWriteError("…gone" | "…signFailed") like the viewer.
  const url = await signComplaintPhoto(photo.id, SHARE_URL_SECONDS);

  // One copy at a time: drop the previous share before writing the next.
  clearSharedComplaintFiles();
  const dir = shareDir();
  let file: File;
  try {
    dir.create({ intermediates: true, idempotent: true });
    const target = new File(dir, shareFileName(photo.original_filename, photo.mime_type, photo.fallbackName));
    file = await File.downloadFileAsync(url, target, { idempotent: true });
  } catch {
    clearSharedComplaintFiles();
    throw new ComplaintWriteError("complaints.photos.shareFailed");
  }

  const mimeType = photo.mime_type && EXT_BY_MIME[photo.mime_type] ? photo.mime_type : "image/jpeg";
  await Sharing.shareAsync(file.uri, {
    mimeType,
    UTI: mimeType === "image/png" ? "public.png" : mimeType === "image/webp" ? "org.webmproject.webp" : "public.jpeg",
    dialogTitle: photo.dialogTitle,
  });
}
