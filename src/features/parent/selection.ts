/**
 * The parent's selected child, persisted PER WORKSPACE (web
 * `parent-child-store`, which persists per parent user in localStorage).
 *
 * - Client-only UI state in SecureStore (`hostylia.parentChild.<scope>`),
 *   exposed through a tiny external store so every reader updates together.
 * - It is only ever a PREFERENCE: the provider validates the stored id
 *   against the RLS-gated linked-children list on every resolve, so an
 *   unlinked child can never be selected from storage.
 */
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const selections = new Map<string, string | null>();
const hydrated = new Set<string>();
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function subscribeChildSelection(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** SecureStore keys allow [A-Za-z0-9._-] only. */
function storageKey(scopeKey: string): string {
  return `hostylia.parentChild.${scopeKey.replace(/[^A-Za-z0-9._-]/g, "_")}`;
}

async function readStored(scopeKey: string): Promise<string | null> {
  try {
    if (Platform.OS === "web") return globalThis.localStorage?.getItem(storageKey(scopeKey)) ?? null;
    return await SecureStore.getItemAsync(storageKey(scopeKey));
  } catch {
    return null;
  }
}

async function writeStored(scopeKey: string, studentId: string | null): Promise<void> {
  try {
    if (Platform.OS === "web") {
      if (studentId) globalThis.localStorage?.setItem(storageKey(scopeKey), studentId);
      else globalThis.localStorage?.removeItem(storageKey(scopeKey));
      return;
    }
    if (studentId) await SecureStore.setItemAsync(storageKey(scopeKey), studentId);
    else await SecureStore.deleteItemAsync(storageKey(scopeKey));
  } catch {
    // A lost preference only means the default child next launch.
  }
}

export async function hydrateChildSelection(scopeKey: string): Promise<void> {
  if (hydrated.has(scopeKey)) return;
  const stored = await readStored(scopeKey);
  if (!hydrated.has(scopeKey)) {
    // A pick made while reading wins over the stored value.
    if (!selections.has(scopeKey)) selections.set(scopeKey, stored);
    hydrated.add(scopeKey);
    notify();
  }
}

export function isChildSelectionHydrated(scopeKey: string): boolean {
  return hydrated.has(scopeKey);
}

export function storedChildSelection(scopeKey: string): string | null {
  return selections.get(scopeKey) ?? null;
}

export function setChildSelection(scopeKey: string, studentId: string | null): void {
  if (selections.get(scopeKey) === studentId && hydrated.has(scopeKey)) return;
  selections.set(scopeKey, studentId);
  hydrated.add(scopeKey);
  notify();
  void writeStored(scopeKey, studentId);
}
