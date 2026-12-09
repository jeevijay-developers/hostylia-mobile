/**
 * Presents the notification priming sheet (`/push-priming`) at the right
 * moment (policy in priming.ts). Mounted once in the root layout; renders
 * nothing.
 *
 * Shown only when all of these hold, re-checked right before presenting:
 * - signed in, the workspace resolved to a tenant role (not Super Admin,
 *   not access pending), the app lock open and the app in the foreground;
 * - the role shell is the current screen and no sheet is on top of it
 *   (route sheets: Profile & Settings, switch child / property, emergency
 *   contact; in-tree design-system `<Sheet>`s such as Record payment or a
 *   refund decision count as holds), so it never covers sign-in, OTP or
 *   another sheet;
 * - nothing holds it (payment checkout / confirmation, gate pass form,
 *   agreement gate, any open `<Sheet>`);
 * - push can work here (physical device, native build) and B16 is deployed;
 * - the policy allows it for this trigger (after sign-in, or a moment).
 */
import { useRouter, usePathname } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";

import { useAppLock } from "@/features/auth/biometric";
import { shellRouteName } from "@/features/auth/post-login";
import { useWorkspaceState } from "@/features/auth/use-workspace";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { sharedRoutes } from "@/lib/routes";

import { readPushPermission } from "./permission";
import {
  checkPrimingSlot,
  isPrimingHeld,
  notePushPrimingMoment,
  peekPendingPrimingMoment,
  type PrimingTrigger,
  recordPrimingShown,
  takePendingPrimingMoment,
  usePrimingSignals,
} from "./priming";
import { isPushSupported } from "./registration";

/** Last path segments of sheets presented over a shell. */
const SHEET_SEGMENTS: ReadonlySet<string> = new Set([
  "settings",
  "switch-child",
  "switch-property",
  "emergency-contact",
]);
/** Let the first screen settle (data, splash fade) before anything slides up. */
const LAUNCH_DELAY_MS = 1800;
/** After a moment: let the closing sheet / toast finish first. */
const MOMENT_DELAY_MS = 900;

function segments(pathname: string): string[] {
  return pathname.split("/").filter((s) => s.length > 0);
}

export function PushPrimingHost() {
  const router = useRouter();
  const pathname = usePathname();
  const ws = useWorkspaceState();
  const lock = useAppLock();
  const b16 = useBackendCapability("B16");
  const signals = usePrimingSignals();
  const [appState, setAppState] = useState<AppStateStatus>(AppState.currentState);
  const launchOffered = useRef(new Set<string>());
  const busy = useRef(false);

  useEffect(() => {
    const sub = AppState.addEventListener("change", setAppState);
    return () => sub.remove();
  }, []);

  const active = ws.status === "ready" ? ws.active : null;
  const userId = ws.status === "ready" ? ws.userId : null;
  const shell = active && active.tenantId && active.role !== "SUPER_ADMIN" ? shellRouteName(active.role) : null;
  const parts = segments(pathname);
  const onShell =
    shell !== null &&
    parts[0] === shell &&
    !SHEET_SEGMENTS.has(parts[parts.length - 1] ?? "");
  const eligible =
    userId !== null &&
    onShell &&
    lock === "unlocked" &&
    appState === "active" &&
    b16.status === "available" &&
    isPushSupported();

  // A moment belongs to the session it happened in.
  useEffect(() => {
    if (ws.status === "signed_out") takePendingPrimingMoment();
  }, [ws.status]);

  // The latest values for the delayed re-check.
  const live = useRef({ eligible, userId, pathname });
  live.current = { eligible, userId, pathname };

  useEffect(() => {
    if (!eligible || !userId || busy.current || isPrimingHeld()) return;
    const moment = peekPendingPrimingMoment();
    const trigger: PrimingTrigger | null = moment ?? (launchOffered.current.has(userId) ? null : "launch");
    if (!trigger) return;

    const forPath = pathname;
    const timer = setTimeout(
      () => {
        const now = live.current;
        if (!now.eligible || now.userId !== userId || now.pathname !== forPath || isPrimingHeld()) return;
        if (busy.current) return;
        busy.current = true;
        // One offer per launch at most: a moment also uses up the after-sign-in slot.
        launchOffered.current.add(userId);
        if (trigger !== "launch") takePendingPrimingMoment();
        void (async () => {
          try {
            const permission = await readPushPermission();
            const record = await checkPrimingSlot(userId, trigger, permission);
            if (!record) return;
            // Things may have moved while reading SecureStore: nothing was spent,
            // so give the offer back for a later try this launch (QA UX-8).
            const after = live.current;
            if (!after.eligible || after.userId !== userId || after.pathname !== forPath || isPrimingHeld()) {
              if (trigger === "launch") launchOffered.current.delete(userId);
              else if (peekPendingPrimingMoment() === null) notePushPrimingMoment(trigger);
              return;
            }
            router.push({ pathname: sharedRoutes.pushPriming, params: { trigger } });
            await recordPrimingShown(userId, trigger, record);
          } finally {
            busy.current = false;
          }
        })();
      },
      trigger === "launch" ? LAUNCH_DELAY_MS : MOMENT_DELAY_MS,
    );
    return () => clearTimeout(timer);
  }, [eligible, userId, pathname, signals, router]);

  return null;
}
