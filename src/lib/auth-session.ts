import { type Href, type useRouter } from "expo-router";

import { destinationForRole } from "@/lib/role-redirect";
import { studentTab } from "@/lib/routes";
import { supabase } from "@/lib/supabase";
import type { AppRole } from "@/lib/user-role";

export const INTENDED_STUDENT_ROLE = "STUDENT";

type AppRouter = ReturnType<typeof useRouter>;

export async function syncProfileAfterAuth(opts: {
  fullName?: string;
  phone?: string;
}): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return;

  const patch: { full_name?: string; phone?: string } = {};
  if (opts.fullName?.trim()) patch.full_name = opts.fullName.trim();
  if (opts.phone) patch.phone = opts.phone;
  if (Object.keys(patch).length === 0) return;

  await supabase.from("profiles").update(patch).eq("id", user.id);
}

/**
 * Resolve role from memberships / guardian / signup metadata, then route.
 */
export async function resolveAndGo(router: AppRouter): Promise<void> {
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) {
    router.replace("/login");
    return;
  }

  const { data: isSuperAdmin } = await supabase.rpc("is_super_admin", {
    _user_id: user.id,
  });
  if (isSuperAdmin) {
    router.replace("/unsupported-role");
    return;
  }

  const { data: memberships } = await supabase
    .from("tenant_memberships")
    .select("tenant_id, status")
    .eq("user_id", user.id)
    .eq("status", "ACTIVE")
    .limit(1);

  if (memberships && memberships.length > 0) {
    const tenantId = memberships[0].tenant_id as string;
    const { data: role } = await supabase.rpc("get_user_role", {
      p_user_id: user.id,
      p_tenant_id: tenantId,
    });
    router.replace(destinationForRole((role as AppRole) ?? null) as Href);
    return;
  }

  if (user.phone) {
    const normalized = user.phone.startsWith("+")
      ? user.phone
      : `+${user.phone}`;
    const { data: guardianRows } = await supabase
      .from("guardians")
      .select("id")
      .eq("phone", normalized)
      .limit(1);
    if (guardianRows && guardianRows.length > 0) {
      router.replace("/(parent)");
      return;
    }
  }

  const intended = (user.user_metadata as { intended_role?: string } | undefined)
    ?.intended_role;
  if (intended === INTENDED_STUDENT_ROLE) {
    router.replace(studentTab.home);
    return;
  }

  router.replace("/login");
}
