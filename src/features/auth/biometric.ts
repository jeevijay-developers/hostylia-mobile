/**
 * Optional Face ID / fingerprint unlock of a saved session (V5). Off by default.
 *
 * - The setting is a device preference in SecureStore.
 * - When on and a session exists, launch shows <BiometricLock> over the app and
 *   the index gate waits (`useAppLock() === "unlocked"`) before running the
 *   post-login pipeline and routing.
 * - The OS prompt falls back to the device passcode (`disableDeviceFallback: false`).
 * - If the hardware or the enrollment disappears, the setting turns itself off
 *   and the app opens normally (the session itself is still protected by the
 *   OS keychain / keystore through SecureStore).
 */
import * as LocalAuthentication from "expo-local-authentication";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";
import { useSyncExternalStore } from "react";

const SETTING_KEY = "hostylia.biometric_unlock";

export type BiometricKind = "face" | "fingerprint" | "iris" | "none";

export interface BiometricAvailability {
  available: boolean;
  kind: BiometricKind;
}

export async function getBiometricAvailability(): Promise<BiometricAvailability> {
  if (Platform.OS === "web") return { available: false, kind: "none" };
  try {
    const [hasHardware, isEnrolled, types] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.supportedAuthenticationTypesAsync(),
    ]);
    const kind: BiometricKind = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION)
      ? "face"
      : types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT)
        ? "fingerprint"
        : types.includes(LocalAuthentication.AuthenticationType.IRIS)
          ? "iris"
          : "none";
    return { available: hasHardware && isEnrolled, kind };
  } catch {
    return { available: false, kind: "none" };
  }
}

export async function isBiometricUnlockEnabled(): Promise<boolean> {
  if (Platform.OS === "web") return false;
  try {
    return (await SecureStore.getItemAsync(SETTING_KEY)) === "1";
  } catch {
    return false;
  }
}

async function writeSetting(enabled: boolean): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    if (enabled) await SecureStore.setItemAsync(SETTING_KEY, "1");
    else await SecureStore.deleteItemAsync(SETTING_KEY);
  } catch {
    // ignore: the setting simply stays off
  }
}

export type AuthenticateOutcome = "success" | "cancelled" | "unavailable" | "failed";

/** One OS prompt. Falls back to the device passcode where the OS offers it. */
export async function authenticateBiometric(opts: {
  promptMessage: string;
  cancelLabel: string;
}): Promise<AuthenticateOutcome> {
  try {
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: opts.promptMessage,
      cancelLabel: opts.cancelLabel,
      disableDeviceFallback: false,
    });
    if (result.success) return "success";
    switch (result.error) {
      case "user_cancel":
      case "system_cancel":
      case "app_cancel":
        return "cancelled";
      case "not_enrolled":
      case "not_available":
      case "passcode_not_set":
        return "unavailable";
      default:
        return "failed";
    }
  } catch {
    return "unavailable";
  }
}

/**
 * Turns the setting on only after a successful prompt (proves the user can
 * unlock), or off unconditionally. Returns the resulting value.
 */
export async function setBiometricUnlockEnabled(
  enabled: boolean,
  prompt: { promptMessage: string; cancelLabel: string },
): Promise<{ enabled: boolean; outcome: AuthenticateOutcome | null }> {
  if (!enabled) {
    await writeSetting(false);
    return { enabled: false, outcome: null };
  }
  const availability = await getBiometricAvailability();
  if (!availability.available) return { enabled: false, outcome: "unavailable" };
  const outcome = await authenticateBiometric(prompt);
  if (outcome !== "success") return { enabled: false, outcome };
  await writeSetting(true);
  return { enabled: true, outcome };
}

// ─── Launch lock state ──────────────────────────────────────────────────────

/** "checking" until the launch decision is made; "unlocked" also when the feature is off. */
export type AppLockState = "checking" | "locked" | "unlocked";

let lockState: AppLockState = "checking";
const lockListeners = new Set<() => void>();

function setLockState(next: AppLockState) {
  lockState = next;
  for (const l of lockListeners) l();
}

function subscribeLock(listener: () => void) {
  lockListeners.add(listener);
  return () => {
    lockListeners.delete(listener);
  };
}

function getLockState() {
  return lockState;
}

export function useAppLock(): AppLockState {
  return useSyncExternalStore(subscribeLock, getLockState, getLockState);
}

/**
 * Called once at launch. Locks only when a session exists AND the setting is
 * on AND the device can still authenticate; otherwise disables the setting
 * gracefully and unlocks.
 */
export async function decideLaunchLock(hasSession: boolean): Promise<AppLockState> {
  if (lockState !== "checking") return lockState;
  if (!hasSession || !(await isBiometricUnlockEnabled())) {
    setLockState("unlocked");
    return "unlocked";
  }
  const availability = await getBiometricAvailability();
  if (!availability.available) {
    await writeSetting(false);
    setLockState("unlocked");
    return "unlocked";
  }
  setLockState("locked");
  return "locked";
}

export function markUnlocked(): void {
  setLockState("unlocked");
}

/** The device can no longer authenticate (enrollment / passcode removed): turn off and open. */
export async function disableBiometricAndUnlock(): Promise<void> {
  await writeSetting(false);
  setLockState("unlocked");
}

/** After an in-app sign-in the user just proved who they are: never lock. */
export function markFreshSignIn(): void {
  setLockState("unlocked");
}
