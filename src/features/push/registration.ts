/**
 * Push token lifecycle (V2-PLAN Phase 6, contract §B16 "Mobile contract").
 *
 * - Register `fn_register_push_token(token, platform, installation id, ACTIVE
 *   tenant, app version, app language)`:
 *     · once per app launch after the workspace resolves (refreshes
 *       `last_seen_at`, re-claims a token another account took over);
 *     · when the token rotates (`addPushTokenListener`);
 *     · on foreground when the last registration is older than 12 h;
 *     · when the app language changes;
 *     · on a workspace switch to another tenant (the upsert moves the device to
 *       the new tenant atomically, so there is no gap and no stale tenant).
 *   Skipped (no prompt, no UI) off a physical device, in Expo Go, without an
 *   EAS project id, without notification permission, and for a workspace with
 *   no tenant (Super Admin, access pending), where the token is unregistered.
 * - Unregister `fn_unregister_push_token` on logout BEFORE `auth.signOut()`
 *   (the RPC needs the session). Called directly, NOT behind the sync queue
 *   (a sync there can be stuck on the network), time-boxed so logout never
 *   waits on it.
 * - Not deployed (B0 present without `B16`, PGRST202 or 42883): skipped
 *   silently for this launch; the next launch probes again.
 *
 * Signed-out safety net (a server row must never keep pushing a signed-out
 * user's alerts to this phone): a device marker (`hostylia.push.device`,
 * user + token) is written BEFORE every register call and removed only when
 * an unregister is confirmed. Whenever the app is signed out (SIGNED_OUT,
 * launch or foreground while signed out) and the marker is still there (the
 * logout unregister failed or timed out, the session expired, a register
 * landed after the logout), the native push token is destroyed
 * (`unregisterForNotificationsAsync`: FCM deleteToken / APNs unregister), so
 * Expo answers `DeviceNotRegistered` and push-dispatch prunes the row. The
 * next sign-in fetches a fresh token.
 *
 * The last registration per user is remembered in SecureStore (token, tenant,
 * language, version, time) so a foreground or switch does not re-register
 * when nothing changed. Calls are serialized; a logout bumps a generation so
 * a registration still in flight is undone when it lands.
 */
import * as Application from "expo-application";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { randomUUID } from "expo-crypto";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { getWorkspaceState } from "@/features/auth/workspace-store";
import { fetchBackendCapabilities } from "@/lib/backend-capabilities";
import {
  isNotDeployedError,
  PendingRpcError,
  registerPushToken,
  unregisterPushToken,
  type PushPlatform,
} from "@/lib/db.pending";
import { supabase } from "@/lib/supabase";

import { ensureAndroidChannels } from "./channels";

export type PushSyncReason = "launch" | "foreground" | "workspace" | "token" | "permission";

/** Re-register on foreground once the last registration is this old. */
const STALE_MS = 12 * 60 * 60 * 1000;
const TOKEN_RE = /^Expo(nent)?PushToken\[.+\]$/;
const INSTALLATION_KEY = "hostylia.push.installation";
/** User-independent: "a server row for this token may exist" (see the header). */
const DEVICE_MARKER_KEY = "hostylia.push.device";

function devWarn(message: string, detail?: unknown) {
  if (__DEV__) console.warn(`[push] ${message}`, detail ?? "");
}

// ─── Module state (one JS lifetime = one launch) ────────────────────────────

let deployState: "unknown" | "available" | "not_deployed" = "unknown";
/** True once this launch registered successfully (the per-launch refresh is done). */
let launchSynced = false;
/** Bumped on logout: work started for an older generation must not register. */
let generation = 0;
/** Serializes register / unregister so they never interleave. */
let queue: Promise<void> = Promise.resolve();
/** The token this launch last registered (fallback when SecureStore fails). */
let lastRegistered: { userId: string; token: string } | null = null;
/** The native-token teardown in progress (signed out), joined by syncs and other callers. */
let retiring: Promise<void> | null = null;

/** Settings screen listeners: fired when the stored registration or the backend state changes. */
const registrationListeners = new Set<() => void>();
let registrationVersion = 0;

function emitRegistrationChange(): void {
  registrationVersion += 1;
  for (const listener of registrationListeners) listener();
}

