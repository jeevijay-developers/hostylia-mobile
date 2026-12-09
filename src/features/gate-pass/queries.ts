/**
 * Student gate-pass data (web src/components/student/gate-pass/queries.ts,
 * NewGatePassSheet, GatePassQrCard, the details page's cancel, and
 * GatePassRulesSheet's curfew read).
 *
 * Every write is one the web makes with the STUDENT's own JWT, so RLS and the
 * triggers stay the boundary (no Edge Function exists for these, and none is
 * needed):
 * - Create: web `createGatePass` inserts with the user client: status
 *   PENDING_WARDEN, no parent step, `qr_expires_at` = return time, a
 *   placeholder `qr_token_hash` (never shown). RLS `gp_student_insert`
 *   (`can_student_edit_gate_passes`: own row + `student_gate_passes_edit` +
 *   KYC verified).
 * - QR: web `reissueGatePassQrToken` rotates `qr_token_hash` for an
 *   APPROVED / ACTIVE pass. Only the SHA-256 is stored; the token lives in
 *   memory for the QR payload `{"id","t"}` that the gate scan (web
 *   scanGatePass / B3 `gate-scan`) hashes and compares. Here the status
 *   check and the update are one statement (`.in("status", …)`).
 *   GPM1 (web 20261209090300): `fn_issue_gate_pass_codes` instead, which
 *   also issues the pass's 8-character manual code (shown under the QR for
 *   manual verification at the gate) and stores both hashes in one update.
 *   The token-only update stays as the fallback; once GPM1 is live a
 *   token-only update clears the stored code (DB trigger), so a code shown on
 *   another device never outlives the QR it was issued with.
 * - Cancel: `status = CANCELLED` while PENDING_* / APPROVED (RLS
 *   gp_student_cancel + fn_gate_passes_guard_self_update).
 *
 * Keys: `[tenantId, studentId, "gate-passes", …]` (list, detail, approvals)
 * and `[tenantId, studentId, "gate-pass-qr", passId]`. Realtime and
 * invalidations touch only "gate-passes"; the QR is never refetched by them
 * (a refetch would rotate the code the student may be showing at the gate).
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRandomBytes } from "expo-crypto";
import { useEffect, useId } from "react";

import { nextChannelSuffix, useRealtimeGate } from "@/lib/app-active";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { isNotDeployedError, issueGatePassCodes, PendingRpcError } from "@/lib/db.pending";
import { sha256Hex } from "@/lib/sha256";
import { useActiveTenantId } from "@/lib/student-queries";
import { DEFAULT_PROPERTY_TZ, isValidTimeZone } from "@/lib/property-time";
import { supabase } from "@/lib/supabase";
import type { GatePassRequest } from "@/schemas/gate-pass";

import {
  CANCELLABLE_STATUSES,
  DEFAULT_CURFEW,
  MY_PASSES_LIMIT,
  STUDENT_PASS_COLUMNS,
  readCurfewTime,
  type GatePassApproval,
  type StudentPass,
} from "./model";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidPassId(passId: string | null | undefined): passId is string {
  return typeof passId === "string" && UUID_RE.test(passId);
}

export const gatePassKeys = {
  all: (tenantId: string | null, studentId: string | null | undefined) =>
    [tenantId, studentId ?? null, "gate-passes"] as const,
  list: (tenantId: string | null, studentId: string | null | undefined) =>
    [tenantId, studentId ?? null, "gate-passes", "list"] as const,
  detail: (tenantId: string | null, studentId: string | null | undefined, passId: string) =>
    [tenantId, studentId ?? null, "gate-passes", "detail", passId] as const,
  approvals: (tenantId: string | null, studentId: string | null | undefined, passId: string) =>
    [tenantId, studentId ?? null, "gate-passes", "approvals", passId] as const,
  qr: (tenantId: string | null, studentId: string | null | undefined, passId: string) =>
    [tenantId, studentId ?? null, "gate-pass-qr", passId] as const,
  settings: (tenantId: string | null, propertyId: string | null | undefined) =>
    [tenantId, propertyId ?? null, "gate-pass-settings"] as const,
};

/** Every student gate-pass read (list, detail, approvals), never the QR. */
export function isGatePassQueryKey(queryKey: readonly unknown[]): boolean {
  return queryKey[2] === "gate-passes";
}

