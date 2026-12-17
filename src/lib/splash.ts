import * as SplashScreen from "expo-splash-screen";
import { useEffect, useSyncExternalStore } from "react";

type StartupGate = "boot" | "launch";

const open = new Set<StartupGate>();
const listeners = new Set<() => void>();
let nativeHidden = false;
let held = false;
let safetyTimer: ReturnType<typeof setTimeout> | undefined;

export function hideNativeSplash(): void {
  if (nativeHidden) return;
  nativeHidden = true;
  clearTimeout(safetyTimer);
  try {
    SplashScreen.hide();
  } catch {
    // The native splash is unavailable on web.
  }
}

/** The branded React view takes over as soon as it is laid out. */
export function holdSplash(): void {
  if (held) return;
  held = true;
  void SplashScreen.preventAutoHideAsync().catch(() => undefined);
  safetyTimer = setTimeout(hideNativeSplash, 6000);
}

export function releaseSplash(gate: StartupGate): void {
  if (open.has(gate)) return;
  open.add(gate);
  if (getStartupReady()) {
    for (const listener of listeners) listener();
  }
}

function getStartupReady(): boolean {
  return open.has("boot") && open.has("launch");
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useStartupReady(): boolean {
  return useSyncExternalStore(subscribe, getStartupReady, getStartupReady);
}

/** Marks the first real screen as ready to reveal. */
export function useReleaseSplash(ready = true): void {
  useEffect(() => {
    if (ready) releaseSplash("launch");
  }, [ready]);
}
