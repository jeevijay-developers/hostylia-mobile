/**
 * Parent "My profile" data (web `use-parent-profile.ts`, same rules):
 *
 * - The caller's own `guardians` row in the ACTIVE hostel (tenant):
 *   `guardians_select_scoped` (`profile_id = auth.uid()`), not deleted.
 * - Relationship / primary / emergency-contact flags of that guardian's live
 *   links (`student_guardians`, own rows, `unlinked_at is null`). They only
 *   DECORATE children that `fn_parent_linked_children` already returned (the
 *   parent scope); a link row never adds a child to the list, so a child
 *   whose portal access is off or that was unlinked is never shown.
 * - The profile photo is the caller's `profiles.avatar_path` (guardians has
 *   no photo column), shared with the shell header (`profile-summary`).
 * - The sign-in account (auth user: login email + verified, last sign-in).
 * - Save: `guardianSelfEditSchema` → `guardians.update(full_name, email,
 *   occupation, address)` by id (`guardians_self_update`; the DB trigger
 *   `fn_guardians_guard_self_update` refuses any other column).
 *
 * Keys: `[tenantId, null, "guardian-profile", …]`: the parent's own data,
 * not one child's, so a child switch keeps it.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ImagePickerAsset } from "expo-image-picker";
import {
  CalendarCheck,
  DoorClosed,
  FileText,
  Footprints,
  IdCard,
  Megaphone,
  MessageSquarePlus,
  MessageSquareWarning,
  ReceiptText,
  Wallet,
  type LucideIcon,
} from "lucide-react-native";

import { parseProfileAddress, type ProfileAddress } from "@/features/profile/model";
import type { ParentChild } from "@/lib/parent";
import { uploadProfileAvatar } from "@/lib/student-profile";
import { supabase } from "@/lib/supabase";
import { guardianSelfEditSchema, type GuardianSelfEditInput } from "@/schemas/guardian";

export const GUARDIAN_PROFILE_DOMAIN = "guardian-profile";

export const guardianProfileKeys = {
  all: (tenantId: string | null) => [tenantId, null, GUARDIAN_PROFILE_DOMAIN] as const,
  guardian: (tenantId: string | null, userId: string | null) =>
    [tenantId, null, GUARDIAN_PROFILE_DOMAIN, "guardian", userId] as const,
  links: (tenantId: string | null, guardianId: string | null) =>
    [tenantId, null, GUARDIAN_PROFILE_DOMAIN, "links", guardianId] as const,
  account: (tenantId: string | null, userId: string | null) =>
    [tenantId, null, GUARDIAN_PROFILE_DOMAIN, "account", userId] as const,
};

export interface GuardianRecord {
  id: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  occupation: string | null;
  address: ProfileAddress | null;
  status: string | null;
  isPortalEnabled: boolean;
}

export interface GuardianLink {
  studentId: string;
  relationship: string | null;
  isPrimary: boolean;
  isEmergencyContact: boolean;
  linkedAt: string | null;
}

export class GuardianProfileError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "GuardianProfileError";
    this.key = key;
  }
}

export function guardianProfileErrorKey(error: unknown, fallback: string): string {
  return error instanceof GuardianProfileError ? error.key : fallback;
}

/** The caller's guardian record in this hostel; `null` = none (web "No guardian record found"). */
export function useOwnGuardian(tenantId: string | null, userId: string | null) {
  return useQuery({
    queryKey: guardianProfileKeys.guardian(tenantId, userId),
    enabled: !!tenantId && !!userId,
    staleTime: 60_000,
    queryFn: async (): Promise<GuardianRecord | null> => {
      if (!tenantId || !userId) return null;
      const { data, error } = await supabase
        .from("guardians")
        .select("id, full_name, phone, email, occupation, address, status, portal_access_enabled")
        .eq("profile_id", userId)
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (error) throw new GuardianProfileError("parentProfile.errors.load", error.message);
      if (!data) return null;
      return {
        id: data.id,
        fullName: data.full_name,
        phone: data.phone,
        email: data.email,
        occupation: data.occupation,
        address: parseProfileAddress(data.address),
        status: data.status,
        isPortalEnabled: data.portal_access_enabled,
      };
    },
  });
}

/** Relationship + primary / emergency flags of the guardian's live links, by student id. */
export function useGuardianLinks(tenantId: string | null, guardianId: string | null) {
  return useQuery({
    queryKey: guardianProfileKeys.links(tenantId, guardianId),
    enabled: !!tenantId && !!guardianId,
    staleTime: 60_000,
    queryFn: async (): Promise<Map<string, GuardianLink>> => {
      if (!tenantId || !guardianId) return new Map();
      const { data, error } = await supabase
        .from("student_guardians")
        .select("student_id, relationship, is_primary, is_emergency_contact, linked_at")
        .eq("guardian_id", guardianId)
        .eq("tenant_id", tenantId)
        .is("unlinked_at", null);
      if (error) throw new Error(error.message);
      return new Map(
        (data ?? []).map((r) => [
          r.student_id,
          {
            studentId: r.student_id,
            relationship: r.relationship,
            isPrimary: r.is_primary,
            isEmergencyContact: r.is_emergency_contact,
            linkedAt: r.linked_at,
          },
        ]),
      );
    },
  });
}

export interface GuardianAccount {
  authEmail: string | null;
  isEmailVerified: boolean;
  lastSignInAt: string | null;
}

