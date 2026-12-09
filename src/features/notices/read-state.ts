/**
 * Notice read state on this device (see `NoticeReadScope` in model.ts for
 * why it is not in the database). Client-only, cross-screen state with no
 * server data in it, so a tiny external store (useSyncExternalStore) backed
 * by one JSON file in the app's document directory; nothing private beyond
 * notice ids is written.
 *
 * Scoped per signed-in user AND tenant, so a workspace switch or another
 * account on the same phone starts from its own state.
 */
import { File, Paths } from "expo-file-system";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { Platform } from "react-native";

import {
  initialReadScope,
  markAllNoticesRead,
  markNoticeRead,
  type NoticeReadScope,
} from "./model";

type ReadFile = { v: 1; scopes: Record<string, NoticeReadScope> };

const FILE_NAME = "hostylia-notice-reads.json";

let cache: ReadFile | null = null;
const listeners = new Set<() => void>();

function isScope(value: unknown): value is NoticeReadScope {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.baseline === "string" && Array.isArray(v.read) && v.read.every((id) => typeof id === "string");
}

function fileHandle(): File | null {
  if (Platform.OS === "web") return null;
  try {
    return new File(Paths.document, FILE_NAME);
  } catch {
    return null;
  }
}

function load(): ReadFile {
  if (cache) return cache;
  const empty: ReadFile = { v: 1, scopes: {} };
  const file = fileHandle();
  try {
    if (file?.exists) {
      const parsed: unknown = JSON.parse(file.textSync());
      if (typeof parsed === "object" && parsed !== null && "scopes" in parsed) {
        const raw = (parsed as { scopes: unknown }).scopes;
        if (typeof raw === "object" && raw !== null) {
          const scopes: Record<string, NoticeReadScope> = {};
          for (const [key, value] of Object.entries(raw)) {
            if (isScope(value)) scopes[key] = { baseline: value.baseline, read: [...value.read] };
          }
          cache = { v: 1, scopes };
          return cache;
        }
      }
    }
  } catch {
    // A corrupt or unreadable file only means notices show as new again.
  }
  cache = empty;
  return cache;
}

function persist(next: ReadFile) {
  cache = next;
  for (const listener of listeners) listener();
  const file = fileHandle();
  if (!file) return;
  try {
    if (!file.exists) file.create();
    file.write(JSON.stringify(next));
  } catch {
    // Kept in memory for this session.
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The store key for a user in a tenant, or null until both are known. */
export function noticeReadScopeKey(userId: string | null, tenantId: string | null): string | null {
  return userId && tenantId ? `${userId}:${tenantId}` : null;
}

/** First-use scopes created during render, persisted by the hook's effect (never mid-render). */
const pendingInitial = new Map<string, NoticeReadScope>();

function readScope(key: string): NoticeReadScope {
  const existing = load().scopes[key];
  if (existing) return existing;
  // First use on this device: the baseline starts a week back.
  let created = pendingInitial.get(key);
  if (!created) {
    created = initialReadScope(Date.now());
    pendingInitial.set(key, created);
  }
  return created;
}

function ensurePersisted(key: string) {
  const file = load();
  if (file.scopes[key]) return;
  const created = readScope(key);
  pendingInitial.delete(key);
  persist({ v: 1, scopes: { ...file.scopes, [key]: created } });
}

/**
 * The read state for `scopeKey` plus its two actions. Every mounted user of
 * the same scope re-renders when one of them marks a notice read.
 */
export function useNoticeReadState(scopeKey: string | null) {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => (scopeKey ? (load().scopes[scopeKey] ?? null) : null),
    () => null,
  );
  const scope = snapshot ?? (scopeKey ? readScope(scopeKey) : null);

  useEffect(() => {
    if (scopeKey) ensurePersisted(scopeKey);
  }, [scopeKey]);

  const markRead = useCallback(
    (noticeId: string) => {
      if (!scopeKey) return;
      const current = readScope(scopeKey);
      const next = markNoticeRead(current, noticeId);
      if (next === current) return;
      pendingInitial.delete(scopeKey);
      persist({ v: 1, scopes: { ...load().scopes, [scopeKey]: next } });
    },
    [scopeKey],
  );

  const markAllRead = useCallback(() => {
    if (!scopeKey) return;
    pendingInitial.delete(scopeKey);
    persist({ v: 1, scopes: { ...load().scopes, [scopeKey]: markAllNoticesRead(Date.now()) } });
  }, [scopeKey]);

  return { scope, markRead, markAllRead };
}
