import { router, useNavigationContainerRef, type Href } from "expo-router";
import { useCallback } from "react";

import { accountantTab, adminTab, parentTab, studentTab, wardenTab } from "@/lib/routes";

/**
 * Navigation INTO a role shell (`/<role>/<tab>[/<screen>]` or
 * `/<role>/<outer-screen>`) that never stacks a second copy of a navigator or
 * of a tab's root screen (Phase 7 QA NAV-1 / NAV-2).
 *
 * Why not `router.navigate` / `router.push`: with expo-router 57 (React
 * Navigation 7) a NAVIGATE reuses an existing route only when it is the
 * CURRENT route of the target Stack. So
 * - from `/student/kyc` (role outer Stack) a navigate to a tab pushes a brand
 *   new `(tabs)` route: a second NativeTabs shell (duplicate realtime channels),
 *   its target tab built without an index anchor, Back returning to KYC;
 * - from a tab whose Stack is `[index, detail]`, a navigate to that tab's root
 *   pushes a second `index` above the stale detail.
 *
 * Instead this dispatches the same nested NAVIGATE React Navigation's own
 * deep linking builds (`getActionFromState` sets `pop: true` on every level
 * that holds a navigator), targeted at the app's root Stack:
 * - root Stack → the role route, `pop: true` (pops a root overlay such as
 *   `/notifications` or `/push-priming` above the shell);
 * - role Stack → `(tabs)`, `pop: true` (pops KYC, profile, the settings /
 *   switch-* / emergency sheets back to the ONE existing tab shell);
 * - tabs → the tab (a tab jump, nothing to pop);
 * - tab Stack → the screen, `pop: true` for the tab root (`index`) and for a
 *   list screen (no `id` param): the existing one is reused with the new
 *   params and anything above it is popped. A detail (`?id=`) is pushed.
 *
 * Returns false (caller falls back to expo-router) when the href is not a
 * known role-shell path or the role's route is not mounted in the root Stack
 * (e.g. a cold-start inbox with nothing underneath).
 */

type ShellParams = Record<string, string | string[]>;

interface NavRouteLike {
  readonly name: string;
  readonly state?: NavStateLike;
}

interface NavStateLike {
  readonly key?: string;
  readonly index?: number;
  readonly routeNames?: readonly string[];
  readonly routes: readonly NavRouteLike[];
}

interface ShellNavigationContainer {
  isReady(): boolean;
  getRootState(): NavStateLike | undefined;
  dispatch(action: { type: string; target?: string; payload?: object }): void;
}

function tabNames(tabs: Readonly<Record<string, string>>): ReadonlySet<string> {
  return new Set(Object.values(tabs).map((path) => path.split("/").filter(Boolean)[1] ?? ""));
}

/** Tab folder names per role segment, from the route table (routes.ts). */
const ROLE_TABS: Readonly<Record<string, ReadonlySet<string>>> = {
  student: tabNames(studentTab),
  warden: tabNames(wardenTab),
  parent: tabNames(parentTab),
  admin: tabNames(adminTab),
  accountant: tabNames(accountantTab),
};

function decode(value: string): string {
  try {
    return decodeURIComponent(value.replace(/\+/g, " "));
  } catch {
    return value;
  }
}

function addParam(params: ShellParams, key: string, value: string) {
  const prev = params[key];
  if (prev === undefined) params[key] = value;
  else params[key] = Array.isArray(prev) ? [...prev, value] : [prev, value];
}

function parseHref(href: Href): { segments: string[]; params: ShellParams } | null {
  const params: ShellParams = {};
  let pathname: string;
  if (typeof href === "string") {
    const [beforeHash = ""] = href.split("#");
    const queryAt = beforeHash.indexOf("?");
    pathname = queryAt === -1 ? beforeHash : beforeHash.slice(0, queryAt);
    const query = queryAt === -1 ? "" : beforeHash.slice(queryAt + 1);
    for (const pair of query.split("&")) {
      if (!pair) continue;
      const eq = pair.indexOf("=");
      addParam(params, decode(eq === -1 ? pair : pair.slice(0, eq)), decode(eq === -1 ? "" : pair.slice(eq + 1)));
    }
  } else {
    pathname = href.pathname;
    const raw: Readonly<Record<string, unknown>> = href.params ?? {};
    for (const [key, value] of Object.entries(raw)) {
      if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
        params[key] = String(value);
      } else if (Array.isArray(value)) {
        params[key] = value.map((v: unknown) => String(v));
      }
    }
  }
  // Relative hrefs ("./x", "../x") resolve against the current route: not ours.
  if (!pathname.startsWith("/")) return null;
  return { segments: pathname.split("/").filter(Boolean), params };
}

/** The navigator whose screens include the role segments (the app/_layout.tsx root Stack). */
function findAppRootStack(state: NavStateLike | undefined, role: string): NavStateLike | null {
  let current = state;
  while (current) {
    if (current.routeNames?.includes(role)) return current;
    const focused = current.routes[current.index ?? 0];
    current = focused?.state;
  }
  return null;
}

/** A screen without an entity `id` is a list / root: reuse the existing one. */
function reusesExisting(screen: string, params: ShellParams): boolean {
  return screen === "index" || params.id === undefined;
}

export function navigateInShell(container: ShellNavigationContainer, href: Href): boolean {
  if (!container.isReady()) return false;
  const parsed = parseHref(href);
  if (!parsed) return false;
  const [role, second, third, ...rest] = parsed.segments;
  if (!role || !second || rest.length > 0) return false;
  const tabs = ROLE_TABS[role];
  if (!tabs) return false;

  const rootStack = findAppRootStack(container.getRootState(), role);
  if (!rootStack?.key || !rootStack.routes.some((r) => r.name === role)) return false;

  const { params } = parsed;
  let roleParams: object;
  if (tabs.has(second)) {
    const screen = third ?? "index";
    roleParams = {
      screen: "(tabs)",
      pop: true,
      params: {
        screen: second,
        params: { screen, params, ...(reusesExisting(screen, params) ? { pop: true } : {}) },
      },
    };
  } else {
    // Outer-Stack screen above the tabs (kyc, leave, profile, the sheets).
    if (third) return false;
    roleParams = { screen: second, params, ...(reusesExisting(second, params) ? { pop: true } : {}) };
  }

  container.dispatch({
    type: "NAVIGATE",
    target: rootStack.key,
    payload: { name: role, params: roleParams, pop: true },
  });
  return true;
}

/**
 * `navigate(href)` for links into the role shell (tab roots, tab details,
 * outer-Stack screens): see `navigateInShell`. Anything else goes through
 * `router.navigate` unchanged.
 */
export function useShellNavigate(): (href: Href) => void {
  const container = useNavigationContainerRef();
  return useCallback(
    (href: Href) => {
      if (!navigateInShell(container, href)) router.navigate(href);
    },
    [container],
  );
}
