/**
 * How a notification permission state looks (colour + icon + words), shared
 * by the Profile & Settings row and the Notifications settings screen.
 */
import { BellMinus, BellOff, BellRing, Smartphone, type LucideIcon } from "lucide-react-native";
import { useSyncExternalStore } from "react";

import { useBackendCapability } from "@/lib/backend-capabilities";
import type { StatusTone } from "@/theme/status";

import type { PushPermission } from "./permission";
import { pushBackendState, subscribePushRegistration } from "./registration";

export interface PushStatusVisual {
  tone: StatusTone;
  icon: LucideIcon;
  /** Short pill label (`push.status.*`). */
  labelKey: string;
  /** One line of explanation (`push.status.*`). */
  detailKey: string;
}

export function pushStatusVisual(permission: PushPermission): PushStatusVisual {
  switch (permission.kind) {
    case "unsupported":
      return {
        tone: "neutral",
        icon: Smartphone,
        labelKey: "push.status.unsupported",
        detailKey:
          permission.reason === "simulator"
            ? "push.status.unsupportedSimulator"
            : permission.reason === "expoGo"
              ? "push.status.unsupportedExpoGo"
              : "push.status.unsupportedPlatform",
      };
    case "granted":
      return { tone: "success", icon: BellRing, labelKey: "push.status.on", detailKey: "push.status.onDetail" };
    case "provisional":
      return { tone: "warning", icon: BellMinus, labelKey: "push.status.quiet", detailKey: "push.status.quietDetail" };
    case "undetermined":
      return { tone: "neutral", icon: BellOff, labelKey: "push.status.off", detailKey: "push.status.offDetail" };
    case "denied":
      return permission.canAskAgain
        ? { tone: "neutral", icon: BellOff, labelKey: "push.status.off", detailKey: "push.status.offDetail" }
        : { tone: "danger", icon: BellOff, labelKey: "push.status.blocked", detailKey: "push.status.blockedDetail" };
  }
}

/**
 * Whether the hostel side of phone alerts (B16) is live: `live` once a
 * registration succeeded or B0 lists B16; `notLive` when B0 lacks it or a
 * call hit "not deployed"; `unknown` while the capability read is loading.
 */
export function usePushBackendLive(): "live" | "notLive" | "unknown" {
  const b16 = useBackendCapability("B16");
  const backend = useSyncExternalStore(subscribePushRegistration, pushBackendState, pushBackendState);
  if (backend === "available") return "live";
  if (backend === "not_deployed" || b16.status === "unavailable") return "notLive";
  return b16.status === "available" ? "live" : "unknown";
}

/**
 * The one-line status under the permission pill. With alerts allowed on the
 * phone but B16 not live, it says so instead of "Alerts on this phone" (the
 * pill keeps showing the OS state).
 */
export function pushStatusDetailKey(
  permission: PushPermission,
  live: "live" | "notLive" | "unknown",
): string {
  if (live === "notLive" && (permission.kind === "granted" || permission.kind === "provisional")) {
    return "push.status.notLiveDetail";
  }
  return pushStatusVisual(permission).detailKey;
}
