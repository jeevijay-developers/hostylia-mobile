/**
 * Root push wiring (V2-PLAN Phase 6, mounted once in app/_layout.tsx inside
 * the QueryClientProvider). Renders nothing.
 *
 * - Android channels at startup (before any token or permission request) and
 *   renamed on a language change.
 * - Token registration (registration.ts): per launch once the workspace
 *   resolves, on a workspace/tenant change, on foreground, on a language
 *   change and when the token rotates.
 * - A push received in the foreground refreshes the in-app bell and the
 *   screens it concerns (same invalidation as the realtime channel).
 * - A tap (warm: response listener; cold start: last response, handled once)
 *   waits for auth + workspace + navigation + the app lock (nothing is
 *   switched, opened or dismissed behind the biometric lock), switches
 *   workspace through the
 *   existing V15 flow when the push belongs to another tenant (or another role
 *   of the same tenant), then routes through the SAME table as the bell
 *   (src/features/notifications/routing.ts) and dismisses the row the same
 *   way. A warden / accountant / student push for another property switches
 *   to that property's workspace; a Hostel Admin's active property is set
 *   from the push first. No screen in this role (or no workspace in that
 *   tenant) → the inbox, which opens the row's detail sheet (`?open=`).
 * - App icon badge = the unread count of the active tenant (server count,
 *   capped like push-dispatch's payload badge); 0 when signed out.
 * - Signed out (launch or foreground): retires a native token whose server
 *   row may still be live (registration.ts `retireSignedOutPushToken`).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { useNavigationContainerRef, usePathname, useRouter, type Href } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Platform } from "react-native";

import { useAppLock } from "@/features/auth/biometric";
import { shellRouteName } from "@/features/auth/post-login";
import { useSwitchWorkspace, useWorkspaceState } from "@/features/auth/use-workspace";
import { getWorkspaceState } from "@/features/auth/workspace-store";
import { notificationTarget } from "@/features/notifications/routing";
import { focusNotificationProperty } from "@/features/notifications/focus-property";
import {
  dismissNotifications,
  fetchNotificationById,
  invalidateForNotificationEvent,
  isNotificationsKey,
  notificationsUnreadCountQuery,
} from "@/lib/notifications";
import { navigateInShell } from "@/lib/shell-navigation";

import { ensureAndroidChannels } from "./channels";
import { chooseWorkspaceForPush, parsePushData, pushDataFromResponse, rowFromPushData, type PushData } from "./data";
import { isPushSupported, retireSignedOutPushToken, syncPushRegistration } from "./registration";

const IS_NATIVE = Platform.OS === "ios" || Platform.OS === "android";

/** First path segments where the app has settled after launch / sign-in. */
const SETTLED_SEGMENTS: ReadonlySet<string> = new Set([
  "student",
  "warden",
  "parent",
  "admin",
  "accountant",
  "notifications",
  "change-password",
  "notification-settings",
  "push-priming",
  "access-pending",
  "web-handoff",
]);
/** Root-Stack screens above the role shell (left before routing into it). */
const ROOT_OVERLAYS: ReadonlySet<string> = new Set([
  "notifications",
  "change-password",
  "notification-settings",
  "push-priming",
]);
/** A tap older than this (e.g. waiting behind a failed sign-in) is dropped. */
const PENDING_TTL_MS = 5 * 60 * 1000;

function firstSegment(pathname: string): string {
  return pathname.split("/").find((s) => s.length > 0) ?? "";
}

interface PendingTap {
  data: PushData;
  at: number;
  /** Set after a workspace switch: route once this workspace's shell is up. */
  awaitKey: string | null;
}

