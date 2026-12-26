/**
 * The one logout path (V2-PLAN Phase 0 step 6). Order matters:
 * 1. unregister the push token while the JWT is still valid (Phase 6 / B16,
 *    src/features/push/registration.ts; time-boxed, never blocks logout);
 * 2. forget the workspace (in memory + the persisted selection);
 * 3. clear every cached query, the private files copied for sharing and
 *    the unresolved payment intents (clearPrivateDeviceState: no data from
 *    this user survives);
 * 4. end the Supabase session, which deletes it from SecureStore through the
 *    storage adapter in src/lib/supabase.ts.
 */
import type { QueryClient } from "@tanstack/react-query";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useCallback } from "react";

import { clearPendingCheckout } from "@/features/fees/pending-checkout";
import { unregisterPushForLogout } from "@/features/push/registration";
import { supabase } from "@/lib/supabase";

import { authRoutes } from "./post-login";
import { clearPrivateDeviceState } from "./private-files";
import { clearWorkspaceStore } from "./workspace-store";

/**
 * B16: `fn_unregister_push_token` for this device and the signing-out user
 * (skipped silently when B16 is not deployed). At most ~2.5 s; must never
 * block logout.
 */
export async function unregisterPushToken(): Promise<void> {
  await unregisterPushForLogout();
}

/**
 * `queryClient` is optional only for the root error boundary: there the root
 * layout (which owns the client) has already unmounted, so its cache is gone.
 */
export async function signOutCompletely(queryClient?: QueryClient): Promise<void> {
  try {
    await unregisterPushToken();
  } catch {
    // never block logout
  }
  await clearWorkspaceStore({ forgetSelection: true });
  queryClient?.clear();
  clearPrivateDeviceState();
  await clearPendingCheckout();
  const { error } = await supabase.auth.signOut();
  if (error) {
    // A network failure keeps the local session in supabase-js; drop it locally.
    await supabase.auth.signOut({ scope: "local" });
  }
}

/** Hook form: signs out, then replaces the stack with the login screen. */
export function useSignOut(): () => Promise<void> {
  const queryClient = useQueryClient();
  const router = useRouter();
  return useCallback(async () => {
    await signOutCompletely(queryClient);
    router.replace(authRoutes.login);
  }, [queryClient, router]);
}
