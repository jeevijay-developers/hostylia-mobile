/**
 * Which v2 backend items are live (V2-BACKEND-CONTRACT §0.6 / §5.1).
 *
 * Every v2 migration ends with `insert into backend_capabilities(key)`, so the
 * table is the one place mobile can ask "is B9 deployed?" before acting —
 * needed for items whose fallback must be chosen BEFORE a side effect (e.g.
 * B9: a rejected KYC re-upload must not upload a file it cannot register).
 *
 * - Read with whatever session exists (the table is readable by anon and
 *   authenticated), cached for the app session (`staleTime: Infinity`).
 * - A missing table (`PGRST205`, or `42P01` from older PostgREST) means B0 is
 *   not deployed: the set is empty, so every item counts as not deployed.
 * - Any other read error is surfaced (`isError`); callers treat the item as
 *   unavailable and may retry.
 *
 * Callable items (RPCs, Edge Functions) still detect "not deployed" at call
 * time (`NotDeployedError` in db.pending.ts); this table is the up-front check.
 */
import { useQuery } from "@tanstack/react-query";

import { supabase } from "./supabase";

/** Item keys written by the v2 migrations (contract §0.1). */
export type BackendCapabilityKey =
  | "B0"
  | "S4"
  | "B1"
  | "B2"
  | "B3"
  | "B5"
  | "B7"
  | "B8"
  | "B9"
  | "B10"
  | "B11"
  | "B12"
  | "B13"
  | "B14"
  | "B15"
  | "B16"
  | "B18"
  | "B20"
  | "B21"
  | "B22"
  | "B23"
  | "B24"
  | "B25"
  /** Notifications inbox over the private Broadcast topic `user:<uid>` (web 20261208093000). */
  | "RT1"
  /**
   * Complaints are immutable once raised and the database sets the priority
   * from the description (web 20261209090000). The app never edits a
   * complaint's content or sends a priority whether or not this is deployed;
   * the key only picks the "priority is set from your description" wording.
   */
  | "CMP1"
  /**
   * Gate pass manual code (web 20261209090300): issuing a QR also issues an
   * 8-character code (fn_issue_gate_pass_codes) and staff can check a pass by
   * pass number + code (gate-scan `{pass_number, code}` body).
   */
  | "GPM1";

export type CapabilityStatus = "loading" | "available" | "unavailable";

const CAPABILITIES_KEY = ["backend-capabilities"] as const;

function isMissingTable(code: string | undefined): boolean {
  return code === "PGRST205" || code === "42P01";
}

/** Reads the deployed capability keys. Empty when B0 itself is not deployed. */
export async function fetchBackendCapabilities(): Promise<ReadonlySet<string>> {
  // `backend_capabilities` is not in db.types.ts until types are regenerated after B0.
  const { data, error } = await supabase
    .from("backend_capabilities" as never)
    .select("key");
  if (error) {
    if (isMissingTable(error.code)) return new Set();
    throw new Error(error.message);
  }
  const rows: unknown = data;
  const keys = new Set<string>();
  if (Array.isArray(rows)) {
    for (const row of rows) {
      if (typeof row === "object" && row !== null && "key" in row && typeof row.key === "string") {
        keys.add(row.key);
      }
    }
  }
  return keys;
}

/** The deployed capability set, cached for the session. */
export function useBackendCapabilities() {
  return useQuery({
    queryKey: CAPABILITIES_KEY,
    queryFn: fetchBackendCapabilities,
    staleTime: Number.POSITIVE_INFINITY,
    gcTime: Number.POSITIVE_INFINITY,
    retry: 1,
  });
}

/**
 * `available` / `unavailable` for one item; `loading` until the first read.
 * A failed read counts as `unavailable` (the safe fallback), with `refetch`
 * to try again.
 */
export function useBackendCapability(key: BackendCapabilityKey): {
  status: CapabilityStatus;
  refetch: () => void;
} {
  const q = useBackendCapabilities();
  const status: CapabilityStatus = q.isLoading
    ? "loading"
    : q.data?.has(key)
      ? "available"
      : "unavailable";
  return { status, refetch: () => void q.refetch() };
}