export function PushBindings() {
  const qc = useQueryClient();
  const router = useRouter();
  const pathname = usePathname();
  const navigationRef = useNavigationContainerRef();
  const ws = useWorkspaceState();
  const lock = useAppLock();
  const switchWorkspace = useSwitchWorkspace();
  const [pending, setPending] = useState<PendingTap | null>(null);
  const handledIds = useRef(new Set<string>());
  const isRouting = useRef(false);

  const ready = ws.status === "ready" ? ws : null;
  const userId = ready?.userId ?? null;
  const activeTenant = ready?.active && ready.active.role !== "SUPER_ADMIN" ? ready.active.tenantId : null;

  // ── Channels + foreground handler side effects ──────────────────────────
  useEffect(() => {
    if (!IS_NATIVE) return;
    void ensureAndroidChannels();
  }, []);

  // ── Registration: per launch, then on workspace / tenant change ─────────
  const launchedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!IS_NATIVE || !userId) {
      if (ws.status === "signed_out") {
        launchedFor.current = null;
        // A previous session's server row may still be live: stop its alerts.
        void retireSignedOutPushToken();
      }
      return;
    }
    const first = launchedFor.current !== userId;
    launchedFor.current = userId;
    void syncPushRegistration(first ? "launch" : "workspace");
  }, [userId, activeTenant, ws.status]);

  // ── Token rotation ───────────────────────────────────────────────────────
  useEffect(() => {
    // Remote-push APIs throw on Android in Expo Go (warnOfExpoGoPushUsage), and
    // there is no token to follow on a simulator.
    if (!IS_NATIVE || !isPushSupported()) return;
    let sub: Notifications.EventSubscription | null = null;
    try {
      sub = Notifications.addPushTokenListener((devicePushToken) => {
        void syncPushRegistration("token", { devicePushToken });
      });
    } catch {
      return;
    }
    return () => sub?.remove();
  }, []);

  // ── Foreground: refresh stale registration, bell and badge ───────────────
  useEffect(() => {
    if (!IS_NATIVE) return;
    const sub = AppState.addEventListener("change", (next) => {
      if (next !== "active") return;
      const status = getWorkspaceState().status;
      if (status === "signed_out") {
        void retireSignedOutPushToken();
        return;
      }
      if (status !== "ready") return;
      // Permission may have changed in Settings; pushes may have arrived meanwhile.
      void syncPushRegistration("foreground");
      void qc.invalidateQueries({ predicate: (q) => isNotificationsKey(q.queryKey) });
    });
    return () => sub.remove();
  }, [qc]);

  // ── Received while open: same refresh as a realtime insert ───────────────
  useEffect(() => {
    if (!IS_NATIVE) return;
    const sub = Notifications.addNotificationReceivedListener((notification) => {
      if (getWorkspaceState().status !== "ready") return;
      const data = parsePushData(notification.request.content.data);
      invalidateForNotificationEvent(qc, data?.eventType ?? null);
    });
    return () => sub.remove();
  }, [qc]);

  // ── Taps: warm (listener) and cold start (last response), each once ─────
  const acceptResponse = useCallback((response: Notifications.NotificationResponse | null) => {
    if (!response) return;
    if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) return;
    const requestId = response.notification.request.identifier;
    if (handledIds.current.has(requestId)) return;
    handledIds.current.add(requestId);
    // So a later remount (or the next launch's "last response") never replays it.
    try {
      Notifications.clearLastNotificationResponse();
    } catch {
      // not available on this platform
    }
    const data = pushDataFromResponse(response);
    if (data) setPending({ data, at: Date.now(), awaitKey: null });
  }, []);

  useEffect(() => {
    if (!IS_NATIVE) return;
    acceptResponse(Notifications.getLastNotificationResponse());
    const sub = Notifications.addNotificationResponseReceivedListener(acceptResponse);
    return () => sub.remove();
  }, [acceptResponse]);

  // ── Routing a pending tap once everything is ready ───────────────────────
  const navigateTo = useCallback(
    (href: Href) => {
      // Into the role shell: pops a root overlay, the role's outer-Stack
      // screens / sheets and a stale tab root, never stacking a second tab
      // shell or index (shell-navigation.ts, QA NAV-1 / NAV-2).
      if (navigateInShell(navigationRef, href)) return;
      const top = firstSegment(pathname);
      if (ROOT_OVERLAYS.has(top) && router.canGoBack()) {
        // Same as the inbox: pop the overlay, then resolve against the shell.
        router.back();
        router.navigate(href);
      } else {
        router.navigate(href);
      }
    },
    [navigationRef, pathname, router],
  );

  const openInbox = useCallback(
    (notificationId: string | null) => {
      const params = notificationId ? { open: notificationId } : undefined;
      if (firstSegment(pathname) === "notifications") {
        if (params) router.setParams(params);
        return;
      }
      router.navigate({ pathname: "/notifications", params });
    },
    [pathname, router],
  );

  const routeInActiveWorkspace = useCallback(
    async (data: PushData) => {
      const row = (await fetchNotificationById(data.notificationId)) ?? rowFromPushData(data);
      const state = getWorkspaceState();
      if (state.status !== "ready" || !state.active) {
        openInbox(null);
        return;
      }
      const target = notificationTarget(row, { role: state.active.role, can: state.permissions.can });
      if (!target) {
        // No screen for it here: the inbox shows (and dismisses) the row's detail.
        openInbox(data.notificationId);
        return;
      }
      // Hostel Admin: open the push's property first (shared with the inbox,
      // focus-property.ts) so a KYC review / gate pass / complaint list is
      // that property's; routes on the next tick.
      await focusNotificationProperty(qc, data.propertyId ?? row.property_id);
      // Opening what a notification points to counts as reading it (bell parity).
      void dismissNotifications([data.notificationId])
        .catch(() => undefined)
        .finally(() => {
          void qc.invalidateQueries({ predicate: (q) => isNotificationsKey(q.queryKey) });
        });
      navigateTo(target);
    },
    [navigateTo, openInbox, qc],
  );

  useEffect(() => {
    if (!pending || isRouting.current) return;
    if (Date.now() - pending.at > PENDING_TTL_MS || ws.status === "signed_out") {
      setPending(null);
      return;
    }
    if (ws.status !== "ready") return; // idle / resolving: wait
    // Behind the biometric lock: nothing is switched, opened or dismissed until it is unlocked.
    if (lock !== "unlocked") return;
    if (!navigationRef.isReady() || !SETTLED_SEGMENTS.has(firstSegment(pathname))) return;
    if (ws.workspaces.length === 0) {
      // Access pending: nothing to open.
      setPending(null);
      return;
    }

    if (pending.awaitKey) {
      // After the switch: wait for the new shell to be the current screen.
      const active = ws.active;
      if (!active || active.key !== pending.awaitKey) return;
      if (firstSegment(pathname) !== shellRouteName(active.role)) return;
    }

    isRouting.current = true;
    const tap = pending;
    void (async () => {
      try {
        if (!tap.awaitKey) {
          const choice = chooseWorkspaceForPush(tap.data, ws.active, ws.workspaces);
          if (choice.kind === "inbox") {
            setPending(null);
            openInbox(null);
            return;
          }
          if (choice.kind === "switch") {
            const switched = await switchWorkspace(choice.workspace.key);
            if (switched) {
              setPending({ ...tap, awaitKey: choice.workspace.key });
            } else {
              setPending(null);
              openInbox(null);
            }
            return;
          }
        }
        setPending(null);
        await routeInActiveWorkspace(tap.data);
      } catch {
        setPending(null);
      } finally {
        isRouting.current = false;
      }
    })();
  }, [lock, navigationRef, openInbox, pathname, pending, routeInActiveWorkspace, switchWorkspace, ws]);

  // ── App icon badge = the active tenant's unread count ────────────────────
  const badgeQuery = useQuery({
    ...notificationsUnreadCountQuery(activeTenant, userId),
    enabled: IS_NATIVE && !!userId && !!activeTenant,
  });
  const badge = userId && activeTenant ? (badgeQuery.data ?? null) : 0;
  useEffect(() => {
    if (!IS_NATIVE || badge === null) return;
    void Notifications.setBadgeCountAsync(badge).catch(() => false);
  }, [badge]);

  return null;
}
