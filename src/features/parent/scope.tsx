/**
 * Parent scope (V2-PLAN Phase 5 step 1): which linked child every parent
 * screen shows. Port of web `ParentPageFrame` + `parent-child-store`, with
 * the mobile workspace rules.
 *
 * SECURITY (relationship-gated, CLAUDE.md "Parent access"):
 * - The ONLY source of children is `fn_parent_linked_children()` (guardian
 *   link + `portal_access_enabled` on link and guardian + `unlinked_at is
 *   null`), via `useLinkedChildren`. Nothing is inferred from phone, surname
 *   or property.
 * - Children are limited to the active workspace's TENANT (a child at
 *   another hostel is reached through the workspace switch, which clears the
 *   whole cache). Every child-scoped query keys by `[tenantId, studentId, …]`.
 * - A stored or deep-linked child id is used only if it is in that list; a
 *   child that was unlinked drops out on the next resolve (the list refetches
 *   when the app returns to the foreground and on pull-to-refresh) and its
 *   stored pick is cleared.
 * - Switching child removes every cached query keyed by the previous
 *   child's id, once the screens have moved to the new child's keys.
 *
 * States: `loading` (list or stored pick not known yet), `error` (first
 * load failed; cached data survives a failed refetch), `empty` (no linked
 * child in this hostel: "access pending"), `ready`.
 *
 * Deep links: any parent route opened with `?child=<studentId>&n=<token>`
 * (notification targets, routing.ts) selects that child once per token, if
 * it is linked.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useGlobalSearchParams } from "expo-router";
import {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { AppState } from "react-native";

import { useWorkspace } from "@/features/auth/use-workspace";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { useLinkedChildren, type ParentChild } from "@/lib/parent";

import { isChildScopedKey } from "./keys";
import {
  hydrateChildSelection,
  isChildSelectionHydrated,
  setChildSelection,
  storedChildSelection,
  subscribeChildSelection,
} from "./selection";

export type ParentScopeStatus = "loading" | "error" | "empty" | "ready";

/** A linked child at ANOTHER hostel (tenant): opening it switches workspace. */
export interface OtherHostelChild {
  child: ParentChild;
  /** The workspace to switch to, or null when none resolved for it yet. */
  workspaceKey: string | null;
}

export interface ParentScope {
  status: ParentScopeStatus;
  /** The selected child (null unless `ready`). */
  child: ParentChild | null;
  /** Linked children in the active workspace's hostel (tenant). */
  children: ParentChild[];
  /** Linked children in other hostels (switching to one changes workspace). */
  otherHostels: OtherHostelChild[];
  /** The workspace tenant (= every listed child's tenant). */
  tenantId: string | null;
  userId: string | null;
  /** Selects (and persists for this workspace) a linked child by students.id. */
  selectChild: (studentId: string) => void;
  /** Re-resolves the linked children (link changes, unlink). */
  refetch: () => void;
  isRefetching: boolean;
  /**
   * A notification link names another LINKED child and the switch has not
   * committed yet: screens show the loading frame instead of flashing the
   * previous child's data (ParentScopeGate does this for every screen).
   */
  isApplyingLink: boolean;
}

const ParentScopeContext = createContext<ParentScope | null>(null);

/** The parent scope. Only inside the parent shell. */
export function useParentScope(): ParentScope {
  const value = use(ParentScopeContext);
  if (!value) throw new Error("useParentScope must be used inside the parent shell.");
  return value;
}

/** Refetch the linked list on foreground when it is older than this. */
const FOREGROUND_REFRESH_MS = 30_000;