export function subscribePushRegistration(listener: () => void): () => void {
  registrationListeners.add(listener);
  return () => {
    registrationListeners.delete(listener);
  };
}

/** Changes whenever the stored registration or the backend state changes (useSyncExternalStore). */
export function pushRegistrationVersion(): number {
  return registrationVersion;
}

/** Whether B16 answered this launch: `unknown` until a call or B0 says otherwise. */
export function pushBackendState(): "unknown" | "available" | "not_deployed" {
  return deployState;
}

function setDeployState(next: "available" | "not_deployed"): void {
  if (deployState === next) return;
  deployState = next;
  emitRegistrationChange();
}

function enqueue(task: () => Promise<void>): Promise<void> {
  const next = queue.then(task).catch((e: unknown) => devWarn("push task failed", e));
  queue = next;
  return next;
}

// ─── Environment ────────────────────────────────────────────────────────────

function pushPlatform(): PushPlatform | null {
  return Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : null;
}

/** Why remote push cannot work here, or null when it can. */
export type PushUnsupportedReason = "platform" | "expoGo" | "simulator";

export function pushUnsupportedReason(): PushUnsupportedReason | null {
  if (pushPlatform() === null) return "platform";
  if (Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return "expoGo";
  if (!Device.isDevice) return "simulator";
  return null;
}

/** Remote push needs a physical device and a native build (not Expo Go). */
export function isPushSupported(): boolean {
  return pushUnsupportedReason() === null;
}

/** The EAS project id the Expo push token is attributed to, or null (dev without EAS). */
function easProjectId(): string | null {
  const fromEas = Constants.easConfig?.projectId;
  if (typeof fromEas === "string" && fromEas.length > 0) return fromEas;
  const extra: unknown = Constants.expoConfig?.extra;
  if (typeof extra === "object" && extra !== null && "eas" in extra) {
    const eas: unknown = extra.eas;
    if (typeof eas === "object" && eas !== null && "projectId" in eas) {
      const id: unknown = eas.projectId;
      if (typeof id === "string" && id.length > 0) return id;
    }
  }
  return null;
}

/**
 * Sent as p_locale. The app and every push are English only (D-EN, 2026-12-08);
 * the server stores 'en' whatever is sent. A registration stored by an older
 * build with another locale differs from this, so it is refreshed once.
 */
const PUSH_LOCALE = "en";

function isGranted(status: Notifications.NotificationPermissionsStatus): boolean {
  return status.granted || status.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
}

/** True when notifications may be shown (OS permission granted, incl. iOS provisional). */
export async function hasPushPermission(): Promise<boolean> {
  try {
    return isGranted(await Notifications.getPermissionsAsync());
  } catch {
    return false;
  }
}

// ─── Storage ────────────────────────────────────────────────────────────────

interface StoredRegistration {
  token: string;
  tenantId: string;
  locale: string | null;
  appVersion: string | null;
  /** epoch ms of the last successful register call. */
  at: number;
}

function registrationKey(userId: string): string {
  return `hostylia.push.reg.${userId}`;
}

async function readStored(userId: string): Promise<StoredRegistration | null> {
  try {
    const raw = await SecureStore.getItemAsync(registrationKey(userId));
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const rec: Record<string, unknown> = { ...parsed };
    if (typeof rec.token !== "string" || typeof rec.tenantId !== "string" || typeof rec.at !== "number") {
      return null;
    }
    return {
      token: rec.token,
      tenantId: rec.tenantId,
      locale: typeof rec.locale === "string" ? rec.locale : null,
      appVersion: typeof rec.appVersion === "string" ? rec.appVersion : null,
      at: rec.at,
    };
  } catch {
    return null;
  }
}

async function writeStored(userId: string, value: StoredRegistration): Promise<void> {
  try {
    await SecureStore.setItemAsync(registrationKey(userId), JSON.stringify(value));
  } catch {
    // Only costs one extra register call next time.
  }
  emitRegistrationChange();
}

async function deleteStored(userId: string): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(registrationKey(userId));
  } catch {
    // ignore
  }
  emitRegistrationChange();
}

/**
 * What this device is registered as for `userId` (Notifications settings):
 * the tenant and when, never the token. Null when not registered.
 */
export async function readPushRegistration(
  userId: string,
): Promise<{ tenantId: string; at: number; locale: string | null } | null> {
  const stored = await readStored(userId);
  return stored ? { tenantId: stored.tenantId, at: stored.at, locale: stored.locale } : null;
}

