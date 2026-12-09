/**
 * Avatars live in the PRIVATE `avatars` bucket (read gated by
 * `can_read_profile_avatar`; write only under `{auth.uid()}/…`). `getPublicUrl`
 * returns a URL that 404s for everyone against a private bucket, so every read
 * goes through a signed URL generated for the signed-in user (mirrors web
 * src/lib/avatar.ts).
 *
 * Bucket limits (live, 2026-12-07): 2 MB, image/jpeg | image/png | image/webp.
 * Uploads are re-encoded on device to a JPEG that fits.
 */
import { useQuery } from "@tanstack/react-query";
import { decode } from "base64-arraybuffer";
import { ImageManipulator, SaveFormat } from "expo-image-manipulator";

import { supabase } from "@/lib/supabase";

const AVATAR_BUCKET = "avatars";
const SIGNED_URL_TTL_SECONDS = 60 * 60;
/** Below the signed URL lifetime so a cached URL is never served expired. */
const SIGNED_URL_STALE_MS = 50 * 60 * 1000;
export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
const AVATAR_MAX_EDGE = 1024;

/** Absolute URLs (legacy rows) pass through; storage keys are normalised. */
function normalisePath(path: string | null | undefined): string | null {
  const trimmed = path?.trim().replace(/^\/+/, "") ?? "";
  return trimmed ? trimmed : null;
}

function isAbsoluteUrl(path: string): boolean {
  return /^https?:\/\//i.test(path);
}

/**
 * Signed URL for one avatar. `undefined` while loading, or when the path is
 * empty / unreadable / missing, so callers fall back to initials.
 */
export function useAvatarUrl(path: string | null | undefined): string | undefined {
  const key = normalisePath(path);
  const { data } = useQuery({
    queryKey: ["avatar-signed-url", key],
    enabled: !!key,
    staleTime: SIGNED_URL_STALE_MS,
    gcTime: SIGNED_URL_STALE_MS,
    queryFn: async (): Promise<string | null> => {
      if (!key) return null;
      if (isAbsoluteUrl(key)) return key;
      const { data: signed, error } = await supabase.storage
        .from(AVATAR_BUCKET)
        .createSignedUrl(key, SIGNED_URL_TTL_SECONDS);
      if (error) return null;
      return signed?.signedUrl ?? null;
    },
  });
  return data ?? undefined;
}

/** Batch variant for lists: one request, lookup by the path passed in. */
export function useAvatarUrls(
  paths: ReadonlyArray<string | null | undefined>,
): Record<string, string | undefined> {
  const unique = Array.from(
    new Set(paths.map(normalisePath).filter((p): p is string => !!p && !isAbsoluteUrl(p))),
  ).sort();
  const { data } = useQuery({
    queryKey: ["avatar-signed-urls", unique],
    enabled: unique.length > 0,
    staleTime: SIGNED_URL_STALE_MS,
    gcTime: SIGNED_URL_STALE_MS,
    queryFn: async () => {
      const map: Record<string, string | undefined> = {};
      const { data: rows, error } = await supabase.storage
        .from(AVATAR_BUCKET)
        .createSignedUrls(unique, SIGNED_URL_TTL_SECONDS);
      if (error || !rows) return map;
      for (const row of rows) {
        if (row.path && !row.error) map[row.path] = row.signedUrl ?? undefined;
      }
      return map;
    },
  });
  return data ?? {};
}

/**
 * Re-encodes a picked image as a JPEG no larger than {@link AVATAR_MAX_BYTES}:
 * longest edge capped at 1024 px, then quality stepped down until it fits.
 * HEIC/large camera photos therefore always land in an accepted format.
 */
export async function compressAvatarToJpeg(
  uri: string,
  size?: { width?: number | null; height?: number | null },
): Promise<ArrayBuffer> {
  const width = size?.width ?? 0;
  const height = size?.height ?? 0;
  const context = ImageManipulator.manipulate(uri);
  if (width > AVATAR_MAX_EDGE || height > AVATAR_MAX_EDGE || !width || !height) {
    context.resize(width >= height ? { width: AVATAR_MAX_EDGE } : { height: AVATAR_MAX_EDGE });
  }
  const image = await context.renderAsync();
  try {
    for (const compress of [0.8, 0.6, 0.4, 0.25]) {
      const result = await image.saveAsync({ base64: true, compress, format: SaveFormat.JPEG });
      if (!result.base64) continue;
      const body = decode(result.base64);
      if (body.byteLength > 0 && body.byteLength <= AVATAR_MAX_BYTES) return body;
    }
  } finally {
    image.release();
    context.release();
  }
  throw new Error("This photo is too large. Try another image.");
}
