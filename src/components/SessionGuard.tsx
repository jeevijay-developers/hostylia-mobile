import { useQueryClient } from "@tanstack/react-query";
import { usePathname, useRouter } from "expo-router";
import { useEffect } from "react";

import { supabase } from "@/lib/supabase";

const PUBLIC_PREFIXES = ["/login", "/otp", "/signup"];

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
      queryClient.clear();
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
