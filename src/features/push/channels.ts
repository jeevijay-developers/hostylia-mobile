/**
 * Android notification channels (V2-BACKEND-CONTRACT §1.4). `push-dispatch`
 * sets `channelId` from the event type with exactly this mapping, so the ids
 * here must never change (Android keeps a channel's importance forever once
 * created; only its name and description can be updated).
 *
 * Android 13+ shows the notification-permission prompt only once the app has
 * at least one channel, so the channels are created at startup, before any
 * permission or token request (`ensureAndroidChannels`).
 */
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import i18n from "@/i18n";

export type PushChannelId = "gate" | "fees" | "complaints" | "notices" | "chat" | "general";

export const PUSH_CHANNEL_IDS: readonly PushChannelId[] = [
  "gate",
  "fees",
  "complaints",
  "notices",
  "chat",
  "general",
];

/** §1.4: the channel a notification of `eventType` is posted to (same rule as push-dispatch). */
export function channelForEvent(eventType: string): PushChannelId {
  if (eventType.startsWith("GATE_") || eventType === "LATE_ENTRY" || eventType === "VISITOR_GATE") {
    return "gate";
  }
  if (eventType.startsWith("FEE_") || eventType.startsWith("PAYMENT_") || eventType.startsWith("REFUND_")) {
    return "fees";
  }
  if (eventType.startsWith("COMPLAINT_")) return "complaints";
  if (eventType.startsWith("NOTICE_")) return "notices";
  if (eventType.startsWith("CHAT_")) return "chat";
  return "general";
}

/**
 * Time-sensitive channels interrupt (heads-up + sound): a child leaving or
 * returning late, a pass decision at the gate, a chat reply. Everything else
 * is a normal notification that still sounds in the shade.
 */
const IMPORTANCE: Record<PushChannelId, Notifications.AndroidImportance> = {
  gate: Notifications.AndroidImportance.HIGH,
  chat: Notifications.AndroidImportance.HIGH,
  fees: Notifications.AndroidImportance.DEFAULT,
  complaints: Notifications.AndroidImportance.DEFAULT,
  notices: Notifications.AndroidImportance.DEFAULT,
  general: Notifications.AndroidImportance.DEFAULT,
};

/**
 * Personal content stays hidden on a secure lock screen ("contents hidden"):
 * a child's name and when they left or returned (gate), visitors, amounts
 * (fees), complaint text, chat, KYC decisions (general). PUBLIC is never used:
 * it would override the user's own "hide sensitive content" setting. Notices
 * get no override, so the user's lock-screen setting applies.
 * Android fixes this per channel at creation (the app cannot change it later),
 * so it must be right in the first release that creates the channels.
 */
const PRIVATE_ON_LOCK_SCREEN: ReadonlySet<PushChannelId> = new Set(["gate", "fees", "complaints", "chat", "general"]);

let inflight: Promise<void> | null = null;

/**
 * Creates the six channels once per launch, with English names (D-EN; this
 * also renames channels an older build created in another language).
 * Idempotent and cheap to call again; a no-op off Android. Never throws.
 */
export function ensureAndroidChannels(): Promise<void> {
  if (Platform.OS !== "android") return Promise.resolve();
  if (inflight) return inflight;
  inflight = (async () => {
    await Promise.all(
      PUSH_CHANNEL_IDS.map(async (id) => {
        try {
          await Notifications.setNotificationChannelAsync(id, {
            name: i18n.t(`push.channels.${id}.name`),
            description: i18n.t(`push.channels.${id}.description`),
            importance: IMPORTANCE[id],
            // No `sound` key: that is how expo-notifications asks for the system default.
            // `sound: "default"` is read as a file name, which does not exist (silent channel).
            enableVibrate: true,
            showBadge: true,
            ...(PRIVATE_ON_LOCK_SCREEN.has(id)
              ? { lockscreenVisibility: Notifications.AndroidNotificationVisibility.PRIVATE }
              : {}),
          });
        } catch {
          // A channel that fails now is retried on the next call.
          inflight = null;
        }
      }),
    );
  })();
  return inflight;
}
