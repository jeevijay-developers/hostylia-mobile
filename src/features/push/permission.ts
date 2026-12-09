/**
 * Notification permission as the UI needs it (priming sheet, Profile &
 * Settings row, Notifications settings screen).
 *
 * - `unsupported`: no remote push here (simulator / emulator, Expo Go, web).
 * - `granted`: alerts are allowed.
 * - `provisional`: iOS "deliver quietly" (Notification Centre only). The app
 *   never asks for provisional itself, but a user can pick it in Settings;
 *   asking again shows the real prompt.
 * - `undetermined`: never asked, the OS prompt can be shown.
 * - `denied`: refused. `canAskAgain` is false once the OS will not show the
 *   prompt again (iOS after one refusal, Android 13+ after two), and the
 *   only way back is the system settings.
 *
 * A tiny external store (useSyncExternalStore) refreshed on mount, on every
 * return to the foreground (the user may have changed it in Settings) and
 * after a request, so every surface shows the same state.
 */
import * as Application from "expo-application";
import * as Notifications from "expo-notifications";
import { useEffect, useSyncExternalStore } from "react";
import { AppState, Linking, Platform } from "react-native";

import type { PushChannelId } from "./channels";
import { pushUnsupportedReason, requestPushPermission, type PushUnsupportedReason } from "./registration";

export type PushPermission =
  | { kind: "unsupported"; reason: PushUnsupportedReason }
  | { kind: "granted" }
  | { kind: "provisional" }
  | { kind: "undetermined" }
  | { kind: "denied"; canAskAgain: boolean };

/** Reads the current OS permission. Never throws. */
export async function readPushPermission(): Promise<PushPermission> {
  const reason = pushUnsupportedReason();
  if (reason) return { kind: "unsupported", reason };
  try {
    const status = await Notifications.getPermissionsAsync();
    if (status.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL) return { kind: "provisional" };
    if (status.granted) return { kind: "granted" };
    if (status.status === Notifications.PermissionStatus.UNDETERMINED && status.canAskAgain) return { kind: "undetermined" };
    return { kind: "denied", canAskAgain: status.canAskAgain };
  } catch {
    return { kind: "denied", canAskAgain: false };
  }
}

/** True when the OS prompt can still be shown (priming "Turn on" asks; otherwise "Open settings"). */
export function canPromptForPush(permission: PushPermission): boolean {
  return (
    permission.kind === "undetermined" ||
    permission.kind === "provisional" ||
    (permission.kind === "denied" && permission.canAskAgain)
  );
}

/** Alerts can be shown (full or quiet). */
export function isPushAllowed(permission: PushPermission | null): boolean {
  return permission?.kind === "granted" || permission?.kind === "provisional";
}

// ─── Store ──────────────────────────────────────────────────────────────────

let current: PushPermission | null = null;
let inflight: Promise<PushPermission> | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): PushPermission | null {
  return current;
}

function same(a: PushPermission | null, b: PushPermission): boolean {
  if (!a || a.kind !== b.kind) return false;
  if (a.kind === "denied" && b.kind === "denied") return a.canAskAgain === b.canAskAgain;
  if (a.kind === "unsupported" && b.kind === "unsupported") return a.reason === b.reason;
  return true;
}

/** Re-reads the permission and notifies subscribers when it changed. */
export function refreshPushPermission(): Promise<PushPermission> {
  if (inflight) return inflight;
  inflight = readPushPermission()
    .then((next) => {
      if (!same(current, next)) {
        current = next;
        for (const listener of listeners) listener();
      }
      return next;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/**
 * Shows the OS prompt (channels first, then alert / badge / sound), then
 * registers when allowed (registration.ts). Resolves with the new state.
 * Only call from a user action.
 */
export async function askForPushPermission(): Promise<PushPermission> {
  await requestPushPermission();
  return refreshPushPermission();
}

/** The current permission (null until the first read), kept fresh across foregrounds. */
export function usePushPermission(): PushPermission | null {
  const permission = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  useEffect(() => {
    void refreshPushPermission();
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") void refreshPushPermission();
    });
    return () => sub.remove();
  }, []);
  return permission;
}

// ─── System settings ────────────────────────────────────────────────────────

const ANDROID_EXTRA_APP_PACKAGE = "android.provider.extra.APP_PACKAGE";
const ANDROID_EXTRA_CHANNEL_ID = "android.provider.extra.CHANNEL_ID";

/**
 * Opens the system notification settings for Hostylia. On Android 8+ with a
 * `channelId`, that category's own page; without one, the app's notification
 * page; on Android 7 or when an intent is not available, the app's settings.
 * iOS has no per-category page: the app's Settings page (Notifications is
 * one tap away there).
 */
export async function openPushSettings(channelId?: PushChannelId): Promise<void> {
  const pkg = Application.applicationId;
  // The notification-settings intents read `android.provider.extra.APP_PACKAGE`
  // from Android 8 (API 26). Android 7.x (minSdk 24) wants other extras and
  // closes at once WITHOUT failing the intent, so the fallback would never run:
  // go straight to the app's settings page there.
  if (Platform.OS === "android" && pkg && Number(Platform.Version) >= 26) {
    try {
      if (channelId) {
        await Linking.sendIntent("android.settings.CHANNEL_NOTIFICATION_SETTINGS", [
          { key: ANDROID_EXTRA_APP_PACKAGE, value: pkg },
          { key: ANDROID_EXTRA_CHANNEL_ID, value: channelId },
        ]);
      } else {
        await Linking.sendIntent("android.settings.APP_NOTIFICATION_SETTINGS", [
          { key: ANDROID_EXTRA_APP_PACKAGE, value: pkg },
        ]);
      }
      return;
    } catch {
      // Older or customised Android: fall back to the app's settings page.
    }
  }
  try {
    await Linking.openSettings();
  } catch {
    // Nothing else to open.
  }
}

/** Android: whether the user switched one category off (importance NONE). Null off Android or unknown. */
export async function readChannelEnabled(channelId: PushChannelId): Promise<boolean | null> {
  if (Platform.OS !== "android") return null;
  try {
    const channel = await Notifications.getNotificationChannelAsync(channelId);
    if (!channel) return null;
    return channel.importance !== Notifications.AndroidImportance.NONE;
  } catch {
    return null;
  }
}