export function ParentScopeProvider({ children }: { children: ReactNode }) {
  const shell = useShellWorkspace();
  const { userId, workspaces } = useWorkspace();
  const queryClient = useQueryClient();
  const tenantId = shell.workspace.tenantId;
  const workspaceChildId = shell.workspace.studentId;
  const scopeKey = `${userId ?? "-"}.${shell.key}`;

  const childrenQ = useLinkedChildren(userId);
  const { refetch: refetchChildren, dataUpdatedAt, isFetching } = childrenQ;

  // Unlinks and new links show up when the parent comes back to the app.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active" || isFetching) return;
      if (Date.now() - dataUpdatedAt > FOREGROUND_REFRESH_MS) void refetchChildren();
    });
    return () => sub.remove();
  }, [dataUpdatedAt, isFetching, refetchChildren]);

  useEffect(() => {
    void hydrateChildSelection(scopeKey);
  }, [scopeKey]);
  const isHydrated = useSyncExternalStore(
    subscribeChildSelection,
    () => isChildSelectionHydrated(scopeKey),
    () => isChildSelectionHydrated(scopeKey),
  );
  const storedId = useSyncExternalStore(
    subscribeChildSelection,
    () => storedChildSelection(scopeKey),
    () => storedChildSelection(scopeKey),
  );

  const all = useMemo(() => childrenQ.data ?? [], [childrenQ.data]);
  const list = useMemo(() => all.filter((c) => c.tenant_id === tenantId), [all, tenantId]);
  const otherHostels = useMemo<OtherHostelChild[]>(
    () =>
      all
        .filter((c) => c.tenant_id !== tenantId)
        .map((c) => ({
          child: c,
          workspaceKey:
            workspaces.find((w) => w.role === "PARENT" && w.studentId === c.student_id && w.tenantId === c.tenant_id)
              ?.key ?? null,
        })),
    [all, tenantId, workspaces],
  );

  const stored = storedId ? list.find((c) => c.student_id === storedId) : undefined;
  const current =
    stored ??
    list.find((c) => c.student_id === workspaceChildId) ??
    list.find((c) => c.is_primary) ??
    list[0] ??
    null;
  const currentId = current?.student_id ?? null;

  // A stored pick that is no longer linked is cleared (never re-selected).
  useEffect(() => {
    if (childrenQ.isSuccess && isHydrated && storedId && !stored) setChildSelection(scopeKey, null);
  }, [childrenQ.isSuccess, isHydrated, scopeKey, stored, storedId]);

  const selectChild = useCallback(
    (studentId: string) => {
      // Only ever select an id from the linked list.
      if (list.some((c) => c.student_id === studentId)) setChildSelection(scopeKey, studentId);
    },
    [list, scopeKey],
  );

  // After a switch has committed (child effects run first, so the mounted
  // screens already observe the new child's keys), drop every cached query
  // keyed by the previous child: switching never leaves its data in memory.
  const previousId = useRef(currentId);
  useEffect(() => {
    const previous = previousId.current;
    previousId.current = currentId;
    if (!previous || previous === currentId) return;
    queryClient.removeQueries({ predicate: (query) => isChildScopedKey(query.queryKey, previous) });
  }, [currentId, queryClient]);

  // Notification deep links: `?child=<id>&n=<token>` selects that child once per token.
  const params = useGlobalSearchParams<{ child?: string; n?: string }>();
  const linkChild = typeof params.child === "string" ? params.child : null;
  const linkToken = typeof params.n === "string" ? params.n : linkChild;
  const [appliedToken, setAppliedToken] = useState<string | null>(null);
  useEffect(() => {
    if (!linkChild || !linkToken || appliedToken === linkToken) return;
    // Data, not isSuccess: a failed background refetch keeps the list (and must not hold the link).
    if (childrenQ.data === undefined || !isHydrated) return;
    setAppliedToken(linkToken);
    if (linkChild !== currentId) selectChild(linkChild);
  }, [appliedToken, childrenQ.data, currentId, isHydrated, linkChild, linkToken, selectChild]);
  const isApplyingLink =
    !!linkChild &&
    !!linkToken &&
    appliedToken !== linkToken &&
    linkChild !== currentId &&
    list.some((c) => c.student_id === linkChild);

  const status: ParentScopeStatus =
    childrenQ.isError && childrenQ.data === undefined
      ? "error"
      : !userId || childrenQ.isLoading || !isHydrated
        ? "loading"
        : current
          ? "ready"
          : "empty";

  const refetch = useCallback(() => void refetchChildren(), [refetchChildren]);

  const scope = useMemo<ParentScope>(
    () => ({
      status,
      child: status === "ready" ? current : null,
      children: list,
      otherHostels,
      tenantId,
      userId,
      selectChild,
      refetch,
      isRefetching: childrenQ.isRefetching,
      isApplyingLink,
    }),
    [childrenQ.isRefetching, current, isApplyingLink, list, otherHostels, refetch, selectChild, status, tenantId, userId],
  );

  return <ParentScopeContext value={scope}>{children}</ParentScopeContext>;
}