/**
 * A random id per app installation (not per user, not a hardware id). The
 * server uses it to drop this installation's older tokens when FCM/APNs
 * rotates the token.
 */
async function installationId(): Promise<string | null> {
  try {
    const existing = await SecureStore.getItemAsync(INSTALLATION_KEY);
    if (existing) return existing;
    const created = randomUUID();
    await SecureStore.setItemAsync(INSTALLATION_KEY, created);
    return created;
  } catch {
    return null;
  }
}

interface DeviceMarker {
  userId: string;
  token: string;
}

async function readMarker(): Promise<DeviceMarker | null> {
  try {
    const raw = await SecureStore.getItemAsync(DEVICE_MARKER_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const rec: Record<string, unknown> = { ...parsed };
    return typeof rec.userId === "string" && typeof rec.token === "string"
      ? { userId: rec.userId, token: rec.token }
      : null;
  } catch {
    return null;
  }
}

async function writeMarker(marker: DeviceMarker): Promise<void> {
  try {
    await SecureStore.setItemAsync(DEVICE_MARKER_KEY, JSON.stringify(marker));
  } catch {
    // Without the marker only the signed-out safety net is lost for this token.
  }
}

/** Forgets the marker, only when it is still about `token` (a newer registration keeps its own). */
async function clearMarker(token?: string): Promise<void> {
  try {
    if (token !== undefined) {
      const current = await readMarker();
      if (current && current.token !== token) return;
    }
    await SecureStore.deleteItemAsync(DEVICE_MARKER_KEY);
  } catch {
    // ignore
  }
}

/**
 * Signed out with a server row possibly still live (marker present): destroys
 * this installation's native push token so nothing more is delivered, then
 * forgets the marker. A no-op while a session exists (the next registration
 * re-claims or retires the token) or when no marker is left. Never throws.
 */
export function retireSignedOutPushToken(): Promise<void> {
  if (retiring) return retiring;
  const run = (async () => {
    try {
      const marker = await readMarker();
      if (!marker) return;
      const { data } = await supabase.auth.getSession();
      if (data.session) return;
      if (!isPushSupported()) {
        await clearMarker();
        return;
      }
      await Notifications.unregisterForNotificationsAsync();
      await clearMarker();
      if (lastRegistered?.token === marker.token) lastRegistered = null;
    } catch (e) {
      // Kept: the next launch / foreground while signed out tries again.
      devWarn("native token teardown failed", e);
    }
  })();
  retiring = run.finally(() => {
    retiring = null;
  });
  return retiring;
}

// ─── Backend availability ───────────────────────────────────────────────────

/**
 * False when B16 is known to be absent this launch: B0 is deployed and does
 * not list B16, or a call already hit PGRST202 / 42883. With B0 itself absent
 * (empty set) the call is tried and detected at call time.
 */
async function isB16Usable(): Promise<boolean> {
  if (deployState === "not_deployed") return false;
  if (deployState === "available") return true;
  try {
    const caps = await fetchBackendCapabilities();
    if (caps.has("B0") && !caps.has("B16")) {
      setDeployState("not_deployed");
      return false;
    }
  } catch {
    // Capability read failed: fall through to the call-time check.
  }
  return true;
}

// ─── Token ──────────────────────────────────────────────────────────────────

async function fetchExpoToken(devicePushToken?: Notifications.DevicePushToken): Promise<string | null> {
  const projectId = easProjectId();
  if (!projectId) {
    devWarn("no EAS projectId (extra.eas.projectId); push registration skipped");
    return null;
  }
  try {
    // With `devicePushToken` (token listener) the native token is not fetched
    // again, which would re-fire the listener.
    const result = await Notifications.getExpoPushTokenAsync(
      devicePushToken ? { projectId, devicePushToken } : { projectId },
    );
    return TOKEN_RE.test(result.data) ? result.data : null;
  } catch (e) {
    // Offline, FCM/APNs not configured (dev build without credentials): retried later.
    devWarn("getExpoPushTokenAsync failed", e);
    return null;
  }
}

// ─── Sync ───────────────────────────────────────────────────────────────────

/** Unregisters `userId`'s token on this device (if any) and forgets it. */
async function dropRegistration(userId: string): Promise<void> {
  const stored = await readStored(userId);
  const token = stored?.token ?? (lastRegistered?.userId === userId ? lastRegistered.token : null);
  if (!token) return;
  if (deployState !== "not_deployed") {
    try {
      await unregisterPushToken(token);
    } catch (e) {
      if (isNotDeployedError(e)) setDeployState("not_deployed");
      else {
        // Keep the record so the next sync retries the unregister.
        devWarn("unregister failed", e);
        return;
      }
    }
  }
  if (lastRegistered?.userId === userId) lastRegistered = null;
  await clearMarker(token);
  await deleteStored(userId);
}

async function runSync(
  reason: PushSyncReason,
  devicePushToken: Notifications.DevicePushToken | undefined,
  gen: number,
): Promise<void> {
  const platform = pushPlatform();
  if (!platform || !isPushSupported()) return;
  // Queued before a logout: that session is over.
  if (gen !== generation) return;
  const state = getWorkspaceState();
  if (state.status !== "ready") return;
  const { userId, active } = state;
  // Super Admin is a platform role (web hand-off) and access-pending has no
  // workspace: nothing on this device should receive tenant pushes.
  const tenantId = active && active.role !== "SUPER_ADMIN" ? active.tenantId : null;

  // Android 13+: channels must exist before any permission or token request.
  await ensureAndroidChannels();

  if (!(await isB16Usable())) return;
  if (!tenantId) {
    await dropRegistration(userId);
    return;
  }
  if (!(await hasPushPermission())) {
    // Never register without permission; a revoked permission retires the token.
    await dropRegistration(userId);
    return;
  }

  // A teardown started while signed out must finish first, or it could kill
  // the token this sync is about to register.
  if (retiring) await retiring;
  const token = await fetchExpoToken(devicePushToken);
  if (!token) return;
  const locale = PUSH_LOCALE;
  const appVersion = Application.nativeApplicationVersion;
  const stored = await readStored(userId);
  const unchanged =
    stored !== null &&
    stored.token === token &&
    stored.tenantId === tenantId &&
    stored.locale === locale &&
    stored.appVersion === appVersion &&
    Date.now() - stored.at < STALE_MS;
  // Every launch refreshes once (contract: "on every app start"); after that
  // only a change or a stale registration calls the server.
  if (unchanged && launchSynced && reason !== "launch") return;

  // Logged out, or another workspace/user became active, while this ran.
  const now = getWorkspaceState();
  if (gen !== generation || now.status !== "ready" || now.userId !== userId) return;
  const nowTenant = now.active && now.active.role !== "SUPER_ADMIN" ? now.active.tenantId : null;
  if (nowTenant !== tenantId) return;

  // Written BEFORE the call: the row may exist even when the response is lost.
  await writeMarker({ userId, token });
  try {
    await registerPushToken({
      expoPushToken: token,
      platform,
      deviceId: await installationId(),
      tenantId,
      appVersion,
      locale,
    });
  } catch (e) {
    if (isNotDeployedError(e)) {
      setDeployState("not_deployed");
      await clearMarker(token);
      return;
    }
    if (e instanceof PendingRpcError && e.hint === "PUSH_TENANT_FORBIDDEN") {
      // Membership ended: the device must not keep the old tenant either.
      await dropRegistration(userId);
      return;
    }
    // Network or auth hiccup: the next foreground / launch retries.
    devWarn("register failed", e);
    return;
  }
  setDeployState("available");
  if (gen !== generation) {
    // A logout started while the call was in flight: undo it now, while the
    // JWT may still be valid. If that fails the marker stays and the native
    // token is destroyed once signed out (retireSignedOutPushToken).
    try {
      await unregisterPushToken(token);
      await clearMarker(token);
    } catch (e) {
      devWarn("undo of a late registration failed", e);
      // The logout may already have cleared the marker for this token.
      await writeMarker({ userId, token });
    }
    return;
  }
  launchSynced = true;
  lastRegistered = { userId, token };
  await writeStored(userId, { token, tenantId, locale, appVersion, at: Date.now() });
}

/**
 * Registers (or refreshes) this device's push token for the active workspace
 * when anything relevant changed. Safe to call often; never throws, never
 * prompts, never shows UI.
 */
export function syncPushRegistration(
  reason: PushSyncReason,
  opts?: { devicePushToken?: Notifications.DevicePushToken },
): Promise<void> {
  if (reason === "launch") launchSynced = false;
  // The generation is captured when the work is QUEUED, so a sync queued
  // before a logout can never register after it.
  const gen = generation;
  return enqueue(() => runSync(reason, opts?.devicePushToken, gen));
}

/**
 * Asks for notification permission (for the Phase 6 priming screen; nothing
 * calls it without a user action), then registers when granted. Channels are
 * created first, which Android 13+ needs before it shows the prompt.
 * Resolves true when notifications are allowed.
 */
export async function requestPushPermission(): Promise<boolean> {
  if (!pushPlatform()) return false;
  await ensureAndroidChannels();
  let granted = false;
  try {
    const status = await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: true, allowSound: true },
    });
    granted = isGranted(status);
  } catch {
    granted = false;
  }
  if (granted) void syncPushRegistration("permission");
  return granted;
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * The server unregister for the signing-out user. Resolves true when the
 * server confirmed it (or there is nothing to unregister / B16 is absent).
 */
