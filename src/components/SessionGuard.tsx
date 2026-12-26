import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "expo-router";
import { useEffect } from "react";

import { clearPrivateDeviceState } from "@/features/auth/private-files";
import { clearWorkspaceStore } from "@/features/auth/workspace-store";
import { clearPendingCheckout } from "@/features/fees/pending-checkout";
import { handlePushSignedOut } from "@/features/push/registration";
import { supabase } from "@/lib/supabase";

const PUBLIC_PREFIXES = ["/login", "/otp"];

function isPublicPath(path: string | null): boolean {
  if (!path || path === "/") return true;
  return PUBLIC_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
}

/**
 * Sends the user to login when the persisted session is revoked or cannot refresh.
 */
export function SessionGuard() {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event !== "SIGNED_OUT") return;
      // Revoked / expired session or a sign-out from any screen: drop every trace.
      // Push first: stop the old session's registration and, when the server row
      // could not be removed, destroy the native token (registration.ts).
      handlePushSignedOut();
      void clearWorkspaceStore();
      queryClient.clear();
      // KYC / complaint / CSV copies, payment intents and the open checkout: an involuntary
      // sign-out must leave as little behind as the explicit logout.
      clearPrivateDeviceState();
      void clearPendingCheckout();
      if (!isPublicPath(pathname)) {
        router.replace("/login");
      }
    });
    return () => {
      data.subscription.unsubscribe();
    };
  }, [pathname, queryClient, router]);

  return null;
}
