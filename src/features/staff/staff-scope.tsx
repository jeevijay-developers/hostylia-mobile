/**
 * Staff scope (V2-PLAN §3 "Staff screens are role-agnostic modules that
 * receive { propertyId, permissions }").
 *
 * Every staff module (src/features/staff/<module>/) is mounted by a thin route
 * wrapper under app/warden/** or app/admin/**. The wrapper reads the
 * `StaffScope` resolved ONCE per route group and passes it down as
 * `StaffModuleProps`:
 *
 * | Shell        | Provider                                | propertyId                           | permissions                         |
 * |--------------|-----------------------------------------|--------------------------------------|-------------------------------------|
 * | Warden       | `WardenStaffScopeProvider` (this file)  | workspace property, else latest WARDEN grant with a property (web useMyStaffProperty) | shell snapshot = web warden-permissions port (empty-bag / non-empty-bag) |
 * | Hostel Admin | `AdminPropertyProvider` (admin-property) | header property switcher             | all true (V4)                       |
 *
 * Both providers resolve before the role's tabs mount, so a module never sees
 * a half-resolved scope. UI gating only: RLS is the authorization boundary.
 */
import { useQuery } from "@tanstack/react-query";
import { createContext, use, useMemo, type ReactNode } from "react";

import type { WorkspacePermissions } from "@/features/auth/post-login";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { supabase } from "@/lib/supabase";

export type StaffRole = "WARDEN" | "HOSTEL_ADMIN";

export interface StaffScope {
  /** Which shell mounted the module (drives `useStaffNavigator`). */
  kind: "warden" | "admin";
  role: StaffRole;
  tenantId: string | null;
  /** Active property; null when none is assigned (warden) or readable (admin). */
  propertyId: string | null;
  /** Block-scoped warden grant (role_assignments.block_id); null = property-wide / admin. */
  blockId: string | null;
  /** Warden: web warden-permissions port. Admin: every key true. */
  permissions: WorkspacePermissions;
}

/** What every staff module screen receives from its route wrapper. */
export type StaffModuleProps = Pick<StaffScope, "role" | "tenantId" | "propertyId" | "blockId" | "permissions">;

export function staffModuleProps(scope: StaffScope): StaffModuleProps {
  return {
    role: scope.role,
    tenantId: scope.tenantId,
    propertyId: scope.propertyId,
    blockId: scope.blockId,
    permissions: scope.permissions,
  };
}

const StaffScopeContext = createContext<StaffScope | null>(null);

export function StaffScopeProvider({ value, children }: { value: StaffScope; children: ReactNode }) {
  return <StaffScopeContext value={value}>{children}</StaffScopeContext>;
}

/** The scope of the enclosing staff shell, or null outside one. */
export function useOptionalStaffScope(): StaffScope | null {
  return use(StaffScopeContext);
}

/** The scope of the enclosing staff shell (Warden or Hostel Admin). */
export function useStaffScope(): StaffScope {
  const scope = use(StaffScopeContext);
  if (!scope) throw new Error("useStaffScope must be used inside the Warden or Hostel Admin shell.");
  return scope;
}

/** Route-wrapper helper: the scope as module props. */
export function useStaffModuleProps(): StaffModuleProps {
  const scope = useStaffScope();
  return useMemo(() => staffModuleProps(scope), [scope]);
}

// ─── Warden scope ───────────────────────────────────────────────────────────

/**
 * Resolves the Warden's scope from the shell snapshot (V15 workspace = one
 * role_assignments row): its property, block and permission bag. A grant
 * without a property falls back to the latest WARDEN grant WITH a property in
 * the same tenant (web src/lib/staff-scope.ts useMyStaffProperty; RLS shows a
 * user only their own role rows). Renders `loading` / `error` until known, so
 * the tabs mount with a settled scope.
 */
export function WardenStaffScopeProvider({
  loading,
  error,
  children,
}: {
  loading: ReactNode;
  error: (retry: () => void) => ReactNode;
  children: ReactNode;
}) {
  const shell = useShellWorkspace();
  const ws = shell.workspace;
  const tenantId = ws.tenantId;
  const needsFallback = !ws.propertyId && !!tenantId;

  const fallbackQ = useQuery({
    queryKey: ["staff-scope", "warden-property", ws.key],
    enabled: needsFallback,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<string | null> => {
      if (!tenantId) return null;
      const { data: session } = await supabase.auth.getSession();
      const userId = session.session?.user.id;
      if (!userId) return null;
      const { data, error: readError } = await supabase
        .from("role_assignments")
        .select("property_id")
        .eq("user_id", userId)
        .eq("tenant_id", tenantId)
        .eq("role", "WARDEN")
        .eq("is_active", true)
        .is("revoked_at", null)
        .not("property_id", "is", null)
        .order("granted_at", { ascending: false })
        .limit(1);
      if (readError) throw new Error(readError.message);
      return data?.[0]?.property_id ?? null;
    },
  });

  const propertyId = ws.propertyId ?? fallbackQ.data ?? null;
  const value = useMemo<StaffScope>(
    () => ({
      kind: "warden",
      role: "WARDEN",
      tenantId,
      propertyId,
      blockId: ws.blockId,
      permissions: shell.permissions,
    }),
    [tenantId, propertyId, ws.blockId, shell.permissions],
  );

  if (needsFallback) {
    if (fallbackQ.isError && fallbackQ.data === undefined) return error(() => void fallbackQ.refetch());
    if (fallbackQ.isPending) return loading;
  }
  return <StaffScopeProvider value={value}>{children}</StaffScopeProvider>;
}

// ─── Operations hub (admin) ─────────────────────────────────────────────────

/** Segments of the admin Operations hub (V2-PLAN §4, plus Complaints, which web gives admins). */
export type OperationsSegment = "brief" | "complaints" | "gate" | "attendance" | "mess" | "visitors";

/** Inner tabs of the Gate module (`?tab=` on the gate screen). */
export type GateTabParam = "approvals" | "scan" | "visitors" | "feed";

/**
 * Gate deep-link views (`?view=` on the gate screen): today's visitors
 * (Visitors tab, All, today only) and today's late returns (Feed tab, Late,
 * today only: the Brief / dashboard "Late returns" KPI).
 */
export type GateViewParam = "visitors-today" | "late-today";

/**
 * Extra URL state a segment reads: the Attendance module's `?status=` filter,
 * the Complaints module's deep links under their own names
 * (`?complaintStatus=`, `?complaintId=`) so they never collide with Attendance,
 * and the Gate module's `?view=`.
 */
export interface OperationsSegmentParams {
  status?: string;
  complaintStatus?: string;
  complaintId?: string;
  gateView?: GateViewParam;
}

export interface OperationsHub {
  /** Switch the hub segment in place (and the gate inner tab / segment params, if given). */
  select: (segment: OperationsSegment, gateTab?: GateTabParam, params?: OperationsSegmentParams) => void;
}

const OperationsHubContext = createContext<OperationsHub | null>(null);

export function OperationsHubProvider({ value, children }: { value: OperationsHub; children: ReactNode }) {
  return <OperationsHubContext value={value}>{children}</OperationsHubContext>;
}

/** The hub a module is mounted in, or null outside the admin Operations hub. */
export function useOperationsHub(): OperationsHub | null {
  return use(OperationsHubContext);
}
