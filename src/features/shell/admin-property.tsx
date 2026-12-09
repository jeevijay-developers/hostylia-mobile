/**
 * Hostel Admin active property (V2-PLAN §4 "Admins also get a
 * property-switcher pill", web `PropertySwitcher` + `usePropertyStore`).
 *
 * - The list is every property of the active workspace's tenant the admin can
 *   read (RLS decides; same query as the web switcher), sorted by name.
 * - The selection is client-only UI state, persisted per user + tenant in
 *   SecureStore (the web persists it in localStorage). A stored id that is no
 *   longer in the list falls back to the workspace's own property, then the
 *   first property, then none: same reconciliation as the web.
 * - `AdminPropertyProvider` resolves the selection BEFORE the admin tabs mount
 *   (no flash of the wrong property), then provides it plus the admin
 *   `StaffScope`, so the warden modules mounted by the admin read it.
 * - Switching clears the tenant/property-scoped query cache: once every
 *   mounted screen has moved to the new property's keys, all queries left
 *   without an observer (the old property's data) are removed.
 */
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import * as SecureStore from "expo-secure-store";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { Platform } from "react-native";

import { useWorkspace } from "@/features/auth/use-workspace";
import { StaffScopeProvider, type StaffScope } from "@/features/staff/staff-scope";
import { isNotificationsKey } from "@/lib/notifications";
import { supabase } from "@/lib/supabase";

import { useShellWorkspace } from "./shell-workspace";

export interface AdminProperty {
  id: string;
  name: string;
  city: string;
  state: string;
}

// ─── Persisted selection (tiny external store, like workspace-store) ─────────

const selections = new Map<string, string | null>();
const hydrated = new Set<string>();
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** SecureStore keys allow [A-Za-z0-9._-]; ids are UUIDs. */
function storageKey(scopeKey: string): string {
  return `hostylia.adminProperty.${scopeKey}`;
}

async function readStored(scopeKey: string): Promise<string | null> {
  try {
    if (Platform.OS === "web") return globalThis.localStorage?.getItem(storageKey(scopeKey)) ?? null;
    return await SecureStore.getItemAsync(storageKey(scopeKey));
  } catch {
    return null;
  }
}

async function writeStored(scopeKey: string, propertyId: string): Promise<void> {
  try {
    if (Platform.OS === "web") {
      globalThis.localStorage?.setItem(storageKey(scopeKey), propertyId);
      return;
    }
    await SecureStore.setItemAsync(storageKey(scopeKey), propertyId);
  } catch {
    // A lost preference only means the default property next launch.
  }
}

async function hydrate(scopeKey: string): Promise<void> {
  if (hydrated.has(scopeKey)) return;
  const stored = await readStored(scopeKey);
  if (!hydrated.has(scopeKey)) {
    // A pick made while reading wins over the stored value.
    if (!selections.has(scopeKey)) selections.set(scopeKey, stored);
    hydrated.add(scopeKey);
    notify();
  }
}

/** The admin's readable properties of `tenantId` (the switcher list). */
function adminPropertiesKey(tenantId: string | null) {
  return ["admin-properties", tenantId] as const;
}

function selectionScopeKey(userId: string | null, tenantId: string | null): string {
  return `${userId ?? "-"}.${tenantId ?? "-"}`;
}

/**
 * Push tap (src/features/push/PushBindings.tsx): makes `propertyId` the
 * admin's active property for (user, tenant), exactly like a pick in the
 * switcher, but only when it is in the admin's loaded property list (a
 * property the admin cannot read never replaces a valid selection). Returns
 * true when the stored selection changed.
 */
export function selectAdminPropertyFor(
  queryClient: QueryClient,
  userId: string,
  tenantId: string,
  propertyId: string,
): boolean {
  const list = queryClient.getQueryData<AdminProperty[]>(adminPropertiesKey(tenantId));
  if (!list?.some((p) => p.id === propertyId)) return false;
  const scopeKey = selectionScopeKey(userId, tenantId);
  if (selections.get(scopeKey) === propertyId) return false;
  selections.set(scopeKey, propertyId);
  hydrated.add(scopeKey);
  notify();
  void writeStored(scopeKey, propertyId);
  return true;
}

// ─── Context ────────────────────────────────────────────────────────────────

export interface AdminPropertyState {
  properties: AdminProperty[];
  /** The active property, or null when the tenant has none the admin can read. */
  active: AdminProperty | null;
  select: (propertyId: string) => void;
}

