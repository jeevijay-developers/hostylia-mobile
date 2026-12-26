/**
 * The checkout in progress, remembered on the device.
 *
 * - Persisted (SecureStore): the OS may kill the app while the payer is in a
 *   UPI app. On the next launch `usePayInvoice` reads the entry once and checks
 *   whether that payment went through. Ids and the amount only; never proof.
 * - In memory: checkouts of this run that ended without an answer, so "Review
 *   payment" can warn before the same invoice is paid a second time.
 *
 * One slot, tied to the signed-in user, valid for RESTORE_WINDOW_MS. Cleared
 * once the outcome is known, when the payer closes the check, and on sign-out.
 */
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import { supabase } from "@/lib/supabase";
import { isUuid } from "@/lib/uuid";

const STORAGE_KEY = "hostylia.pendingCheckout";
/** An older checkout is not worth interrupting anyone for: the fees list already shows the result. */
const RESTORE_WINDOW_MS = 30 * 60_000;
/** How long "Review payment" warns about an unanswered checkout for the same invoice. */
const WARN_WINDOW_MS = 15 * 60_000;

export type PendingCheckout = {
  paymentOrderId: string;
  invoiceId: string;
  studentId: string;
  amountPaise: number;
  startedAt: number;
};

/** Entries from before this moment belong to an earlier run of the app. */
const runStartedAt = Date.now();
let isRestoreClaimed = false;
let unanswered: PendingCheckout | null = null;

// One storage operation at a time, so a quick clear cannot be overtaken by the save before it.
let queue: Promise<unknown> = Promise.resolve();
function enqueue<T>(operation: () => Promise<T>, fallback: T): Promise<T> {
  // A storage failure only means the check is not offered after a restart.
  const next = queue.then(operation).catch(() => fallback);
  queue = next;
  return next;
}

async function currentUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

async function readRaw(): Promise<string | null> {
  if (Platform.OS === "web") return globalThis.localStorage?.getItem(STORAGE_KEY) ?? null;
  return SecureStore.getItemAsync(STORAGE_KEY);
}

async function writeRaw(value: string | null): Promise<void> {
  if (Platform.OS === "web") {
    if (value === null) globalThis.localStorage?.removeItem(STORAGE_KEY);
    else globalThis.localStorage?.setItem(STORAGE_KEY, value);
    return;
  }
  if (value === null) await SecureStore.deleteItemAsync(STORAGE_KEY);
  else await SecureStore.setItemAsync(STORAGE_KEY, value);
}

function parseEntry(raw: string, userId: string): PendingCheckout | null {
  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null) return null;
  const rec: Record<string, unknown> = { ...parsed };
  const { paymentOrderId, invoiceId, studentId, amountPaise, startedAt } = rec;
  if (rec.userId !== userId) return null;
  if (typeof paymentOrderId !== "string" || !isUuid(paymentOrderId)) return null;
  if (typeof invoiceId !== "string" || typeof studentId !== "string") return null;
  if (typeof amountPaise !== "number" || typeof startedAt !== "number") return null;
  return { paymentOrderId, invoiceId, studentId, amountPaise, startedAt };
}

/** Call when the hosted payment page opens. */
export function rememberCheckout(entry: PendingCheckout): void {
  unanswered = entry;
  void enqueue(async () => {
    const userId = await currentUserId();
    if (userId) await writeRaw(JSON.stringify({ ...entry, userId }));
  }, undefined);
}

/** The outcome of this checkout is known (paid, failed or cancelled). */
export function resolveCheckout(paymentOrderId: string): void {
  if (unanswered && unanswered.paymentOrderId !== paymentOrderId) return;
  unanswered = null;
  void enqueue(() => writeRaw(null), undefined);
}

/** The payer closed the check without an answer: do not ask again after a restart. */
export function dismissCheckout(): void {
  void enqueue(() => writeRaw(null), undefined);
}

/** Sign-out: nothing of this user's checkout survives. Never throws. */
export async function clearPendingCheckout(): Promise<void> {
  unanswered = null;
  await enqueue(() => writeRaw(null), undefined);
}

/** A checkout for this invoice ended a few minutes ago and nobody knows yet whether it was paid. */
export function hasUnansweredCheckout(invoiceId: string): boolean {
  return unanswered?.invoiceId === invoiceId && Date.now() - unanswered.startedAt < WARN_WINDOW_MS;
}

/** The checkout an earlier run of the app left open for this student, if it is recent. */
export function readInterruptedCheckout(studentId: string): Promise<PendingCheckout | null> {
  if (isRestoreClaimed) return Promise.resolve(null);
  return enqueue<PendingCheckout | null>(async () => {
    const raw = await readRaw();
    const userId = raw ? await currentUserId() : null;
    if (!raw || !userId) return null;
    const entry = parseEntry(raw, userId);
    if (!entry || entry.studentId !== studentId || entry.startedAt >= runStartedAt) return null;
    const age = Date.now() - entry.startedAt;
    return age >= 0 && age < RESTORE_WINDOW_MS ? entry : null;
  }, null);
}

/** True for the first caller only: several mounted Fees screens must not all open the check. */
export function claimInterruptedCheckout(entry: PendingCheckout): boolean {
  if (isRestoreClaimed) return false;
  isRestoreClaimed = true;
  unanswered = entry;
  return true;
}