async function unregisterForLogout(): Promise<boolean> {
  const state = getWorkspaceState();
  let userId: string | null =
    state.status === "ready" || state.status === "resolving" || state.status === "error" ? state.userId : null;
  if (!userId) {
    // Inside the time box: getSession can refresh the token over the network.
    const { data } = await supabase.auth.getSession();
    userId = data.session?.user.id ?? null;
  }
  if (!userId) return true;
  const [stored, marker] = await Promise.all([readStored(userId), readMarker()]);
  await deleteStored(userId);
  const token =
    (marker?.userId === userId ? marker.token : null) ??
    stored?.token ??
    (lastRegistered?.userId === userId ? lastRegistered.token : null);
  if (!token) return true;
  if (deployState === "not_deployed") {
    await clearMarker(token);
    return true;
  }
  try {
    await unregisterPushToken(token);
  } catch (e) {
    if (!isNotDeployedError(e)) {
      devWarn("logout unregister failed", e);
      return false;
    }
    setDeployState("not_deployed");
  }
  await clearMarker(token);
  return true;
}

/**
 * Logout step 1 (sign-out.ts): unregisters this device for the signing-out
 * user while the session is still valid. Called directly (never queued behind
 * a sync that may be waiting on the network) and never longer than
 * `timeoutMs`. Unconfirmed (offline, timeout, error): the device marker stays,
 * and the native token is destroyed as soon as the app is signed out
 * (`handlePushSignedOut` from SessionGuard), so the old user's alerts stop.
 */
