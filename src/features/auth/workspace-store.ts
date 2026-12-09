/**
 * Selected-workspace state (V15). Client-only, cross-screen state with no
 * server data of its own beyond the resolved workspace list, so a tiny
 * external store (useSyncExternalStore) instead of a new dependency.
 *
 * Only the selected workspace KEY is persisted (SecureStore, per user); the
 * list itself is re-resolved from the database on every launch, so a revoked
 * role can never be restored from storage.
 */
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import type { Workspace, WorkspacePermissions } from "./post-login";

export type WorkspaceState =
  | { status: "idle" }
  | { status: "signed_out" }
  | { status: "resolving"; userId: string }
  | {
      status: "ready";
      userId: string;
      workspaces: Workspace[];
      active: Workspace | null;
      permissions: WorkspacePermissions;
      /** B5 not deployed: an unlinked user may need one web sign-in to finish linking. */
      linkSkipped: boolean;
      /**
       * B24 (D-TAKEOVER): this phone matches a guardian record already linked to another
       * login; a Hostel Admin review is open, so Access pending says so. False before B24.
       */
      guardianReviewPending: boolean;
    }
  | { status: "error"; userId: string | null; message: string };

let state: WorkspaceState = { status: "idle" };
const listeners = new Set<() => void>();

export function getWorkspaceState(): WorkspaceState {
  return state;
}

export function setWorkspaceState(next: WorkspaceState): void {
  state = next;
  for (const listener of listeners) listener();
}

export function subscribeWorkspace(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

// ─── Persistence ────────────────────────────────────────────────────────────

/** SecureStore keys allow [A-Za-z0-9._-]; user ids are UUIDs. */
function storageKey(userId: string): string {
  return `hostylia.workspace.${userId}`;
}

export async function readStoredWorkspaceKey(userId: string): Promise<string | null> {
  try {
    if (Platform.OS === "web") return globalThis.localStorage?.getItem(storageKey(userId)) ?? null;
    return await SecureStore.getItemAsync(storageKey(userId));
  } catch {
    return null;
  }
}

export async function writeStoredWorkspaceKey(userId: string, key: string): Promise<void> {
  try {
    if (Platform.OS === "web") {
      globalThis.localStorage?.setItem(storageKey(userId), key);
      return;
    }
    await SecureStore.setItemAsync(storageKey(userId), key);
  } catch {
    // A lost preference only means the default workspace next launch.
  }
}

async function deleteStoredWorkspaceKey(userId: string): Promise<void> {
  try {
    if (Platform.OS === "web") {
      globalThis.localStorage?.removeItem(storageKey(userId));
      return;
    }
    await SecureStore.deleteItemAsync(storageKey(userId));
  } catch {
    // ignore
  }
}

/**
 * Logout: forget the in-memory workspace and, when `forgetSelection`, the
 * persisted selection for the user who is signing out.
 */
export async function clearWorkspaceStore(opts?: { forgetSelection?: boolean }): Promise<void> {
  const current = state;
  const userId =
    current.status === "ready" || current.status === "resolving"
      ? current.userId
      : current.status === "error"
        ? current.userId
        : null;
  if (opts?.forgetSelection && userId) await deleteStoredWorkspaceKey(userId);
  setWorkspaceState({ status: "signed_out" });
}
