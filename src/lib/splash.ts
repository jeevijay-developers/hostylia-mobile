/**
 * Native splash hold (V2-PLAN §3: theme, role and permissions resolve BEHIND
 * the splash, so the first visible frame is already the right scheme and
 * screen; the app is English only, D-EN).
 *
 * Two gates must open before the splash hides:
 * - "boot":   the saved theme is applied (ThemeBootstrap).
 * - "launch": the first real screen is ready: the index gate resolved (or the
 *             biometric lock is up), a role shell resolved, or a route that
 *             needs no workspace (auth, not-found, a shared root screen)
 *             mounted after a deep link.
 *
 * A safety timer hides it regardless, so a slow network or an unforeseen
 * entry route can never leave the user staring at the splash.
 */
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";

type SplashGate = "boot" | "launch";

const SAFETY_TIMEOUT_MS = 6000;

const open = new Set<SplashGate>();
let hidden = false;
let held = false;
let safetyTimer: ReturnType<typeof setTimeout> | null = null;

function hideNow(): void {
  if (hidden) return;
  hidden = true;
  if (safetyTimer) clearTimeout(safetyTimer);
  safetyTimer = null;
  try {
    SplashScreen.hide();
  } catch {
    // Already hidden, or not available (web) — nothing to do.
  }
}

/** Call once at module scope in the root layout, before the first render. */
export function holdSplash(): void {
  if (held) return;
  held = true;
  SplashScreen.setOptions({ fade: true, duration: 250 });
  void SplashScreen.preventAutoHideAsync().catch(() => undefined);
  safetyTimer = setTimeout(hideNow, SAFETY_TIMEOUT_MS);
}

/** Opens one gate; the splash hides when both are open. */
export function releaseSplash(gate: SplashGate): void {
  if (hidden) return;
  open.add(gate);
  if (open.has("boot") && open.has("launch")) hideNow();
}

/** Opens the "launch" gate once `ready` is true (defaults to on mount). */
export function useReleaseSplash(ready = true): void {
  useEffect(() => {
    if (ready) releaseSplash("launch");
  }, [ready]);
}
