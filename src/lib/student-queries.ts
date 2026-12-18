/**
 * Shared TanStack Query hooks for the Student portal.
 * Mirrors the patterns from the web's src/lib/complaint.ts and src/lib/kyc.ts.
 * All reads go through the RLS-authed client — no service-role key.
 */
import { useQuery } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";

import { useWorkspaceState } from "@/features/auth/use-workspace";
import { supabase } from "@/lib/supabase";

const OPEN_ALLOCATION_STATUSES = [
  "PENDING_AGREEMENT",
  "PENDING_PAYMENT",
  "ACTIVE",
  "NOTICE_GIVEN",
  "MOVE_OUT_INSPECTION",
] as const;

/** Student row enriched with current allocation and bed path. */
export interface StudentSelf {
  id: string;
  tenant_id: string;
  property_id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  admission_number: string;
  status: string;
  is_minor: boolean;
  gender: string | null;
  date_of_birth: string | null;
  academic_institute: string | null;
  course_name: string | null;
  academic_year: string | null;
  photo_path: string | null;
  /** When the student joined the hostel (admission record). */
  joined_at: string | null;
  property_name: string | null;
  /** The property's city (Home header: "Residency • City"). */
  property_city: string | null;
  allocation: {
    id: string;
    bed_id: string | null;
    room_id: string | null;
    block_id: string | null;
    status: string;
    beds: {
      code: string;
      /** `room_type` (SINGLE / DOUBLE / …) and `capacity` give the Room sheet's "Occupancy". */
      rooms: { room_number: string; room_type: string | null; capacity: number | null } | null;
      floors: { name: string; floor_number: number } | null;
      blocks: { name: string } | null;
    } | null;
  } | null;
}

/**
 * The student row of the ACTIVE workspace (V15 switcher), or null when the
 * active workspace is not a student one. A student enrolled in two tenants
 * has one `students` row per tenant; this picks the one the shell is showing.
 */
export function useActiveStudentId(): string | null {
  const state = useWorkspaceState();
  return state.status === "ready" ? (state.active?.studentId ?? null) : null;
}

/**
 * Fetches the current user's student record + active allocation, for the
 * active workspace's student row (newest row only when none is selected).
 * Key is ["student-self", studentId]; invalidating ["student-self"] still
 * matches every variant.
 */
export function useStudentSelf() {
  const studentId = useActiveStudentId();
  return useQuery<StudentSelf | null>({
    queryKey: ["student-self", studentId],
    staleTime: 60_000,
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      let studentQuery = supabase
        .from("students")
        .select(
          "id, tenant_id, property_id, full_name, phone, email, admission_number, status, is_minor, gender, date_of_birth, academic_institute, course_name, academic_year, photo_path, joined_at, properties(name, city)",
        )
        .eq("profile_id", u.user.id)
        .is("deleted_at", null);
      if (studentId) studentQuery = studentQuery.eq("id", studentId);
      // PostgREST returns failures (network included) as `{ error }`: throw so
      // screens show their error + Retry state instead of caching "no record".
      const { data: s, error: studentError } = await studentQuery
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (studentError) throw new Error(studentError.message);
      if (!s) return null;

      // A failed allocation read must not become "no allocation": a complaint
      // filed from it would lose its block/room/bed (warden routing).
      const { data: alloc, error: allocError } = await supabase
        .from("allocations")
        .select(
          "id, bed_id, room_id, block_id, status, beds(code, rooms(room_number, room_type, capacity), floors(name, floor_number), blocks(name))",
        )
        .eq("student_id", s.id)
        .is("deleted_at", null)
        .in("status", OPEN_ALLOCATION_STATUSES)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (allocError) throw new Error(allocError.message);

      const row = s as typeof s & {
        properties?: { name?: string; city?: string | null } | null;
        photo_path?: string | null;
      };
      const { properties: _properties, ...studentFields } = row;

      let photoPath = row.photo_path ?? null;
      if (!photoPath) {
        // Optional fallback photo: a failed read just means "no photo".
        const { data: profile } = await supabase
          .from("profiles")
          .select("avatar_path")
          .eq("id", u.user.id)
          .maybeSingle();
        photoPath = profile?.avatar_path ?? null;
      }

      return {
        ...(studentFields as unknown as Omit<StudentSelf, "allocation" | "property_name" | "property_city" | "photo_path">),
        photo_path: photoPath,
        property_name: row.properties?.name ?? null,
        property_city: row.properties?.city ?? null,
        allocation: (alloc as StudentSelf["allocation"]) ?? null,
      };
    },
  });
}

/** The active workspace's tenant (null until the workspace is ready). */
export function useActiveTenantId(): string | null {
  const state = useWorkspaceState();
  return state.status === "ready" ? (state.active?.tenantId ?? null) : null;
}

/** Query keys of the student KYC domain: [tenantId, studentId, "kyc", …]. */
export const kycKeys = {
  verified: (tenantId: string | null, studentId: string | null | undefined) =>
    [tenantId, studentId ?? null, "kyc", "verified"] as const,
  documents: (tenantId: string | null, studentId: string | null | undefined) =>
    [tenantId, studentId ?? null, "kyc", "documents"] as const,
};

/** Matches every KYC query of any student/tenant (for invalidation after a KYC event). */
export function isKycQueryKey(queryKey: readonly unknown[]): boolean {
  return queryKey[2] === "kyc";
}

/**
 * Whether the signed-in student's KYC is complete, from the authoritative RPC
 * `is_student_kyc_verified(auth.uid())` (plan D8) — the same check RLS uses to
 * hide every student module until all documents are VERIFIED. Refetched every
 * time a screen using it gains focus (and every 30 s until verified, as web).
 * Fails closed: `complete` is false while loading or on error.
 */
export function useKycComplete(studentId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  const q = useQuery({
    queryKey: kycKeys.verified(tenantId, studentId),
    enabled: !!studentId,
    staleTime: 0,
    refetchInterval: (query) => (query.state.data === true ? false : 30_000),
    queryFn: async (): Promise<boolean> => {
      const { data: session } = await supabase.auth.getSession();
      const userId = session.session?.user.id;
      if (!userId) return false;
      const { data, error } = await supabase.rpc("is_student_kyc_verified", {
        _user_id: userId,
      });
      if (error) throw new Error(error.message);
      return data === true;
    },
  });
  const { refetch } = q;
  useFocusEffect(
    useCallback(() => {
      if (studentId) void refetch();
    }, [refetch, studentId]),
  );
  return {
    complete: q.data ?? false,
    isLoading: q.isLoading,
    /** The first read failed (no cached answer). */
    isError: q.isError && q.data === undefined,
    refetch: () => void refetch(),
  };
}
