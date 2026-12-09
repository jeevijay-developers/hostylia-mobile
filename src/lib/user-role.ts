/**
 * Compatibility adapter. Role resolution now lives in ONE place —
 * src/features/auth/post-login.ts (pipeline) + use-workspace.ts (hook) — and
 * this file only maps the active workspace onto the old `useResolvedRole()`
 * shape so existing screens keep working. New code: use `useWorkspace()`.
 */
import { useWorkspace } from "@/features/auth/use-workspace";
import type { WorkspaceRole } from "@/features/auth/post-login";

/** Full Hostylia role set (same six as web; never invent a seventh). */
export type AppRole = WorkspaceRole | null;

export interface ResolvedRole {
  role: AppRole;
  tenantId: string | null;
  userId: string | null;
}

export interface ResolvedRoleQuery {
  data: ResolvedRole | undefined;
  isLoading: boolean;
  isError: boolean;
  refetch: () => Promise<void>;
}

/** @deprecated Use `useWorkspace()` from `@/features/auth/use-workspace`. */
export function useResolvedRole(): ResolvedRoleQuery {
  const ws = useWorkspace();
  const ready = !ws.isLoading && !ws.isError && ws.userId !== null;
  return {
    data: ready ? { role: ws.role, tenantId: ws.tenantId, userId: ws.userId } : undefined,
    isLoading: ws.isLoading,
    isError: ws.isError,
    refetch: ws.refresh,
  };
}
