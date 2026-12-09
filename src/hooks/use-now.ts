import { useEffect, useState } from "react";
import { AppState } from "react-native";

/**
 * Re-renders every `intervalMs` while the app is active (and on returning to
 * it), for clock-driven UI: "overdue", SLA countdowns, rolling over "today".
 */
export function useNow(intervalMs = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = () => setNow(Date.now());
    let timer: ReturnType<typeof setInterval> | null = setInterval(tick, intervalMs);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        tick();
        if (!timer) timer = setInterval(tick, intervalMs);
      } else if (timer) {
        clearInterval(timer);
        timer = null;
      }
    });
    return () => {
      if (timer) clearInterval(timer);
      sub.remove();
    };
  }, [intervalMs]);
  return now;
}
