import type { Href } from "expo-router";
import { router } from "expo-router";

/**
 * Pop stack when history exists; otherwise replace with a safe fallback.
 * Use for header back buttons so empty stacks never jump oddly.
 */
export function goBackOrReplace(fallback: Href) {
  if (router.canGoBack()) {
    router.back();
    return;
  }
  router.replace(fallback);
}
