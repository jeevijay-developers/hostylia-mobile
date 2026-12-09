/**
 * Staff profile photo upload (warden Profile). The student Profile writes its
 * photo through src/features/profile/queries.ts (students + profiles rows).
 */
import type { ImagePickerAsset } from "expo-image-picker";

import { compressAvatarToJpeg } from "@/lib/avatar";
import { supabase } from "@/lib/supabase";

/**
 * Upload avatar to the private `avatars` bucket under `{userId}/` (storage
 * policy) and set `profiles.avatar_path` (any role). The picked image is
 * re-encoded to a JPEG <= 2 MB first (bucket limit; jpeg/png/webp only).
 * Read it back with `useAvatarUrl` (signed URL), never a public URL.
 */
export async function uploadProfileAvatar(params: {
  userId: string;
  asset: ImagePickerAsset;
}): Promise<string> {
  const path = `${params.userId}/${Date.now()}.jpg`;

  const body = await compressAvatarToJpeg(params.asset.uri, {
    width: params.asset.width,
    height: params.asset.height,
  });

  const { error: uploadError } = await supabase.storage.from("avatars").upload(path, body, {
    contentType: "image/jpeg",
    upsert: true,
    cacheControl: "3600",
  });
  if (uploadError) {
    throw new Error(uploadError.message);
  }

  const { error: profileError } = await supabase
    .from("profiles")
    .update({ avatar_path: path })
    .eq("id", params.userId);
  if (profileError) {
    throw new Error(profileError.message);
  }

  return path;
}
