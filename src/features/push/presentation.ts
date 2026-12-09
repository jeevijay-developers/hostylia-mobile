/**
 * How a push that arrives while the app is OPEN is shown
 * (`setNotificationHandler`, which must answer within 3 s).
 *
 * - The local test from Notifications settings: banner + sound.
 * - Banner + Notification Centre entry for every Hostylia push; sound per
 *   channel: gate, chat, fees and complaints sound, notices and general
 *   arrive quietly (on Android a silent foreground push goes to the shade
 *   without a heads-up, which is the intent for those).
 * - Suppressed entirely when the user is already looking at what it is about
 *   (e.g. the same chat thread): screens declare that with
 *   `useSuppressPushWhileViewing`.
 * - Hidden while signed out: a push still in flight for a user who just
 *   signed out must not show on this phone (registration.ts retires the
 *   token; this covers the gap until it is gone).
 * - The app icon badge: in the foreground PushBindings sets it to the active
 *   tenant's unread count; in the background iOS applies the payload `badge`,
 *   which push-dispatch computes the same way (unread IN_APP rows of the
 *   push's tenant, capped at 100). The foreground handler never applies it.
 *
 * Queries are refreshed by the received listener in PushBindings, not here.
 */
import * as Notifications from "expo-notifications";
import { useEffect } from "react";
import { Platform } from "react-native";

import { getWorkspaceState } from "@/features/auth/workspace-store";

import { channelForEvent, type PushChannelId } from "./channels";
import { parsePushData, type PushData } from "./data";

const SOUNDING: ReadonlySet<PushChannelId> = new Set(["gate", "chat", "fees", "complaints"]);

/**
 * `data` flag of the LOCAL test notification (Notifications settings, "Send
 * a test"): shown with sound so the user can check banners and sounds. It
 * has no notification id, so a tap on it routes nowhere (data.ts).
 */
export const LOCAL_TEST_FLAG = "hostylia_local_test";

function isLocalTest(raw: unknown): boolean {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return false;
  const record: Record<string, unknown> = { ...raw };
  return record[LOCAL_TEST_FLAG] === true;
}

// ─── "Already on screen" registry ───────────────────────────────────────────

/** `entityKey:id` of what visible screens show (e.g. `conversation_id:<uuid>`). */
const onScreen = new Map<string, number>();

function pushTouchesScreen(data: PushData): boolean {
  for (const [key, id] of Object.entries(data.entities)) {
    if (onScreen.has(`${key}:${id}`)) return true;
  }
  return false;
}

/**
 * While `isActive`, a foreground push about `entityKey = id` is not shown
 * (the screen already shows it live). Use for screens that render the entity
 * in real time, e.g. a chat thread with `("conversation_id", threadId)`.
 */
export function useSuppressPushWhileViewing(
  entityKey: "conversation_id",
  id: string | null,
  isActive: boolean,
): void {
  useEffect(() => {
    if (!id || !isActive) return;
    const key = `${entityKey}:${id}`;
    onScreen.set(key, (onScreen.get(key) ?? 0) + 1);
    return () => {
      const n = (onScreen.get(key) ?? 1) - 1;
      if (n <= 0) onScreen.delete(key);
      else onScreen.set(key, n);
    };
  }, [entityKey, id, isActive]);
}

// ─── Handler ────────────────────────────────────────────────────────────────

const HIDDEN: Notifications.NotificationBehavior = {
  shouldShowBanner: false,
  shouldShowList: false,
  shouldPlaySound: false,
  shouldSetBadge: false,
};

let configured = false;

/** Installs the foreground handler once (root layout, at module load). */
export function configurePushPresentation(): void {
  if (configured || (Platform.OS !== "ios" && Platform.OS !== "android")) return;
  configured = true;
  Notifications.setNotificationHandler({
    handleNotification: async (notification) => {
      const raw: unknown = notification.request.content.data;
      if (isLocalTest(raw)) {
        return { shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false };
      }
      if (getWorkspaceState().status === "signed_out") return HIDDEN;
      const data = parsePushData(raw);
      if (data && pushTouchesScreen(data)) return HIDDEN;
      const channel = data ? channelForEvent(data.eventType) : "general";
      return {
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: SOUNDING.has(channel),
        shouldSetBadge: false,
      };
    },
  });
}
