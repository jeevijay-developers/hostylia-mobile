/**
 * Staff profile writes (Warden, Hostel Admin, Accountant), all on the caller's
 * own `profiles` row (self-update RLS), as web use-warden-profile.ts /
 * admin.profile.index.tsx / use-accountant-profile.ts: the edit form
 * (validated with the role's schema first) and the profile photo (private `avatars`
 * bucket under `{userId}/`, then `profiles.avatar_path`).
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { ImagePickerAsset } from "expo-image-picker";

import { uploadProfileAvatar } from "@/lib/student-profile";
import { supabase } from "@/lib/supabase";
import {
  accountantProfileEditSchema,
  adminProfileEditSchema,
  staffProfileEditSchema,
  type AccountantProfileEditInput,
  type AdminProfileEditInput,
  type StaffProfileEditInput,
} from "@/schemas/staff-profile";

import { StaffProfileError, staffProfileKey, type ProfileScope } from "./queries";

function invalidate(qc: ReturnType<typeof useQueryClient>, scope: ProfileScope) {
  void qc.invalidateQueries({ queryKey: staffProfileKey(scope) });
  // The shell header / profile sheet show the name and photo.
  void qc.invalidateQueries({ queryKey: ["profile-summary"] });
}

/** One role's validated form (web: one edit schema per role). */
export type StaffProfileSave =
  | { role: "WARDEN"; values: StaffProfileEditInput }
  | { role: "HOSTEL_ADMIN"; values: AdminProfileEditInput }
  | { role: "ACCOUNTANT"; values: AccountantProfileEditInput };

type AddressInput = { line1: string; city: string; state: string; pincode: string } | undefined;

function addressOrNull(addr: AddressInput) {
  const hasAddress = !!addr && [addr.line1, addr.city, addr.state, addr.pincode].some((p) => p.length > 0);
  return hasAddress && addr ? addr : null;
}

/** The web update payload for the role (email is written by the Warden form only). */
function profileUpdate(save: StaffProfileSave) {
  if (save.role === "WARDEN") {
    const v = staffProfileEditSchema.parse(save.values);
    return {
      full_name: v.fullName,
      phone: v.phone,
      email: v.email,
      emergency_contact_name: v.emergencyContactName,
      emergency_contact_number: v.emergencyContactNumber,
      alternate_phone: v.alternatePhone || null,
      date_of_birth: v.dateOfBirth || null,
      gender: v.gender ?? null,
      blood_group: v.bloodGroup ?? null,
      address: addressOrNull(v.address),
    };
  }
  const office = (v: AdminProfileEditInput) => ({
    full_name: v.fullName,
    phone: v.phone || null,
    alternate_phone: v.alternatePhone || null,
    date_of_birth: v.dateOfBirth || null,
    gender: v.gender ?? null,
    blood_group: v.bloodGroup ?? null,
    emergency_contact_name: v.emergencyContactName || null,
    emergency_contact_number: v.emergencyContactNumber || null,
  });
  // Web admin profile has no address; the Accountant's does.
  if (save.role === "HOSTEL_ADMIN") return office(adminProfileEditSchema.parse(save.values));
  const v = accountantProfileEditSchema.parse(save.values);
  return { ...office(v), address: addressOrNull(v.address) };
}

export function useSaveStaffProfile(scope: ProfileScope) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (save: StaffProfileSave) => {
      if (!scope.userId) throw new StaffProfileError("staffProfile.errors.session");
      const { error } = await supabase.from("profiles").update(profileUpdate(save)).eq("id", scope.userId);
      if (error) {
        const key =
          error.code === "23505"
            ? "staffProfile.errors.duplicate"
            : error.code === "42501"
              ? "staffProfile.errors.forbidden"
              : "staffProfile.errors.saveFailed";
        throw new StaffProfileError(key, error.message);
      }
    },
    onSettled: () => invalidate(qc, scope),
  });
}

export function useChangeStaffPhoto(scope: ProfileScope) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (asset: ImagePickerAsset) => {
      if (!scope.userId) throw new StaffProfileError("staffProfile.errors.session");
      try {
        return await uploadProfileAvatar({ userId: scope.userId, asset });
      } catch (e) {
        throw new StaffProfileError("profile.photo.uploadFailed", e instanceof Error ? e.message : undefined);
      }
    },
    onSettled: () => invalidate(qc, scope),
  });
}
