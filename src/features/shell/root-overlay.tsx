/**
 * Root overlays: the cross-role screens on the root Stack (`/notifications`,
 * `/change-password`, `/notification-settings`, `/push-priming`). They are
 * normally pushed above a role shell, but the registered `hostylia://` scheme
 * can also open them on a cold start, with nothing underneath (QA NAV-3):
 *
 * - signed out (no session at launch, or signed out meanwhile) → `redirect`
 *   is `"/"`: the index gate sends the user to login (RLS is the boundary;
 *   this only keeps a signed-out user off an empty screen);
 * - `useWorkspace()` starts the post-login pipeline on such a cold start, so
 *   the role (and its home) is known;
 * - `exit()` goes back when there is history, otherwise replaces with the
 *   role's home (or the index gate while the role is unknown);
 * - `headerLeft` is a Close button only when there is nothing to go back to.
 *
 * No root `unstable_settings` anchor on purpose: an anchor would also sit under
 * every deep link INTO a role shell, and its `<Redirect>` would bounce Back
 * straight into the shell again (an Android back loop).
 */
import { useRouter, type Href } from "expo-router";
import type { ReactNode } from "react";

import { destinationForRole } from "@/features/auth/post-login";
import { useWorkspace, useWorkspaceState } from "@/features/auth/use-workspace";
import { goBackOrReplace } from "@/lib/navigation";

import { HeaderCloseButton } from "./header";

export interface RootOverlay {
  /** Where to send a signed-out user (render `<Redirect href={redirect} />`). */
  redirect: Href | null;
  /** Leaves the overlay: back, or the role's home on an empty stack. */
  exit: () => void;
  /** Screen option: a Close button when the stack has nothing to go back to. */
  headerLeft: (() => ReactNode) | undefined;
}

export function useRootOverlay(): RootOverlay {
  const router = useRouter();
  const { role } = useWorkspace();
  const state = useWorkspaceState();
  const exit = () => goBackOrReplace(role ? destinationForRole(role) : "/");
  const hasHistory = router.canGoBack();
  return {
    redirect: state.status === "signed_out" ? "/" : null,
    exit,
    headerLeft: hasHistory ? undefined : () => <HeaderCloseButton onPress={exit} />,
  };
}
