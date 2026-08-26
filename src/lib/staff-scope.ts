import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";

/**
 * Returns the property_id the current staff user (Warden, etc.) is assigned to.
 * Mirrors web src/lib/staff-scope.ts — reads role_assignments which RLS exposes
 * to the authenticated user as their own rows only.
 */
export function useMyStaffProperty(
  userId: string | null | undefined,
  fallbackId?: string | null,
  tenantId?: string | null,
) {
  return useQuery({
    queryKey: ["my-staff-property", userId, fallbackId, tenantId],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async () => {
      if (fallbackId) return fallbackId;
      let q = supabase
        .from("role_assignments")
        .select("property_id")
        .eq("user_id", userId!)
        .eq("is_active", true)
        .not("property_id", "is", null)
        .order("granted_at", { ascending: false })
        .limit(1);
      if (tenantId) q = q.eq("tenant_id", tenantId);
      const { data } = await q;
      return (data?.[0]?.property_id as string | null) ?? null;
    },
  });
}

// Same defaults as web / SQL: keys absent from permissions mean role default,
// which for Warden is true except these three opt-in capabilities.
const WARDEN_KEY_DEFAULT_FALSE = new Set([
  "students_delete",
  "rooms_beds_create",
  "rooms_beds_delete",
]);

/**
 * Client-side UI gating for Warden module keys. Real enforcement is RLS.
 */
export function useWardenPermissions() {
  const { data: role } = useResolvedRole();
  const q = useQuery({
    queryKey: ["my-warden-permissions", role?.userId, role?.tenantId],
    enabled: !!role?.userId && role.role === "WARDEN",
    staleTime: 60_000,
    queryFn: async () => {
      let query = supabase
        .from("role_assignments")
        .select("property_id, block_id, permissions")
        .eq("user_id", role!.userId!)
        .eq("role", "WARDEN")
        .eq("is_active", true)
        .order("granted_at", { ascending: false })
        .limit(1);
      if (role?.tenantId) query = query.eq("tenant_id", role.tenantId);
      const { data } = await query.maybeSingle();
      return data ?? null;
    },
  });
  const permissions = (q.data?.permissions ?? {}) as Record<string, boolean>;
  function can(key: string): boolean {
    const override = permissions[key];
    if (override !== undefined) return override;
    return !WARDEN_KEY_DEFAULT_FALSE.has(key);
  }
  return {
    can,
    propertyId: q.data?.property_id ?? null,
    blockId: q.data?.block_id ?? null,
    isLoading: q.isLoading,
  };
}