/** Cryptographically random hex (web randomHex uses crypto.getRandomValues). */
function randomHex(bytes = 24): string {
  return Array.from(getRandomBytes(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The student's latest passes (web useMyGatePasses: same select scope, order and limit). */
export function useMyGatePasses(studentId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: gatePassKeys.list(tenantId, studentId),
    enabled: !!studentId,
    queryFn: async (): Promise<StudentPass[]> => {
      if (!studentId) return [];
      const { data, error } = await supabase
        .from("gate_passes")
        .select(STUDENT_PASS_COLUMNS)
        .eq("student_id", studentId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(MY_PASSES_LIMIT);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

/**
 * One pass for the detail screen. RLS returns no row for a pass that is not
 * the student's own: `null` = "not found".
 */
export function useMyGatePass(studentId: string | null | undefined, passId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  const isValid = isValidPassId(passId);
  return useQuery({
    queryKey: gatePassKeys.detail(tenantId, studentId, isValid ? passId : ""),
    enabled: !!studentId && isValid,
    queryFn: async (): Promise<StudentPass | null> => {
      if (!studentId || !isValidPassId(passId)) return null;
      const { data, error } = await supabase
        .from("gate_passes")
        .select(STUDENT_PASS_COLUMNS)
        .eq("id", passId)
        .eq("student_id", studentId)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

/** Approval / rejection history (RLS gpa_read_scoped); web loads it only for a REJECTED pass. */
export function useGatePassApprovals(
  studentId: string | null | undefined,
  passId: string | null | undefined,
  enabled: boolean,
) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: gatePassKeys.approvals(tenantId, studentId, passId ?? ""),
    enabled: enabled && isValidPassId(passId),
    queryFn: async (): Promise<GatePassApproval[]> => {
      if (!isValidPassId(passId)) return [];
      const { data, error } = await supabase
        .from("gate_pass_approvals")
        .select("id, approver_type, decision, reason, created_at")
        .eq("gate_pass_id", passId)
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

/**
 * Live status: any change to the student's passes (warden decision, gate
 * scan, auto-expiry, a cancel on another device) refetches the pass reads.
 * `gate_passes` is in the supabase_realtime publication; RLS filters rows.
 */
export function useGatePassesRealtime(studentId: string | null | undefined) {
  const qc = useQueryClient();
  const instanceId = useId();
  // Closed in the background; resuming refetches what it may have missed.
  const isActive = useRealtimeGate(() => {
    void qc.invalidateQueries({ predicate: (q) => isGatePassQueryKey(q.queryKey) });
  });
  useEffect(() => {
    if (!studentId || !isActive) return;
    const channel = supabase
      .channel(`student-gate-passes-${studentId}-${instanceId}-${nextChannelSuffix()}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "gate_passes", filter: `student_id=eq.${studentId}` },
        () => {
          void qc.invalidateQueries({ predicate: (q) => isGatePassQueryKey(q.queryKey) });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [instanceId, isActive, qc, studentId]);
}

export type GatePassWriteErrorCode = "forbidden" | "returnBeforeLeave" | "notCancellable" | "notScannable";

/** A write the app can explain; anything else shows the server message. */
export class GatePassWriteError extends Error {
  readonly code: GatePassWriteErrorCode;
  constructor(code: GatePassWriteErrorCode, message: string) {
    super(message);
    this.name = "GatePassWriteError";
    this.code = code;
  }
}

function toWriteError(error: { code?: string; message: string }): Error {
  // 42501: RLS (module switched to read-only, or KYC no longer verified).
  if (error.code === "42501") return new GatePassWriteError("forbidden", error.message);
  // 23514 gp_expected_after_out.
  if (error.code === "23514" && error.message.includes("gp_expected_after_out")) {
    return new GatePassWriteError("returnBeforeLeave", error.message);
  }
  return new Error(error.message);
}

export function useCreateGatePass(student: { id: string; tenant_id: string; property_id: string }) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: GatePassRequest): Promise<StudentPass> => {
      const { data: auth } = await supabase.auth.getUser();
      // A pass starts PENDING_WARDEN: not scannable, so this placeholder hash
      // is never shown; the detail screen issues the real token once approved.
      const hash = sha256Hex(randomHex(24));
      const destination = input.destination.trim();
      const { data, error } = await supabase
        .from("gate_passes")
        .insert({
          tenant_id: student.tenant_id,
          property_id: student.property_id,
          student_id: student.id,
          pass_number: "",
          reason: input.reason.trim(),
          destination: destination || null,
          out_at: input.outAt.toISOString(),
          expected_in_at: input.inAt.toISOString(),
          status: "PENDING_WARDEN",
          requires_parent_approval: false,
          qr_token_hash: hash,
          qr_expires_at: input.inAt.toISOString(),
          created_by: auth.user?.id ?? null,
        })
        .select(STUDENT_PASS_COLUMNS)
        .single();
      if (error) throw toWriteError(error);
      return data;
    },
    onSettled: () => {
      void qc.invalidateQueries({ predicate: (q) => isGatePassQueryKey(q.queryKey) });
    },
  });
}

export function useCancelGatePass(studentId: string | null | undefined) {
  const qc = useQueryClient();
  const tenantId = useActiveTenantId();
  return useMutation({
    mutationFn: async (passId: string): Promise<StudentPass> => {
      // The status filter guards against a pass that moved on (e.g. scanned
      // out) since the screen loaded.
      const { data, error } = await supabase
        .from("gate_passes")
        .update({ status: "CANCELLED" })
        .eq("id", passId)
        .in("status", [...CANCELLABLE_STATUSES])
        .select(STUDENT_PASS_COLUMNS);
      if (error) throw toWriteError(error);
      const updated = data?.[0];
      if (!updated) throw new GatePassWriteError("notCancellable", "This pass can no longer be cancelled.");
      return updated;
    },
    onSuccess: (updated) => {
      // Write the cancelled row first so the QR and Cancel unmount in this
      // render, then drop the cached QR (web order).
      qc.setQueryData(gatePassKeys.detail(tenantId, studentId, updated.id), updated);
      qc.removeQueries({ queryKey: gatePassKeys.qr(tenantId, studentId, updated.id) });
    },
    onSettled: () => {
      void qc.invalidateQueries({ predicate: (q) => isGatePassQueryKey(q.queryKey) });
    },
  });
}

/**
 * The QR for an APPROVED / ACTIVE pass. Issuing ROTATES the stored hash, so
 * any QR shown earlier (another device, a screenshot) stops working.
 * Web issues once per page load; here once while any screen shows the QR:
 * `gcTime: 0` drops the token when the last QR view unmounts, so opening the
 * pass again issues a fresh one, and the list card and the detail screen
 * share one token while both are mounted. `refresh()` issues a new one on
 * demand. Mount only when the student can write (it is an update).
 */
export function usePassQr(studentId: string | null | undefined, passId: string, enabled: boolean) {
  const tenantId = useActiveTenantId();
  const qc = useQueryClient();
  const key = gatePassKeys.qr(tenantId, studentId, passId);
  // Wait for the capability read so a QR is issued once, on the right path.
  const gpm1 = useBackendCapability("GPM1");
  const q = useQuery({
    queryKey: key,
    enabled: enabled && isValidPassId(passId) && gpm1.status !== "loading",
    staleTime: Infinity,
    gcTime: 0,
    retry: 1,
    queryFn: async (): Promise<{ qrPayload: string; issuedAt: number; manualCode: string | null }> => {
      const token = randomHex(24);
      const hash = sha256Hex(token);
      const qrPayload = JSON.stringify({ id: passId, t: token });
      if (gpm1.status === "available") {
        try {
          const issued = await issueGatePassCodes(passId, hash);
          return { qrPayload, issuedAt: Date.now(), manualCode: issued.manualCode };
        } catch (e) {
          if (e instanceof PendingRpcError) {
            if (e.hint === "GATE_PASS_NOT_SCANNABLE" || e.hint === "GATE_PASS_NOT_FOUND") {
              void qc.invalidateQueries({ predicate: (query) => isGatePassQueryKey(query.queryKey) });
              throw new GatePassWriteError("notScannable", e.message);
            }
            if (e.hint === "GATE_FORBIDDEN" || e.code === "42501") throw new GatePassWriteError("forbidden", e.message);
            throw new Error(e.message);
          }
          if (!isNotDeployedError(e)) throw e;
          // Stale capability (RPC not deployed after all): the token-only update below.
        }
      }
      const { data, error } = await supabase
        .from("gate_passes")
        .update({ qr_token_hash: hash })
        .eq("id", passId)
        .in("status", ["APPROVED", "ACTIVE"])
        .select("id");
      if (error) throw toWriteError(error);
      if (!data || data.length === 0) {
        // The pass moved on (cancelled, returned, expired): refresh its status.
        void qc.invalidateQueries({ predicate: (query) => isGatePassQueryKey(query.queryKey) });
        throw new GatePassWriteError("notScannable", "This pass can no longer be scanned.");
      }
      return { qrPayload, issuedAt: Date.now(), manualCode: null };
    },
  });
  return { ...q, refresh: () => void q.refetch() };
}

export interface PropertyGateSettings {
  /** Property timezone (Asia/Kolkata when unset or invalid). */
  tz: string;
  /** "HH:MM" from properties.settings.curfew_time, or the 21:00 default. */
  curfew: string;
  isDefaultCurfew: boolean;
}

/**
 * The student's property timezone and curfew (web usePropertyCurfew; RLS
 * properties_select_student). Shown in the rules and used to display pass
 * times on the property's clock.
 */
export function usePropertyGateSettings(propertyId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  return useQuery({
    queryKey: gatePassKeys.settings(tenantId, propertyId),
    enabled: !!propertyId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<PropertyGateSettings> => {
      if (!propertyId) return { tz: DEFAULT_PROPERTY_TZ, curfew: DEFAULT_CURFEW, isDefaultCurfew: true };
      const { data, error } = await supabase
        .from("properties")
        .select("settings, timezone")
        .eq("id", propertyId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      const stored = readCurfewTime(data?.settings);
      const valid = stored && /^([01]\d|2[0-3]):([0-5]\d)/.test(stored.trim()) ? stored.trim().slice(0, 5) : null;
      const tz = data?.timezone?.trim();
      return {
        tz: isValidTimeZone(tz) ? tz : DEFAULT_PROPERTY_TZ,
        curfew: valid ?? DEFAULT_CURFEW,
        isDefaultCurfew: !valid,
      };
    },
  });
}