/** Sign-in details from the auth server (web "Sign-in & account"). */
export function useGuardianAccount(tenantId: string | null, userId: string | null) {
  return useQuery({
    queryKey: guardianProfileKeys.account(tenantId, userId),
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async (): Promise<GuardianAccount> => {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw new Error(error.message);
      return {
        authEmail: data.user.email || null,
        isEmailVerified: !!data.user.email_confirmed_at,
        lastSignInAt: data.user.last_sign_in_at ?? null,
      };
    },
  });
}

/** Web save payload: empty optional fields clear the column; an all-empty address is null. */
function guardianUpdate(values: GuardianSelfEditInput) {
  const v = guardianSelfEditSchema.parse(values);
  const addr = v.address;
  const hasAddress = !!addr && [addr.line1, addr.city, addr.state, addr.pincode].some((p) => p.length > 0);
  return {
    full_name: v.fullName,
    email: v.email || null,
    occupation: v.occupation || null,
    address: hasAddress && addr ? addr : null,
  };
}

export function useSaveGuardianProfile(tenantId: string | null, userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ guardianId, values }: { guardianId: string; values: GuardianSelfEditInput }) => {
      if (!userId) throw new GuardianProfileError("parentProfile.errors.session");
      const { data, error } = await supabase
        .from("guardians")
        .update(guardianUpdate(values))
        .eq("id", guardianId)
        .eq("profile_id", userId)
        .select("id");
      if (error) {
        const key =
          error.code === "23505"
            ? "parentProfile.errors.duplicate"
            : error.code === "42501" || error.code === "P0001"
              ? "parentProfile.errors.forbidden"
              : "parentProfile.errors.saveFailed";
        throw new GuardianProfileError(key, error.message);
      }
      // RLS filtered the row out (no longer this user's record): nothing was saved.
      if (!data || data.length === 0) throw new GuardianProfileError("parentProfile.errors.forbidden");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: guardianProfileKeys.guardian(tenantId, userId) });
    },
  });
}

/** Profile photo: private `avatars/{userId}/…`, then `profiles.avatar_path` (web parity). */
export function useChangeGuardianPhoto(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (asset: ImagePickerAsset) => {
      if (!userId) throw new GuardianProfileError("parentProfile.errors.session");
      try {
        return await uploadProfileAvatar({ userId, asset });
      } catch (e) {
        throw new GuardianProfileError("profile.photo.uploadFailed", e instanceof Error ? e.message : undefined);
      }
    },
    onSettled: () => {
      // The shell header and the Profile & Settings sheet show the photo.
      void qc.invalidateQueries({ queryKey: ["profile-summary"] });
    },
  });
}

/**
 * Remove the profile photo (web use-parent-profile `removePhoto`): clears the
 * caller's own `profiles.avatar_path` (`id = auth.uid()`), so the initials
 * show everywhere. The storage object is left in place, as on web and for the
 * student; nothing references it any more. Never optimistic: the header and
 * the sheet refresh from the server once the update lands.
 */
export function useRemoveGuardianPhoto(userId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      if (!userId) throw new GuardianProfileError("parentProfile.errors.session");
      const { data, error } = await supabase
        .from("profiles")
        .update({ avatar_path: null })
        .eq("id", userId)
        .select("id");
      if (error) throw new GuardianProfileError("parentProfile.errors.photoRemoveFailed", error.message);
      // RLS filtered the row out: nothing changed.
      if (!data || data.length === 0) throw new GuardianProfileError("parentProfile.errors.photoRemoveFailed");
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["profile-summary"] });
    },
  });
}

// ─── What each link shares (web PARENT_ACCESS_ITEMS, display order) ──────────

export type ParentAccessFlag = keyof Pick<
  ParentChild,
  | "can_view_child_profile"
  | "can_view_attendance"
  | "can_view_gate_events"
  | "can_view_finance"
  | "can_pay_fees"
  | "can_view_complaints"
  | "can_create_complaints"
  | "can_view_notices"
  | "can_view_room_allocation"
  | "can_view_documents"
>;

export const PARENT_ACCESS_ITEMS: ReadonlyArray<{ flag: ParentAccessFlag; key: string; icon: LucideIcon }> = [
  { flag: "can_view_child_profile", key: "profile", icon: IdCard },
  { flag: "can_view_attendance", key: "attendance", icon: CalendarCheck },
  { flag: "can_view_gate_events", key: "gatePass", icon: Footprints },
  { flag: "can_view_finance", key: "finance", icon: ReceiptText },
  { flag: "can_pay_fees", key: "payFees", icon: Wallet },
  { flag: "can_view_complaints", key: "complaints", icon: MessageSquareWarning },
  { flag: "can_create_complaints", key: "raiseComplaints", icon: MessageSquarePlus },
  { flag: "can_view_notices", key: "notices", icon: Megaphone },
  { flag: "can_view_room_allocation", key: "room", icon: DoorClosed },
  { flag: "can_view_documents", key: "documents", icon: FileText },
];

/** How many of the items above this link shares. */
export function sharedCount(child: ParentChild): number {
  return PARENT_ACCESS_ITEMS.filter((item) => child[item.flag]).length;
}

type Translate = (key: string, options?: Record<string, unknown>) => string;

/** "PENDING_REVIEW" → "Pending review"; null for empty input. Never shows a raw enum. */
export function humanise(value: string | null | undefined): string | null {
  if (!value || !value.trim()) return null;
  const words = value.trim().toLowerCase().replace(/[_-]+/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

function enumKey(value: string): string {
  return value
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
}

/** `student_guardians.relationship` is free text: known values translated, others humanised. */
export function relationshipLabel(t: Translate, value: string | null | undefined): string | null {
  const fallback = humanise(value);
  if (!value || !fallback) return null;
  return t(`parentProfile.relationships.${enumKey(value)}`, { defaultValue: fallback });
}
