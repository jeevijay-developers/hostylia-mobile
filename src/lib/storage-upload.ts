/**
 * Uploads one local file to a Supabase Storage bucket with the signed-in
 * user's JWT, so the bucket's RLS policies stay the boundary (KYC documents,
 * complaint photos).
 *
 * Native: an expo-file-system upload task against the Storage REST endpoint
 * (byte progress, no base64 in JS memory). Web: supabase-js (no progress).
 *
 * Retries are safe when the caller reuses the same object path: a repeated
 * upload answers 409 Duplicate, which counts as "already uploaded".
 */
import { File as FsFile, UploadType } from "expo-file-system";
import { Platform } from "react-native";

import { supabase, supabasePublishableKey, supabaseUrl } from "./supabase";

export type StorageUploadReason = "too_large" | "unsupported" | "forbidden" | "storage";

export class StorageUploadError extends Error {
  readonly reason: StorageUploadReason;

  constructor(reason: StorageUploadReason, message?: string) {
    super(message ?? reason);
    this.name = "StorageUploadError";
    this.reason = reason;
  }
}

function storageObjectUrl(bucket: string, path: string): string {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `${supabaseUrl}/storage/v1/object/${bucket}/${encoded}`;
}

interface StorageErrorBody {
  statusCode?: string;
  error?: string;
  message?: string;
}

function parseStorageError(body: string): StorageErrorBody {
  try {
    const parsed: unknown = JSON.parse(body);
    if (typeof parsed !== "object" || parsed === null) return {};
    const out: StorageErrorBody = {};
    if (
      "statusCode" in parsed &&
      (typeof parsed.statusCode === "string" || typeof parsed.statusCode === "number")
    ) {
      out.statusCode = String(parsed.statusCode);
    }
    if ("error" in parsed && typeof parsed.error === "string") out.error = parsed.error;
    if ("message" in parsed && typeof parsed.message === "string") out.message = parsed.message;
    return out;
  } catch {
    return {};
  }
}

/** null = stored (2xx, or 409 Duplicate on a retry of the same path). */
export function storageFailure(status: number, body: string): StorageUploadError | null {
  if (status >= 200 && status < 300) return null;
  const err = parseStorageError(body);
  const text = `${err.error ?? ""} ${err.message ?? ""}`.toLowerCase();
  if (status === 409 || err.statusCode === "409" || /duplicate|already exists/.test(text)) return null;
  if (status === 413 || err.statusCode === "413" || /too large|maximum allowed size/.test(text)) {
    return new StorageUploadError("too_large");
  }
  if (status === 415 || err.statusCode === "415" || /mime type|not supported/.test(text)) {
    return new StorageUploadError("unsupported");
  }
  if (status === 401 || status === 403 || /row-level security|unauthorized/.test(text)) {
    return new StorageUploadError("forbidden");
  }
  return new StorageUploadError("storage", err.message ?? err.error ?? `HTTP ${status}`);
}

/**
 * Uploads `file` to `bucket/path` (no upsert) with byte progress (0..1).
 * Throws `StorageUploadError`.
 */
export async function uploadStorageObject(
  bucket: string,
  file: { uri: string; mimeType: string },
  path: string,
  onProgress?: (fraction: number) => void,
): Promise<void> {
  if (Platform.OS === "web") {
    const body = await (await fetch(file.uri)).arrayBuffer();
    const { error } = await supabase.storage
      .from(bucket)
      .upload(path, body, { contentType: file.mimeType, upsert: false });
    if (error) {
      const failure = storageFailure(400, JSON.stringify({ message: error.message }));
      if (failure) throw failure;
    }
    onProgress?.(1);
    return;
  }

  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new StorageUploadError("forbidden");

  const task = new FsFile(file.uri).createUploadTask(storageObjectUrl(bucket, path), {
    httpMethod: "POST",
    uploadType: UploadType.BINARY_CONTENT,
    mimeType: file.mimeType,
    headers: {
      Authorization: `Bearer ${token}`,
      apikey: supabasePublishableKey,
      "Content-Type": file.mimeType,
      "x-upsert": "false",
      "cache-control": "max-age=3600",
    },
    onProgress: ({ bytesSent, totalBytes }) => {
      if (totalBytes > 0) onProgress?.(Math.min(1, bytesSent / totalBytes));
    },
  });
  try {
    const result = await task.uploadAsync();
    const failure = storageFailure(result.status, result.body);
    if (failure) throw failure;
    onProgress?.(1);
  } catch (e) {
    if (e instanceof StorageUploadError) throw e;
    throw new StorageUploadError("storage", e instanceof Error ? e.message : undefined);
  } finally {
    task.release();
  }
}
