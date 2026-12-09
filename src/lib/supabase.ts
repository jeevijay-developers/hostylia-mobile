import "react-native-url-polyfill/auto";
import { createClient } from "@supabase/supabase-js";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import type { Database } from "./db.types";

/** Generated row/insert/update/enum helpers, e.g. `Tables<"students">`, `Enums<"app_role">`. */
export type {
  Database,
  Enums,
  Json,
  Tables,
  TablesInsert,
  TablesUpdate,
} from "./db.types";

type PublicFunctions = Database["public"]["Functions"];
/** Args of a deployed public RPC, e.g. `RpcArgs<"fn_parent_linked_children">`. */
export type RpcArgs<T extends keyof PublicFunctions> = PublicFunctions[T]["Args"];
/** Return type of a deployed public RPC. */
export type RpcReturns<T extends keyof PublicFunctions> =
  PublicFunctions[T]["Returns"];

/**
 * SecureStore has a ~2048 byte value limit on some platforms for a single key.
 * Large JWTs are chunked across keys when needed.
 */
const CHUNK_SIZE = 1800;

async function getItem(key: string): Promise<string | null> {
  if (Platform.OS === "web") {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  }

  const single = await SecureStore.getItemAsync(key);
  if (single !== null) return single;

  const countRaw = await SecureStore.getItemAsync(`${key}.__chunks`);
  if (!countRaw) return null;
  const count = Number.parseInt(countRaw, 10);
  if (!Number.isFinite(count) || count <= 0) return null;

  const parts: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const part = await SecureStore.getItemAsync(`${key}.${i}`);
    if (part === null) return null;
    parts.push(part);
  }
  return parts.join("");
}

async function setItem(key: string, value: string): Promise<void> {
  if (Platform.OS === "web") {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      // ignore quota / private mode
    }
    return;
  }

  await deleteItem(key);

  if (value.length <= CHUNK_SIZE) {
    await SecureStore.setItemAsync(key, value);
    return;
  }

  const chunks = Math.ceil(value.length / CHUNK_SIZE);
  await SecureStore.setItemAsync(`${key}.__chunks`, String(chunks));
  for (let i = 0; i < chunks; i += 1) {
    const slice = value.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE);
    await SecureStore.setItemAsync(`${key}.${i}`, slice);
  }
}

async function deleteItem(key: string): Promise<void> {
  if (Platform.OS === "web") {
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      // ignore
    }
    return;
  }

  await SecureStore.deleteItemAsync(key);
  const countRaw = await SecureStore.getItemAsync(`${key}.__chunks`);
  if (countRaw) {
    const count = Number.parseInt(countRaw, 10);
    if (Number.isFinite(count)) {
      for (let i = 0; i < count; i += 1) {
        await SecureStore.deleteItemAsync(`${key}.${i}`);
      }
    }
    await SecureStore.deleteItemAsync(`${key}.__chunks`);
  }
}

const ExpoSecureStoreAdapter = {
  getItem,
  setItem,
  removeItem: deleteItem,
};

export const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
/** Publishable (anon) key: the `apikey` header for raw REST calls (e.g. storage uploads with progress). */
export const supabasePublishableKey =
  process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "";

if (!supabaseUrl || !supabasePublishableKey) {
  if (!__DEV__) {
    throw new Error(
      "[supabase] EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY are required in production builds.",
    );
  }
  console.warn(
    "[supabase] Missing EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Auth and data calls will fail until .env is set.",
  );
}

export const supabase = createClient<Database>(
  supabaseUrl || "https://invalid.supabase.co",
  supabasePublishableKey || "invalid-anon-key",
  {
    auth: {
      storage: ExpoSecureStoreAdapter,
      autoRefreshToken: true,
      persistSession: true,
      detectSessionInUrl: false,
    },
  },
);
