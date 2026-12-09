/**
 * Student Profile reads and writes (web use-student-profile.ts).
 *
 * - The student record, open allocation and hostel name come from the shared
 *   `useStudentSelf()` (same cache as the header avatar and Home).
 * - `profiles` extras (blood group, emergency contact, address, avatar) and the
 *   sign-in account (auth user) are keyed `[tenantId, studentId, "profile", …]`.
 * - Writes are web's direct RLS updates: `students self update`
 *   (`can_student_edit_profile` = own row + `student_profile_edit`) guarded by
 *   `fn_students_guard_self_update` (staff columns refused) and the identity
 *   uniqueness trigger, plus `profiles` self update. B11
 *   (`fn_update_student_details`) is a STAFF RPC that refuses students, so it
 *   is not used here (contract §B11 "Denied: a student").
 * - The photo goes to the private `avatars` bucket under `{userId}/…`
 *   (re-encoded JPEG ≤ 2 MB) and is saved to `students.photo_path` and
 *   `profiles.avatar_path`, as web's photo save does. No optimistic updates.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { useWorkspace } from "@/features/auth/use-workspace";
import { compressAvatarToJpeg } from "@/lib/avatar";
import { useActiveStudentId, useActiveTenantId } from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";

import {
  parsePincodeResponse,
  PIN_LOOKUP_RE,
  profileWritePayload,
  type PincodeLookup,
} from "./model";
import type { StudentSelfProfileInput } from "@/schemas/student-profile";

export const PROFILE_DOMAIN = "profile";

export const profileKeys = {
  extra: (tenantId: string | null, studentId: string | null) => [tenantId, studentId, PROFILE_DOMAIN, "extra"] as const,
  account: (tenantId: string | null, studentId: string | null) => [tenantId, studentId, PROFILE_DOMAIN, "account"] as const,
  /** Public geography, not tenant data. */
  pincode: (pin: string) => [null, null, "pincode", pin] as const,
};

export function isProfileQueryKey(queryKey: readonly unknown[]): boolean {
  return queryKey[2] === PROFILE_DOMAIN;
}

export interface ProfileExtra {
  id: string;
  blood_group: string | null;
  emergency_contact_name: string | null;
  emergency_contact_number: string | null;
  address: unknown;
  avatar_path: string | null;
  status: string;
}

