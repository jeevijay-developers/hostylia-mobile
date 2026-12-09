/**
 * Staff profile reads (web use-warden-profile.ts, admin / accountant profile
 * pages): the caller's own `profiles` row (self-select RLS) and their active
 * role assignments for the role (WARDEN / HOSTEL_ADMIN / ACCOUNTANT) with
 * property / block names. Keys: `staffKey(t, p, "profile", userId, …)`.
 */
import { useQuery } from "@tanstack/react-query";

import { parseProfileAddress, type ProfileAddress } from "@/features/profile/model";
import { supabase } from "@/lib/supabase";
import type { ProfileRole } from "@/schemas/staff-profile";

import { staffKey } from "../keys";

export interface ProfileScope {
  tenantId: string | null;
  propertyId: string | null;
  userId: string | null;
}

export class StaffProfileError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "StaffProfileError";
    this.key = key;
  }
}

export function staffProfileErrorKey(error: unknown, fallback: string): string {
  return error instanceof StaffProfileError ? error.key : fallback;
}

export interface StaffProfile {
  id: string;
  fullName: string;
  preferredName: string | null;
  phone: string | null;
  email: string | null;
  alternatePhone: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  bloodGroup: string | null;
  emergencyContactName: string | null;
  emergencyContactNumber: string | null;
  address: ProfileAddress | null;
  avatarPath: string | null;
}

export interface StaffAssignment {
  id: string;
  employeeId: string | null;
  propertyName: string | null;
  blockName: string | null;
  isPropertyWide: boolean;
}

export function staffProfileKey(scope: ProfileScope) {
  return staffKey(scope.tenantId, scope.propertyId, "profile", scope.userId);
}

export function useStaffProfile(scope: ProfileScope) {
  return useQuery({
    queryKey: staffProfileKey(scope),
    enabled: !!scope.userId,
    queryFn: async (): Promise<StaffProfile> => {
      if (!scope.userId) throw new StaffProfileError("staffProfile.errors.load");
      const { data, error } = await supabase
        .from("profiles")
        .select(
          "id, full_name, preferred_name, phone, email, alternate_phone, date_of_birth, gender, blood_group, emergency_contact_name, emergency_contact_number, address, avatar_path",
        )
        .eq("id", scope.userId)
        .maybeSingle();
      if (error || !data) throw new StaffProfileError("staffProfile.errors.load", error?.message);
      return {
        id: data.id,
        fullName: data.full_name,
        preferredName: data.preferred_name,
        phone: data.phone,
        email: data.email,
        alternatePhone: data.alternate_phone,
        dateOfBirth: data.date_of_birth,
        gender: data.gender,
        bloodGroup: data.blood_group,
        emergencyContactName: data.emergency_contact_name,
        emergencyContactNumber: data.emergency_contact_number,
        address: parseProfileAddress(data.address),
        avatarPath: data.avatar_path,
      };
    },
  });
}

/**
 * The caller's active assignments for `role` (web: WARDEN / HOSTEL_ADMIN /
 * ACCOUNTANT profile pages read their own role's rows), newest first; the
 * employee ID comes from the first.
 */
export function useStaffAssignments(scope: ProfileScope, role: ProfileRole = "WARDEN") {
  return useQuery({
    queryKey: [...staffProfileKey(scope), "assignments", role],
    enabled: !!scope.userId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<StaffAssignment[]> => {
      if (!scope.userId) return [];
      const { data, error } = await supabase
        .from("role_assignments")
        .select("id, employee_id, property_id, block_id, granted_at, properties(name)")
        .eq("user_id", scope.userId)
        .eq("role", role)
        .eq("is_active", true)
        .order("granted_at", { ascending: false });
      if (error) throw new StaffProfileError("staffProfile.errors.assignments", error.message);
      const rows = data ?? [];
      const blockIds = [...new Set(rows.map((r) => r.block_id).filter((v): v is string => !!v))];
      const blockNames = new Map<string, string>();
      if (blockIds.length > 0) {
        const { data: blocks } = await supabase.from("blocks").select("id, name").in("id", blockIds);
        for (const b of blocks ?? []) blockNames.set(b.id, b.name);
      }
      return rows.map((r) => ({
        id: r.id,
        employeeId: r.employee_id,
        propertyName: r.properties?.name ?? null,
        blockName: r.block_id ? (blockNames.get(r.block_id) ?? null) : null,
        isPropertyWide: r.block_id === null,
      }));
    },
  });
}

export interface StaffSignInAccount {
  /** The auth user's email (the login), or null for a phone-only account. */
  authEmail: string | null;
  isEmailVerified: boolean;
  lastSignInAt: string | null;
}

/**
 * "Sign-in & Account" (web WardenAccountCard: `supabase.auth.getUser()`):
 * login email, whether it is verified, and the last sign-in time.
 */
export function useStaffSignInAccount(scope: ProfileScope) {
  return useQuery({
    queryKey: [...staffProfileKey(scope), "auth"],
    enabled: !!scope.userId,
    staleTime: 60_000,
    queryFn: async (): Promise<StaffSignInAccount> => {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw new StaffProfileError("staffProfile.account.error", error.message);
      const user = data.user;
      return {
        // `||`, not `??`: GoTrue can return "" as the email of a phone-only user (web).
        authEmail: user.email || null,
        isEmailVerified: !!user.email_confirmed_at,
        lastSignInAt: user.last_sign_in_at ?? null,
      };
    },
  });
}
