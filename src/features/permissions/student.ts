/**
 * PORT of web useStudentPermissions (src/lib/staff-scope.ts) — the student's
 * own per-module overrides, same defaults as the SQL
 * `has_student_permission_for_user` (20260821060645_student_module_permissions.sql):
 * an absent key means allowed (view and edit). Client-side UI gating only; the
 * real enforcement is can_student_view_* / can_student_edit_* in RLS.
 */
import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

// The store, not `use-workspace`: post-login imports this file, so going
// through use-workspace (which imports post-login) would be a require cycle.
import { getWorkspaceState, subscribeWorkspace } from "@/features/auth/workspace-store";
import { toPermissionBag } from "@/features/permissions/warden";
import { supabase } from "@/lib/supabase";

export type StudentModule =
  | "profile"
  | "attendance"
  | "complaints"
  | "notices"
  | "finance"
  | "gate_passes"
  | "mess";

/** Modules with no student write action today: only ever Read / No access. */
const STUDENT_VIEW_ONLY_MODULES = new Set<StudentModule>(["attendance", "notices"]);

/** Pure resolver, shared by the hook and anything that already holds the bag. */
export function studentCan(
  bag: Record<string, boolean>,
  module: StudentModule,
  verb: "view" | "edit",
): boolean {
  if (verb === "edit" && STUDENT_VIEW_ONLY_MODULES.has(module)) return false;
  const override = bag[`student_${module}_${verb}`];
  return override !== undefined ? override : true;
}

/**
 * The student's permission bag for the ACTIVE workspace (V15): a student
 * enrolled in two hostels has one STUDENT role row per tenant, so the bag is
 * read for the workspace's tenant, not `get_user_role`'s latest grant.
 * Key: [tenantId, userId, "student-permissions"].
 */
export function useStudentPermissions() {
  const state = useSyncExternalStore(subscribeWorkspace, getWorkspaceState, getWorkspaceState);
  const active = state.status === "ready" ? state.active : null;
  const userId = state.status === "ready" ? state.userId : null;
  const tenantId = active?.role === "STUDENT" ? active.tenantId : null;
  const q = useQuery({
    queryKey: [tenantId, userId, "student-permissions"],
    enabled: !!userId && !!tenantId,
    staleTime: 60_000,
    queryFn: async () => {
      if (!userId || !tenantId) return null;
      const { data, error } = await supabase
        .from("role_assignments")
        .select("permissions")
        .eq("user_id", userId)
        .eq("tenant_id", tenantId)
        .eq("role", "STUDENT")
        .eq("is_active", true)
        .order("granted_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ?? null;
    },
  });
  const bag = toPermissionBag(q.data?.permissions);
  function can(module: StudentModule, verb: "view" | "edit"): boolean {
    return studentCan(bag, module, verb);
  }
  return { can, isLoading: q.isLoading };
}
