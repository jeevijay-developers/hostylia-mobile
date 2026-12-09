import { supabase } from "@/lib/supabase";

/**
 * Role resolution and post-login routing moved to src/features/auth/post-login.ts
 * (the one pipeline). What remains here is used by the dev-only OTP stub.
 */

/** Legacy user-metadata marker set by the dev OTP stub. Not read by role resolution. */
export const INTENDED_STUDENT_ROLE = "STUDENT";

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
