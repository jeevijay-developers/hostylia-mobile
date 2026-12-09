/**
 * When to offer the notification priming sheet (V2-PLAN Phase 6). The OS
 * prompt is never shown first: the sheet explains the value, and only its
 * "Turn on" asks the OS.
 *
 * Policy (per user, remembered in SecureStore `hostylia.push.prime.<userId>`):
 * - **After sign-in** (`launch`), once the workspace is resolved and the
 *   user is on their home shell: offered when the OS can still prompt. After
 *   "Not now" it comes back after 7 days, then after 30 days, and never on
 *   its own after the third time. Any two offers are at least 3 days apart.
 * - **Meaningful moments** (`gatePass`: the first gate pass request;
 *   `payment`: the first confirmed payment): each offered at most once ever,
 *   and only if the sheet was not shown in the last 3 days. If the OS will
 *   no longer prompt, the sheet offers "Open settings" instead.
 * - Never while a critical flow holds it (`useHoldPushPriming`: payment
 *   checkout and confirmation, a gate pass form), never over a sheet (route
 *   sheets: the host's path check; in-tree design-system `<Sheet>`s such as
 *   Record payment or a refund decision: `isAnyOverlayOpen`), never on
 *   sign-in / OTP screens (the host only runs inside a role shell).
 * - Never when alerts are already allowed, on a simulator / Expo Go, or
 *   while B16 is not deployed (no promise that cannot be kept).
 */
import * as SecureStore from "expo-secure-store";
import { useEffect, useSyncExternalStore } from "react";

import { isAnyOverlayOpen, subscribeOverlayPresence } from "@/design/overlay-presence";

import { canPromptForPush, isPushAllowed, type PushPermission } from "./permission";

export type PrimingMoment = "gatePass" | "payment";
export type PrimingTrigger = "launch" | PrimingMoment;

const DAY_MS = 24 * 60 * 60 * 1000;
/** Gap before the automatic offer returns, by how many times it was shown. */
const LAUNCH_SNOOZE_MS: readonly number[] = [0, 7 * DAY_MS, 30 * DAY_MS];
/** Never two offers (of any kind) closer than this. */
const MIN_GAP_MS = 3 * DAY_MS;

export interface PrimingRecord {
  /** Times the sheet was shown automatically after sign-in. */
  launchShown: number;
  /** epoch ms the sheet was last shown (any trigger). */
  lastShownAt: number | null;
  /** Moments already offered (each once). */
  moments: PrimingMoment[];
}

const EMPTY: PrimingRecord = { launchShown: 0, lastShownAt: null, moments: [] };

function storageKey(userId: string): string {
  return `hostylia.push.prime.${userId}`;
}

function isMoment(value: unknown): value is PrimingMoment {
  return value === "gatePass" || value === "payment";
}

async function readRecord(userId: string): Promise<PrimingRecord> {
  try {
    const raw = await SecureStore.getItemAsync(storageKey(userId));
    if (!raw) return EMPTY;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return EMPTY;
    const rec: Record<string, unknown> = { ...parsed };
    return {
      launchShown: typeof rec.launchShown === "number" ? rec.launchShown : 0,
      lastShownAt: typeof rec.lastShownAt === "number" ? rec.lastShownAt : null,
      moments: Array.isArray(rec.moments) ? rec.moments.filter(isMoment) : [],
    };
  } catch {
    return EMPTY;
  }
}

async function writeRecord(userId: string, record: PrimingRecord): Promise<void> {
  try {
    await SecureStore.setItemAsync(storageKey(userId), JSON.stringify(record));
  } catch {
    // Worst case the sheet is offered once more.
  }
}

/** Pure decision, exported for review: should `trigger` show the sheet now? */
export function shouldOfferPriming(
  record: PrimingRecord,
  trigger: PrimingTrigger,
  permission: PushPermission,
  now: number,
): boolean {
  if (permission.kind === "unsupported" || isPushAllowed(permission)) return false;
  if (trigger === "launch") {
    // The automatic offer never sends people to Settings: only a real prompt.
    if (!canPromptForPush(permission)) return false;
    const snooze = LAUNCH_SNOOZE_MS[record.launchShown];
    if (snooze === undefined) return false;
    return record.lastShownAt === null || now - record.lastShownAt >= Math.max(snooze, MIN_GAP_MS);
  }
  if (record.moments.includes(trigger)) return false;
  return record.lastShownAt === null || now - record.lastShownAt >= MIN_GAP_MS;
}

/**
 * Step 1: may `trigger` show the sheet now? Resolves the stored record to pass
 * to `recordPrimingShown`, or null (a moment that cannot be offered now is not
 * kept for later). Records nothing: a slot is spent only when the sheet is
 * really presented (QA UX-8). The host's `busy` flag serialises offers, so two
 * triggers never race between this check and the record.
 */
export async function checkPrimingSlot(
  userId: string,
  trigger: PrimingTrigger,
  permission: PushPermission,
): Promise<PrimingRecord | null> {
  const record = await readRecord(userId);
  return shouldOfferPriming(record, trigger, permission, Date.now()) ? record : null;
}

/** Step 2, right after the sheet was presented: spends the launch / moment slot. */
export async function recordPrimingShown(
  userId: string,
  trigger: PrimingTrigger,
  record: PrimingRecord,
): Promise<void> {
  await writeRecord(userId, {
    launchShown: trigger === "launch" ? record.launchShown + 1 : record.launchShown,
    lastShownAt: Date.now(),
    moments: trigger === "launch" ? record.moments : [...record.moments, trigger],
  });
}

// ─── Moments + holds (in-memory, this launch) ───────────────────────────────

let pendingMoment: PrimingMoment | null = null;
let holdCount = 0;
let version = 0;
const listeners = new Set<() => void>();

function emit(): void {
  version += 1;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getVersion(): number {
  return version;
}

/**
 * A meaningful moment just happened (first gate pass request, a confirmed
 * payment). The host offers the sheet once the flow is finished and nothing
 * holds it; the policy decides whether it is shown at all.
 */
export function notePushPrimingMoment(moment: PrimingMoment): void {
  pendingMoment = moment;
  emit();
}

export function takePendingPrimingMoment(): PrimingMoment | null {
  const moment = pendingMoment;
  pendingMoment = null;
  return moment;
}

export function peekPendingPrimingMoment(): PrimingMoment | null {
  return pendingMoment;
}

export function isPrimingHeld(): boolean {
  return holdCount > 0 || isAnyOverlayOpen();
}

// An in-tree sheet opening or closing re-runs the host's checks.
subscribeOverlayPresence(emit);

/** While `isActive`, the priming sheet is never presented (checkout, payment confirmation, forms). */
export function useHoldPushPriming(isActive: boolean): void {
  useEffect(() => {
    if (!isActive) return;
    holdCount += 1;
    emit();
    return () => {
      holdCount = Math.max(0, holdCount - 1);
      emit();
    };
  }, [isActive]);
}

/** Re-renders on moment / hold changes; read the state with the getters above. */
export function usePrimingSignals(): number {
  return useSyncExternalStore(subscribe, getVersion, getVersion);
}