export async function unregisterPushForLogout(timeoutMs = 2500): Promise<void> {
  // A registration queued or in flight now belongs to a finished session.
  generation += 1;
  launchSynced = false;
  const confirmed = await Promise.race([
    unregisterForLogout().catch(() => false),
    delay(timeoutMs).then(() => false),
  ]);
  if (!confirmed) devWarn("logout unregister not confirmed; native token will be retired after sign-out");
  lastRegistered = null;
  try {
    await Notifications.setBadgeCountAsync(0);
  } catch {
    // Launchers without badges.
  }
  await clearPresentedNotifications();
}

/**
 * Removes this app's delivered notifications from the OS tray / Notification
 * Center on sign-out: they carry the previous user's titles and bodies
 * (resident names, amounts, gate events) and a shared device's next user must
 * not read them (QA SEC-2). Not on a workspace / tenant switch: same person,
 * their own alerts. Best effort, never throws.
 */
async function clearPresentedNotifications(): Promise<void> {
  if (!pushPlatform()) return;
  try {
    await Notifications.dismissAllNotificationsAsync();
  } catch {
    // Not supported by this platform / launcher.
  }
}

/**
 * The session ended (SessionGuard SIGNED_OUT: explicit logout, revoked or
 * expired session). Stops any registration of the old session, retires the
 * native token when a server row may still be live and clears the delivered
 * notifications from the tray. Never throws.
 */
export function handlePushSignedOut(): void {
  generation += 1;
  launchSynced = false;
  lastRegistered = null;
  void retireSignedOutPushToken();
  // Also covers revoked / expired sessions and sign-outs from any screen.
  void clearPresentedNotifications();
}
