import { useQueryClient } from "@tanstack/react-query";
import { useNavigationContainerRef, useRouter } from "expo-router";
import { useCallback, useEffect, useSyncExternalStore } from "react";

import {
  destinationForWorkspace,
  ensureWorkspace,
  hasMultipleRolesOrTenants,
  NO_PERMISSIONS,
  prepareWorkspace,
  runPostLoginPipeline,
  shellRouteName,
  type Workspace,
  type WorkspacePermissions,
  type WorkspaceRole,
} from "./post-login";
import { clearPrivateDeviceState } from "./private-files";
import { getWorkspaceState, subscribeWorkspace, type WorkspaceState } from "./workspace-store";

export function useWorkspaceState(): WorkspaceState {
  return useSyncExternalStore(subscribeWorkspace, getWorkspaceState, getWorkspaceState);
}

export interface UseWorkspaceResult {
  role: WorkspaceRole | null;
  tenantId: string | null;
  propertyId: string | null;
  studentId: string | null;
  guardianId: string | null;
  permissions: WorkspacePermissions;
  userId: string | null;
  workspace: Workspace | null;
  workspaces: Workspace[];
  /** V15: show the Profile switcher only with more than one role or tenant. */
  canSwitch: boolean;
  isLoading: boolean;
  isError: boolean;
  error: string | null;
  /** Re-runs the full post-login pipeline (linking, invites, workspaces). */
  refresh: () => Promise<void>;
  /**
   * V15 switch: re-resolves permissions for `key`, clears every cached query
   * (all are tenant/property/user scoped) and remounts the new role's shell
   * at its first tab. The one place the tabs are allowed to remount.
   */
  switchWorkspace: (key: string) => Promise<boolean>;
}

/**
 * V15 workspace switch, usable without `useWorkspace()` (which also starts the
 * post-login pipeline): re-resolves permissions for `key`, clears every cached
 * query (all are tenant/property/user scoped) and remounts the new role's
 * shell at its first tab. Resolves true when the switch was published.
 * Shared by the Profile switcher and push taps (src/features/push).
 */
export function useSwitchWorkspace(): (key: string) => Promise<boolean> {
  const queryClient = useQueryClient();
  const router = useRouter();
  const navigationRef = useNavigationContainerRef();

  return useCallback(
    async (key: string) => {
      const prepared = await prepareWorkspace(key);
      if (!prepared) return false;
      // Every query key is scoped by tenant/property/user: drop them all (plan §3)
      // before the new shell mounts, so nothing from the old workspace shows.
      queryClient.clear();
      // The old workspace's private file copies and payment intents go too.
      clearPrivateDeviceState();
      if (!prepared.commit()) return false;
      const root = shellRouteName(prepared.workspace.role);
      if (root && navigationRef.isReady()) {
        // Same tick as the publish: the old portal (with any sheet or inbox
        // above it) is replaced by a fresh one, so its tab stacks start over
        // and it never renders against the new workspace. A same-role switch
        // (e.g. warden at another property) remounts too.
        navigationRef.resetRoot({ index: 0, routes: [{ name: root }] });
      } else {
        router.replace(destinationForWorkspace(prepared.workspace));
      }
      return true;
    },
    [navigationRef, queryClient, router],
  );
}

/**
 * The active workspace for the signed-in user. Starts the post-login pipeline
 * if nothing has resolved it yet this session.
 */
export function useWorkspace(): UseWorkspaceResult {
  const state = useWorkspaceState();

  useEffect(() => {
    // Only a cold start; after sign-out the next sign-in runs the pipeline itself.
    if (state.status === "idle") ensureWorkspace();
  }, [state.status]);

  const refresh = useCallback(async () => {
    await runPostLoginPipeline({ force: true });
  }, []);

  const switchWorkspace = useSwitchWorkspace();

  const ready = state.status === "ready" ? state : null;
  const active = ready?.active ?? null;
  return {
    role: active?.role ?? null,
    tenantId: active?.tenantId ?? null,
    propertyId: active?.propertyId ?? null,
    studentId: active?.studentId ?? null,
    guardianId: active?.guardianId ?? null,
    permissions: ready?.permissions ?? NO_PERMISSIONS,
    userId:
      state.status === "ready" || state.status === "resolving"
        ? state.userId
        : state.status === "error"
          ? state.userId
          : null,
    workspace: active,
    workspaces: ready?.workspaces ?? [],
    canSwitch: ready ? hasMultipleRolesOrTenants(ready.workspaces) : false,
    isLoading: state.status === "idle" || state.status === "resolving",
    isError: state.status === "error",
    error: state.status === "error" ? state.message : null,
    refresh,
    switchWorkspace,
  };
}
