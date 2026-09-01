import type { ImagePickerAsset } from "expo-image-picker";
import { decode } from "base64-arraybuffer";

import type { StudentSelf } from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";

function hasValue(value: string | null | undefined): boolean {
  return Boolean(value && value.trim());
}

/** Fields counted toward the profile completion ring. */
export function studentProfileCompletion(student: StudentSelf | null): {
  filled: number;
  total: number;
  percent: number;
} {
  const checks = [
    hasValue(student?.full_name),
    hasValue(student?.phone),
    hasValue(student?.email),
    hasValue(student?.gender),
    hasValue(student?.date_of_birth),
    hasValue(student?.admission_number),
    hasValue(student?.academic_institute),
    hasValue(student?.course_name),
    hasValue(student?.academic_year),
    Boolean(student?.allocation),
    hasValue(student?.photo_path),
  ];
  const total = checks.length;
  const filled = checks.filter(Boolean).length;
  return {
    filled,
    total,
    percent: total === 0 ? 0 : Math.round((filled / total) * 100),
  };
}

export function avatarPublicUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^https?:\/\//i.test(path)) return path;
  return supabase.storage.from("avatars").getPublicUrl(path).data.publicUrl;
}

async function imageAssetToArrayBuffer(asset: ImagePickerAsset): Promise<ArrayBuffer> {
  if (asset.base64) {
    return decode(asset.base64);
  }

  const response = await fetch(asset.uri);
  if (!response.ok) {
    throw new Error("Could not read the selected photo.");
  }
  return response.arrayBuffer();
}

export async function uploadStudentAvatar(params: {
  userId: string;
  studentId: string;
  asset: ImagePickerAsset;
}): Promise<string> {
  const path = await uploadProfileAvatar({
    userId: params.userId,
    asset: params.asset,
  });

  const { error: studentError } = await supabase
    .from("students")
    .update({ photo_path: path })
    .eq("id", params.studentId);
  if (studentError) {
    console.warn("[student avatar] students.photo_path sync:", studentError.message);
  }

  return path;
}

/** Upload avatar to storage and set `profiles.avatar_path` (any role). */
export async function uploadProfileAvatar(params: {
  userId: string;
  asset: ImagePickerAsset;
}): Promise<string> {
  const mime = params.asset.mimeType ?? "image/jpeg";
  const ext = mime.includes("png") ? "png" : mime.includes("webp") ? "webp" : "jpg";
  const path = `${params.userId}/${Date.now()}.${ext}`;

  const body = await imageAssetToArrayBuffer(params.asset);
  if (body.byteLength === 0) {
    throw new Error("The selected photo is empty. Try another image.");
  }

  const { error: uploadError } = await supabase.storage.from("avatars").upload(path, body, {
    contentType: mime,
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

export function formatDisplayPhone(raw: string | null | undefined): string {
  if (!raw) return "—";
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) {
    return `+91 ${digits.slice(2, 7)} ${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
  }
  return raw;
}

export function stayRoomLabel(student: StudentSelf | null): { title: string; sub: string | null } {
  const bed = student?.allocation?.beds;
  if (!bed) return { title: "—", sub: null };
  const block = bed.blocks?.name?.trim();
  const room = bed.rooms?.room_number?.trim();
  const code = bed.code?.trim();
  const compact =
    block && room ? `${block.replace(/\s+/g, "").toUpperCase()}-${room}` : room ?? code ?? "—";
  return { title: compact, sub: code && compact !== code ? `Bed ${code}` : null };
}