/** The signed-in user's own `profiles` row (RLS `phase1_profiles_self_all`). */
export function useProfileExtra() {
  const { userId } = useWorkspace();
  const tenantId = useActiveTenantId();
  const studentId = useActiveStudentId();
  return useQuery({
    queryKey: profileKeys.extra(tenantId, studentId),
    enabled: !!userId,
    queryFn: async (): Promise<ProfileExtra | null> => {
      if (!userId) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select("id, blood_group, emergency_contact_name, emergency_contact_number, address, avatar_path, status")
        .eq("id", userId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export interface AccountInfo {
  /** auth.users email; GoTrue can return "" for a phone-only user. */
  authEmail: string | null;
  isEmailVerified: boolean;
  authPhone: string | null;
  lastSignInAt: string | null;
}

/** Sign-in details from the auth server (web AccountCard). */
export function useAccountInfo() {
  const { userId } = useWorkspace();
  const tenantId = useActiveTenantId();
  const studentId = useActiveStudentId();
  return useQuery({
    queryKey: profileKeys.account(tenantId, studentId),
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async (): Promise<AccountInfo> => {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw new Error(error.message);
      const user = data.user;
      return {
        authEmail: user.email || null,
        isEmailVerified: !!user.email_confirmed_at,
        authPhone: user.phone || null,
        lastSignInAt: user.last_sign_in_at ?? null,
      };
    },
  });
}

// ─── Writes ─────────────────────────────────────────────────────────────────

/** i18n key for the toast, plus field errors to show inline when the DB names one. */
export class ProfileWriteError extends Error {
  constructor(
    readonly messageKey: string,
    readonly fieldErrors: Record<string, string> = {},
  ) {
    super(messageKey);
    this.name = "ProfileWriteError";
  }
}

function mapWriteError(error: { code?: string; message?: string }): ProfileWriteError {
  const message = error.message ?? "";
  if (error.code === "23505") {
    if (/email/i.test(message)) {
      return new ProfileWriteError("profile.errors.emailTaken", { email: "profile.errors.emailTaken" });
    }
    return new ProfileWriteError("profile.errors.phoneTaken", { phone: "profile.errors.phoneTaken" });
  }
  if (error.code === "42501" || /staff-controlled/i.test(message)) return new ProfileWriteError("profile.errors.forbidden");
  if (/jwt|session/i.test(message)) return new ProfileWriteError("profile.errors.session");
  return new ProfileWriteError("profile.errors.saveFailed");
}

function useInvalidateProfile() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ["student-self"] });
    void qc.invalidateQueries({ queryKey: ["profile-summary"] });
    void qc.invalidateQueries({ predicate: (q) => isProfileQueryKey(q.queryKey) });
  };
}

/**
 * Web `save`: every field to `students` and `profiles` (only the open section
 * changed in the draft, so the rest is written back unchanged).
 */
export function useSaveStudentProfile(studentId: string | null) {
  const { userId } = useWorkspace();
  const invalidate = useInvalidateProfile();
  return useMutation({
    mutationFn: async (data: StudentSelfProfileInput) => {
      if (!studentId || !userId) throw new ProfileWriteError("profile.errors.session");
      const payload = profileWritePayload(data);
      const { data: updated, error: sErr } = await supabase
        .from("students")
        .update(payload.student)
        .eq("id", studentId)
        .select("id");
      if (sErr) throw mapWriteError(sErr);
      // RLS hides a refused update as "0 rows"; say so instead of a false success.
      if (!updated || updated.length === 0) throw new ProfileWriteError("profile.errors.forbidden");
      const { error: pErr } = await supabase.from("profiles").update(payload.profile).eq("id", userId);
      if (pErr) throw mapWriteError(pErr);
    },
    onSettled: invalidate,
  });
}

/** Re-encoded JPEG body for a picked image (bucket: 2 MB, jpeg/png/webp). */
export interface PickedAvatar {
  uri: string;
  width?: number | null;
  height?: number | null;
}

/** Upload + save the profile photo (web: upload, then Save photo writes both rows). */
export function useChangeProfilePhoto(studentId: string | null) {
  const { userId } = useWorkspace();
  const invalidate = useInvalidateProfile();
  return useMutation({
    mutationFn: async (asset: PickedAvatar) => {
      if (!studentId || !userId) throw new ProfileWriteError("profile.errors.session");
      let body: ArrayBuffer;
      try {
        body = await compressAvatarToJpeg(asset.uri, { width: asset.width, height: asset.height });
      } catch {
        throw new ProfileWriteError("profile.photo.tooLarge");
      }
      const path = `${userId}/${Date.now()}.jpg`;
      const { error: upErr } = await supabase.storage.from("avatars").upload(path, body, {
        contentType: "image/jpeg",
        upsert: false,
        cacheControl: "3600",
      });
      if (upErr) throw new ProfileWriteError("profile.photo.uploadFailed");
      try {
        const { data: updated, error: sErr } = await supabase
          .from("students")
          .update({ photo_path: path })
          .eq("id", studentId)
          .select("id");
        if (sErr) throw mapWriteError(sErr);
        if (!updated || updated.length === 0) throw new ProfileWriteError("profile.errors.forbidden");
      } catch (e) {
        // Nothing references the new file yet: remove it ("avatars self delete"
        // allows `{auth.uid()}/…`) so retries don't pile up orphaned uploads.
        await supabase.storage
          .from("avatars")
          .remove([path])
          .catch(() => undefined);
        throw e;
      }
      // students.photo_path now points at the file, so a profiles failure keeps it.
      const { error: pErr } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", userId);
      if (pErr) throw mapWriteError(pErr);
      return path;
    },
    onSettled: invalidate,
  });
}

/** Web "Remove photo": clears both rows immediately (the stored file is left, as web). */
export function useRemoveProfilePhoto(studentId: string | null) {
  const { userId } = useWorkspace();
  const invalidate = useInvalidateProfile();
  return useMutation({
    mutationFn: async () => {
      if (!studentId || !userId) throw new ProfileWriteError("profile.errors.session");
      const { data: updated, error: sErr } = await supabase
        .from("students")
        .update({ photo_path: null })
        .eq("id", studentId)
        .select("id");
      if (sErr) throw mapWriteError(sErr);
      if (!updated || updated.length === 0) throw new ProfileWriteError("profile.errors.forbidden");
      const { error: pErr } = await supabase.from("profiles").update({ avatar_path: null }).eq("id", userId);
      if (pErr) throw mapWriteError(pErr);
    },
    onSettled: invalidate,
  });
}

const PIN_LOOKUP_TIMEOUT_MS = 6000;

/**
 * Indian PIN → district + state (web `lookupIndianPincode`). Web calls India
 * Post's public lookup from a server function; mobile calls the same public
 * endpoint directly (only the 6-digit PIN is sent, no account data). Never
 * throws: "not found" or "unavailable" lets the student type city and state.
 */
export function usePincodeLookup(pin: string | null) {
  return useQuery({
    queryKey: profileKeys.pincode(pin ?? "-"),
    enabled: !!pin && PIN_LOOKUP_RE.test(pin),
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    retry: false,
    queryFn: async (): Promise<PincodeLookup> => {
      if (!pin) return { found: false, city: null, state: null };
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), PIN_LOOKUP_TIMEOUT_MS);
      try {
        const res = await fetch(`https://api.postalpincode.in/pincode/${pin}`, {
          headers: { Accept: "application/json" },
          signal: controller.signal,
        });
        if (!res.ok) return { found: false, city: null, state: null, unavailable: true };
        const body: unknown = await res.json();
        return parsePincodeResponse(body);
      } catch {
        return { found: false, city: null, state: null, unavailable: true };
      } finally {
        clearTimeout(timer);
      }
    },
  });
}
