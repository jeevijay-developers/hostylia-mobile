import { useEffect, useState } from "react";
import { AppState, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { supabaseUrl, supabasePublishableKey } from "@/lib/supabase";

/** While online and in the foreground: re-probe about every 2 min (± jitter). */
const ONLINE_PROBE_MS = 120_000;
/** While offline: retry quickly, backing off to ONLINE_PROBE_MS. */
const OFFLINE_RETRY_MS = [5_000, 10_000, 20_000, 40_000, 60_000] as const;
const PROBE_TIMEOUT_MS = 5_000;

/** ±20 % so devices that resumed together do not probe in lockstep. */
function withJitter(ms: number): number {
  return Math.round(ms * (0.8 + Math.random() * 0.4));
}

/**
 * Whether the backend answers at all. ANY HTTP response (even a 4xx / 5xx)
 * means the device is online: only a network error or the timeout counts as
 * offline. The publishable key is sent so the health check answers 200 (it is
 * public; without it the gateway answers 401).
 */
async function probeOnline(): Promise<boolean> {
  if (!supabaseUrl) return false;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);
  try {
    await fetch(`${supabaseUrl}/auth/v1/health`, {
      method: "GET",
      headers: { apikey: supabasePublishableKey },
      signal: controller.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * "You're offline" banner. Probes only while the app is in the foreground:
 * at once on mount and on every return to the foreground, then every ~2 min
 * while online, or with backoff (5 s → 60 s) while offline. Nothing runs in
 * the background.
 */
export function OfflineBanner() {
  const { t } = useTranslation();
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let mounted = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let failures = 0;
    /** Bumped on every (re)start and stop, so a probe in flight never schedules a stale timer. */
    let generation = 0;
    let isRunning = false;

    const stop = () => {
      isRunning = false;
      generation += 1;
      if (timer) clearTimeout(timer);
      timer = null;
    };

    const run = async (gen: number) => {
      timer = null;
      const online = await probeOnline();
      if (!mounted || gen !== generation) return;
      setOffline(!online);
      failures = online ? 0 : failures + 1;
      const delay = online
        ? ONLINE_PROBE_MS
        : OFFLINE_RETRY_MS[Math.min(failures - 1, OFFLINE_RETRY_MS.length - 1)] ?? ONLINE_PROBE_MS;
      timer = setTimeout(() => void run(gen), withJitter(delay));
    };

    const start = () => {
      stop();
      isRunning = true;
      failures = 0;
      void run(generation);
    };

    if (AppState.currentState !== "background") start();
    const sub = AppState.addEventListener("change", (state) => {
      // Back from the background: probe at once. (iOS "inactive" blips, e.g.
      // Control Center or Face ID, neither stop nor restart the schedule.)
      if (state === "active" && !isRunning) start();
      else if (state === "background") stop();
    });

    return () => {
      mounted = false;
      stop();
      sub.remove();
    };
  }, []);

  if (!offline) return null;

  return (
    <View
      accessibilityRole="alert"
      className="bg-warning px-3 py-2"
      style={{ zIndex: 50 }}
    >
      <Text className="text-center text-xs font-semibold text-foreground">
        {t("common.offline")}
      </Text>
    </View>
  );
}