const AdminPropertyContext = createContext<AdminPropertyState | null>(null);

/**
 * The admin's property state, or null outside the Hostel Admin shell (shared
 * staff / finance screens that also mount for the warden / accountant).
 */
export function useAdminPropertyOptional(): AdminPropertyState | null {
  return use(AdminPropertyContext);
}

/** The admin's active property (inside the Hostel Admin shell only). */
export function useAdminProperty(): AdminPropertyState {
  const value = use(AdminPropertyContext);
  if (!value) throw new Error("useAdminProperty must be used inside the admin shell.");
  return value;
}

/**
 * Query keys that are not property data and survive a property switch.
 * Notifications (`[tenantId, "notifications", …]`) belong to the user and the
 * tenant, which a property switch does not change.
 */
const KEEP_ON_SWITCH = new Set(["admin-properties", "profile-summary"]);

export function AdminPropertyProvider({
  loading,
  error,
  children,
}: {
  /** Rendered until the list and the stored selection are known. */
  loading: ReactNode;
  /** Rendered when the list fails to load. */
  error: (retry: () => void) => ReactNode;
  children: ReactNode;
}) {
  const shell = useShellWorkspace();
  const { userId } = useWorkspace();
  const queryClient = useQueryClient();
  const tenantId = shell.workspace.tenantId;
  const scopeKey = selectionScopeKey(userId, tenantId);

  const propertiesQ = useQuery({
    queryKey: adminPropertiesKey(tenantId),
    enabled: !!tenantId,
    staleTime: 60_000,
    queryFn: async (): Promise<AdminProperty[]> => {
      if (!tenantId) return [];
      const { data, error: readError } = await supabase
        .from("properties")
        .select("id, name, city, state")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .order("name");
      if (readError) throw new Error(readError.message);
      return data ?? [];
    },
  });

  useEffect(() => {
    void hydrate(scopeKey);
  }, [scopeKey]);

  const isHydrated = useSyncExternalStore(
    subscribe,
    () => hydrated.has(scopeKey),
    () => hydrated.has(scopeKey),
  );
  const storedId = useSyncExternalStore(
    subscribe,
    () => selections.get(scopeKey) ?? null,
    () => selections.get(scopeKey) ?? null,
  );

  const list = useMemo(() => propertiesQ.data ?? [], [propertiesQ.data]);
  const active =
    list.find((p) => p.id === storedId) ??
    list.find((p) => p.id === shell.workspace.propertyId) ??
    list[0] ??
    null;
  const activeId = active?.id ?? null;

  const select = useCallback(
    (propertyId: string) => {
      if (selections.get(scopeKey) === propertyId) return;
      selections.set(scopeKey, propertyId);
      hydrated.add(scopeKey);
      notify();
      void writeStored(scopeKey, propertyId);
    },
    [scopeKey],
  );

  // After a switch has committed (child effects run first, so every mounted
  // query observer has moved to the new property's key), drop the queries
  // nothing observes any more: the previous property's data.
  const previousId = useRef(activeId);
  useEffect(() => {
    if (previousId.current === activeId) return;
    const hadPrevious = previousId.current !== null;
    previousId.current = activeId;
    if (!hadPrevious) return;
    queryClient.removeQueries({
      type: "inactive",
      predicate: (query) => {
        const head = query.queryKey[0];
        if (typeof head === "string" && KEEP_ON_SWITCH.has(head)) return false;
        return !isNotificationsKey(query.queryKey);
      },
    });
  }, [activeId, queryClient]);

  const value = useMemo<AdminPropertyState>(
    () => ({ properties: list, active, select }),
    [list, active, select],
  );
  const scope = useMemo<StaffScope>(
    () => ({
      kind: "admin",
      role: "HOSTEL_ADMIN",
      tenantId,
      propertyId: activeId,
      blockId: null,
      permissions: shell.permissions,
    }),
    [tenantId, activeId, shell.permissions],
  );

  if (propertiesQ.isError && !propertiesQ.data) {
    return error(() => void propertiesQ.refetch());
  }
  const isReady = isHydrated && (!tenantId || propertiesQ.isSuccess);
  if (!isReady) return loading;

  return (
    <AdminPropertyContext value={value}>
      <StaffScopeProvider value={scope}>{children}</StaffScopeProvider>
    </AdminPropertyContext>
  );
}
