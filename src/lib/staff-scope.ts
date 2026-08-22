import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

/**
 * Returns the property_id the current staff user (Warden, etc.) is assigned to.
 * Mirrors web src/lib/staff-scope.ts — reads role_assignments which RLS exposes
 * to the authenticated user as their own rows only.
 */
export function useMyStaffProperty(
  userId: string | null | undefined,
  fallbackId?: string | null,
) {
  return useQuery({
    queryKey: ["my-staff-property", userId, fallbackId],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async () => {
      if (fallbackId) return fallbackId;
      const { data } = await supabase
        .from("role_assignments")
        .select("property_id")
        .eq("user_id", userId!)
        .eq("is_active", true)
        .not("property_id", "is", null)
        .order("granted_at", { ascending: false })
        .limit(1);
      return (data?.[0]?.property_id as string | null) ?? null;
    },
  });
}
