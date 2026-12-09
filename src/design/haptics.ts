/**
 * Haptics helper: the only place the app talks to `expo-haptics`.
 *
 * - `selection`: segment / tab / picker change, swipe threshold crossed.
 * - `impact`: a light tap for presses that commit something small.
 * - `success` / `warning` / `error`: the outcome of a confirm (approve,
 *   pay, save, reject, failure). Pair with a toast or status change.
 *
 * Every call is fire-and-forget and never throws: web has no haptics, some
 * Android devices have no vibrator, and the user may have turned system
 * haptics off. Android uses the platform haptic constants where they exist
 * (`performAndroidHapticsAsync`), which respect the system setting and feel
 * native; iOS uses the Taptic Engine generators.
 */
import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

const isSupported = Platform.OS === "ios" || Platform.OS === "android";

function run(task: () => Promise<void>): void {
  if (!isSupported) return;
  try {
    task().catch(() => undefined);
  } catch {
    /* Native module missing (e.g. an old dev build): stay silent. */
  }
}

export const haptics = {
  /** A selection changed (segments, tabs, pickers, swipe threshold). */
  selection(): void {
    run(() =>
      Platform.OS === "android"
        ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Segment_Tick)
        : Haptics.selectionAsync(),
    );
  },
  /** Light physical tap (a small commit, e.g. a toggle or a long press). */
  impact(): void {
    run(() =>
      Platform.OS === "android"
        ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Context_Click)
        : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light),
    );
  },
  /** A confirm succeeded. */
  success(): void {
    run(() =>
      Platform.OS === "android"
        ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Confirm)
        : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
    );
  },
  /** Needs attention, nothing failed (e.g. near a limit, destructive confirm). */
  warning(): void {
    run(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning));
  },
  /** An action failed or was rejected. */
  error(): void {
    run(() =>
      Platform.OS === "android"
        ? Haptics.performAndroidHapticsAsync(Haptics.AndroidHaptics.Reject)
        : Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error),
    );
  },
} as const;

export type HapticKind = keyof typeof haptics;
