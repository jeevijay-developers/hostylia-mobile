/**
 * App foreground / background lifecycle, shared by the query layer, auth and
 * every Realtime channel hook.
 *
 * React Native has no `visibilitychange`, so without this:
 * - TanStack Query always counts the app as focused, and every
 *   `refetchInterval` poll keeps firing while the app sits in the background
 *   (`refetchIntervalInBackground: false` reads the same focus state);
 * - supabase-js keeps its token-refresh ticker running forever;
 * - channels opened by screen effects stay subscribed until unmount, holding a
 *   socket (and a Realtime connection slot) for a pocketed phone.
 *
 * `installAppLifecycle()` (once, from app/_layout.tsx) wires the first two to
 * AppState immediately, the documented RN pattern. Channels use the grace-
 * delayed `useAppActive()` / `useRealtimeGate()` below instead: a brief switch
 * (permission dialog, camera, share sheet, Face ID, a UPI app) keeps them, a
 * real backgrounding (≥ APP_INACTIVE_GRACE_MS) closes them through each hook's
 * own cleanup, and they are recreated on resume. Never call
 * `supabase.removeAllChannels()` / `supabase.realtime.disconnect()` for this:
 * realtime-js tears the channels down and the hooks would never resubscribe.
 * Once no channel is left, realtime-js drops the idle socket by itself.
 * Push (FCM / APNs) covers alerts while the app is in the background.
 */
import { focusManager } from "@tanstack/react-query";
import { useEffect, useRef, useSyncExternalStore } from "react";
import { AppState, Platform, type AppStateStatus } from "react-native";

import { supabase } from "./supabase";

/** How long the app may be out of the foreground before its channels close. */
export const APP_INACTIVE_GRACE_MS = 30_000;

type Listener = () => void;

const listeners = new Set<Listener>();
/** Launch states other than "background" (null / "unknown" / "inactive") count as active. */
let active = AppState.currentState !== "background";
/** Bumped on every return to the foreground after ≥ the grace period away. */
let resumeCount = 0;
let leftAt: number | null = active ? null : Date.now();
let graceTimer: ReturnType<typeof setTimeout> | null = null;
let installed = false;

function emit(): void {
  for (const listener of listeners) listener();
}

function onAppStateChange(state: AppStateStatus): void {
  if (state === "active") {
    if (graceTimer) {
      clearTimeout(graceTimer);
      graceTimer = null;
    }
    // Measured by the clock as well as the timer: iOS suspends JS shortly
    // after backgrounding, so the grace timer may never have fired.
    const wasAway = leftAt !== null && Date.now() - leftAt >= APP_INACTIVE_GRACE_MS;
    leftAt = null;
    if (!active || wasAway) {
      active = true;
      resumeCount += 1;
      emit();
    }
    return;
  }
  if (state !== "background" && state !== "inactive") return;
  if (leftAt === null) leftAt = Date.now();
  if (!active || graceTimer) return;
  graceTimer = setTimeout(() => {
    graceTimer = null;
    active = false;
    emit();
  }, APP_INACTIVE_GRACE_MS);
}

function subscribe(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const getActive = () => active;
const getResumeCount = () => resumeCount;

/**
 * Installs the app-wide AppState wiring. Call once at module scope of the
 * root layout; later calls are no-ops.
 * - TanStack Query focus follows AppState (polls pause in the background).
 * - Supabase Auth refreshes the session only in the foreground (native only:
 *   on web GoTrue tracks `visibilitychange` itself).
 * - Feeds the grace-delayed store behind `useAppActive()`.
 */
export function installAppLifecycle(): void {
  if (installed) return;
  installed = true;

  if (Platform.OS !== "web") {
    focusManager.setEventListener((handleFocus) => {
      const sub = AppState.addEventListener("change", (state) => handleFocus(state === "active"));
      return () => sub.remove();
    });
  }

  AppState.addEventListener("change", (state) => {
    if (Platform.OS !== "web") {
      if (state === "active") void supabase.auth.startAutoRefresh();
      else void supabase.auth.stopAutoRefresh();
    }
    onAppStateChange(state);
  });

  // Launched straight into the background (e.g. by a notification), or sent
  // there before auth finished loading: do not run the refresh ticker until
  // the user opens the app. Requests still get a fresh token: supabase-js
  // refreshes an expired session before using it. Checked only after GoTrue's
  // initialize(), because its end (`_handleVisibilityChange`) restarts the
  // ticker on native whatever the app state; `initialize()` returns the
  // client's existing init promise. The setTimeout runs after the microtasks
  // that restart sets the ticker in, so the stop is not overtaken.
  if (Platform.OS !== "web") {
    void supabase.auth
      .initialize()
      .catch(() => undefined)
      .then(() => {
        setTimeout(() => {
          if (AppState.currentState === "background") void supabase.auth.stopAutoRefresh();
        }, 0);
      });
  }
}

let channelSeq = 0;

/**
 * A suffix that makes a Realtime topic unique per channel open. A gated hook
 * reopens its channel within one mount (background → resume), and
 * `supabase.removeChannel()` only starts a leave: the old channel stays
 * registered under its topic until the server acks (up to the push timeout
 * on a slow / half-open socket). realtime-js `channel()` hands back that
 * leaving channel for a reused topic, its `.subscribe()` is a no-op, and the
 * hook ends up with no live channel. Call it inside the effect, once per
 * open, and append it to the topic.
 */
export function nextChannelSuffix(): string {
  channelSeq += 1;
  return channelSeq.toString(36);
}

/**
 * Whether the app is in the foreground, for Realtime channels: turns false
 * only after APP_INACTIVE_GRACE_MS in the background, true again on resume.
 */
export function useAppActive(): boolean {
  return useSyncExternalStore(subscribe, getActive, getActive);
}

/**
 * For a Realtime channel hook: returns whether the channel may be open (add
 * it to the effect's early return and deps, so the hook's own cleanup closes
 * the channel in the background and the effect reopens it on resume), and
 * calls `onResume` once per return from a real backgrounding, to refetch what
 * the channel may have missed meanwhile. Not called on first mount.
 */
export function useRealtimeGate(onResume: () => void): boolean {
  const isActive = useAppActive();
  const count = useSyncExternalStore(subscribe, getResumeCount, getResumeCount);
  const onResumeRef = useRef(onResume);
  useEffect(() => {
    onResumeRef.current = onResume;
  });
  const seen = useRef(count);
  useEffect(() => {
    if (count === seen.current) return;
    seen.current = count;
    onResumeRef.current();
  }, [count]);
  return isActive;
}
