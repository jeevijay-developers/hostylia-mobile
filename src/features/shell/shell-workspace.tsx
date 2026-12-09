/**
 * The workspace a role shell is mounted for (V2-PLAN §3 rules).
 *
 * NativeTabs remounts its navigator (and loses every tab's stack) whenever the
 * set of triggers changes. So the shell reads role, permissions and module
 * flags from a SNAPSHOT taken when the post-login pipeline is `ready`, and only
 * replaces it when the active workspace KEY changes (a workspace switch). A
 * background refresh (`resolving` → `ready` with the same key) never changes
 * what the tabs show, so tabs are never hidden after mount.
 */
import { createContext, use, useEffect, useState, type ReactNode } from "react";

import type { Workspace, WorkspacePermissions } from "@/features/auth/post-login";
import { useWorkspaceState } from "@/features/auth/use-workspace";
import type { WorkspaceState } from "@/features/auth/workspace-store";

export interface ShellWorkspace {
  /** Workspace identity; the NativeTabs navigator is keyed by it. */
  key: string;
  workspace: Workspace;
  permissions: WorkspacePermissions;
}

function snapshotOf(state: WorkspaceState): ShellWorkspace | null {
  if (state.status !== "ready" || !state.active) return null;
  return { key: state.active.key, workspace: state.active, permissions: state.permissions };
}

/**
 * Stable snapshot of the active workspace: set from the first `ready` state,
 * replaced only on a workspace switch (different key).
 */
export function useShellSnapshot(): { snapshot: ShellWorkspace | null; state: WorkspaceState } {
  const state = useWorkspaceState();
  const [snapshot, setSnapshot] = useState<ShellWorkspace | null>(() => snapshotOf(state));

  useEffect(() => {
    const next = snapshotOf(state);
    if (!next) return;
    setSnapshot((prev) => (prev && prev.key === next.key ? prev : next));
  }, [state]);

  return { snapshot, state };
}

const ShellWorkspaceContext = createContext<ShellWorkspace | null>(null);

export function ShellWorkspaceProvider({
  value,
  children,
}: {
  value: ShellWorkspace;
  children: ReactNode;
}) {
  return <ShellWorkspaceContext value={value}>{children}</ShellWorkspaceContext>;
}

/** The snapshot the enclosing role shell was mounted for. */
export function useShellWorkspace(): ShellWorkspace {
  const value = use(ShellWorkspaceContext);
  if (!value) throw new Error("useShellWorkspace must be used inside a role shell (RoleShellGate).");
  return value;
}
