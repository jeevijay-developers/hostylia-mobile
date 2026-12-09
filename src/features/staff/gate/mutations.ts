/**
 * Staff Gate writes, with the staff member's own JWT (RLS and triggers stay
 * the boundary). Nothing is optimistic; every write refreshes the domains it
 * touches.
 *
 * - Decide a pass: B2 `fn_decide_gate_pass` when deployed (row lock, approval
 *   row and approval SMS server-side). Otherwise the contract §5.2 fallback:
 *   `update gate_passes … where status in (PENDING_WARDEN, PENDING_PARENT,
 *   DRAFT)` (gp_warden_update / gp_admin_all), then the `gate_pass_approvals`
 *   row (gpa_insert_by_actor) with the caller's role. No SMS on the fallback.
 * - Scan a pass: B3 `gate-scan` when deployed (hash compare, expiry for OUT
 *   only, state rules and the late-entry SMS server-side, idempotent on a
 *   UUID per scan intent). Otherwise the §5.2 fallback: the same rules on the
 *   client (sha256 of the token, OUT needs APPROVED and an unexpired window,
 *   IN needs ACTIVE), a `gate_events` insert keyed `gp:{id}:{dir}:{minute}`
 *   (web) and the pass status update. No late SMS on the fallback. A pass of
 *   another property than the one in scope is refused before anything is sent.
 * - Manual entry by pass number + manual code (GPM1): fn_scan_gate_pass_by_code
 *   (the code is checked against its keyed hash in the database, wrong codes
 *   are rate limited there), through `gate-scan` (adds the late SMS) or, when
 *   gate-scan is absent / predates GPM1, the same RPC directly. The app never
 *   verifies a code itself, so without GPM1 the sheet keeps the Pass ID +
 *   token form.
 * - Visitor check IN / OUT: web checkVisitor (a MANUAL gate event keyed
 *   `vis:{id}:{dir}:{minute}`, then the visitor status), refusing a move the
 *   web dialog would not offer (IN while inside or checked out, OUT unless inside).
 * - Register a visitor: web createVisitor (tenant / property from the host
 *   student, status left to its REQUESTED default, created_by = caller).
 * In-app notifications for scans and visitor movements come from the B1
 * trigger once deployed; the app never dispatches notifications itself.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import * as Crypto from "expo-crypto";

import { useBackendCapability } from "@/lib/backend-capabilities";
import {
  EdgeFunctionError,
  gateScan,
  gateScanByCode,
  isNotDeployedError,
  PendingRpcError,
  rpcDecideGatePass,
  rpcScanGatePassByCode,
  type GateScanResult,
} from "@/lib/db.pending";
import { supabase, type TablesUpdate } from "@/lib/supabase";
import { gateCodeScanSchema, gatePassDecisionSchema, gateScanSchema } from "@/schemas/gate-pass";
import type { VisitorRegisterValues } from "@/schemas/visitor";

import { invalidateStaffDomains } from "../keys";
import type { StaffRole } from "../staff-scope";
import {
  canCheckInVisitor,
  canCheckOutVisitor,
  decisionErrorKey,
  DECIDABLE_PASS_STATUSES,
  isDecidablePass,
  KNOWN_SCAN_CODES,
  type ScanFailureCode,
} from "./model";

/** A write the app explains with a translated message (`key`). */
export class GateActionError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "GateActionError";
    this.key = key;
  }
}

/** A scan that did not go through; `code` picks the result card. */
export class GateScanError extends Error {
  readonly code: ScanFailureCode;
  constructor(code: ScanFailureCode, cause?: string) {
    super(cause ?? code);
    this.name = "GateScanError";
    this.code = code;
  }
}

export function gateActionErrorKey(e: unknown, fallback: string): string {
  return e instanceof GateActionError ? e.key : fallback;
}

export function gateScanErrorCode(e: unknown): ScanFailureCode {
  return e instanceof GateScanError ? e.code : "UNKNOWN";
}

async function requireUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) throw new GateActionError("staffGate.errors.session");
  return userId;
}

function minuteBucket(): number {
  return Math.floor(Date.now() / 60_000);
}

function isNetworkMessage(message: string | undefined): boolean {
  return !!message && /network request failed|failed to fetch|network error|timed? ?out/i.test(message);
}

// ─── Decide (B2 / fallback) ─────────────────────────────────────────────────

export interface DecideInput {
  passId: string;
  decision: "APPROVED" | "REJECTED";
  reason: string;
}

async function decideDirect(role: StaffRole, passId: string, decision: "APPROVED" | "REJECTED", reason: string | null) {
  const userId = await requireUserId();
  const patch: TablesUpdate<"gate_passes"> =
    decision === "APPROVED"
      ? { status: "APPROVED", warden_approved_by: userId, warden_approved_at: new Date().toISOString() }
      : { status: "REJECTED", decision_reason: reason };
  const { data, error } = await supabase
    .from("gate_passes")
    .update(patch)
    .eq("id", passId)
    .is("deleted_at", null)
    .in("status", [...DECIDABLE_PASS_STATUSES])
    .select("id, tenant_id, property_id")
    .maybeSingle();
  if (error) {
    throw new GateActionError(error.code === "42501" ? "staffGate.errors.forbidden" : "staffGate.errors.decideFailed", error.message);
  }
  if (!data) {
    // 0 rows: already decided (same decision = idempotent retry), no longer pending, or not allowed (RLS / block).
    const { data: now } = await supabase.from("gate_passes").select("status").eq("id", passId).is("deleted_at", null).maybeSingle();
    if (!now) throw new GateActionError("staffGate.errors.notFound");
    if (now.status === decision) return;
    if (!isDecidablePass(now.status)) throw new GateActionError("staffGate.errors.notPending");
    throw new GateActionError("staffGate.errors.forbidden");
  }
  // History row (web writes it after the update and ignores a failure: the decision stands).
  await supabase.from("gate_pass_approvals").insert({
    tenant_id: data.tenant_id,
    property_id: data.property_id,
    gate_pass_id: data.id,
    approver_type: role === "HOSTEL_ADMIN" ? "HOSTEL_ADMIN" : "WARDEN",
    approver_user_id: userId,
    decision,
    reason,
  });
}

/** Approve / reject one pass. A reject needs a reason (B2, max 300 characters). */
export function useDecideGatePass(role: StaffRole) {
  const qc = useQueryClient();
  const b2 = useBackendCapability("B2");
  const useRpc = b2.status === "available";
  return useMutation<void, Error, DecideInput>({
    mutationFn: async ({ passId, decision, reason }) => {
      const parsed = gatePassDecisionSchema.safeParse({ decision, reason });
      if (!parsed.success) {
        throw new GateActionError(parsed.error.issues[0]?.message ?? "staffGate.errors.reasonRequired");
      }
      if (useRpc) {
        try {
          await rpcDecideGatePass(passId, parsed.data.decision, parsed.data.reason);
          return;
        } catch (e) {
          if (e instanceof PendingRpcError) throw new GateActionError(decisionErrorKey(e.hint), e.message);
          if (!isNotDeployedError(e)) throw new GateActionError("staffGate.errors.decideFailed", e instanceof Error ? e.message : undefined);
          // Not deployed after all (stale capability): the direct write is allowed (contract §5.2 B2).
        }
      }
      await decideDirect(role, passId, parsed.data.decision, parsed.data.reason);
    },
    onSettled: () => invalidateStaffDomains(qc, ["gate-passes", "out-pass"]),
  });
}

// ─── Scan (B3 / fallback) ───────────────────────────────────────────────────

interface ScanIntent {
  direction: "IN" | "OUT";
  /** One UUID per scan intent, reused for every retry of it (contract §0.5). */
  idempotencyKey: string;
  /**
   * True when this intent is re-sent after a transport failure (scan-runner).
   * The direct fallback keys events by minute (web), so a retry in a later
   * minute uses it to recognise its own earlier, already-recorded event.
   */
  isRetry?: boolean;
}

/** A QR scan (pass id + token; B3 or the direct fallback). */
export type QrScanInput = ScanIntent & { passId: string; token: string };
/** A GPM1 manual entry (pass number + manual code; gate-scan only). */
export type CodeScanInput = ScanIntent & { passNumber: string; code: string };
export type ScanInput = QrScanInput | CodeScanInput;

export interface ScanOutcome extends GateScanResult {
  /** True when the direct fallback recorded it (no guardian late SMS). */
  isFallback: boolean;
}

function toScanCode(code: string | null | undefined): ScanFailureCode {
  if (code === "VALIDATION_FAILED") return "NOT_A_PASS";
  const known = KNOWN_SCAN_CODES.find((c) => c === code);
  return known ?? "UNKNOWN";
}

async function sha256Hex(input: string): Promise<string> {
  return Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, input);
}

/** Refuses a pass of another property than the one in scope (when the caller can read it). */
async function assertPassProperty(passId: string, propertyId: string): Promise<void> {
  const { data } = await supabase.from("gate_passes").select("property_id").eq("id", passId).maybeSingle();
  if (data && data.property_id !== propertyId) throw new GateScanError("WRONG_PROPERTY");
}

/**
 * Manual entry: refuses a pass number that the caller can read only in another
 * property than the one in scope (RLS read; nothing visible = let the server
 * answer with its generic "pass not found or code invalid").
 */
async function assertPassNumberProperty(passNumber: string, propertyId: string): Promise<void> {
  const { data } = await supabase
    .from("gate_passes")
    .select("property_id")
    .eq("pass_number", passNumber)
    .is("deleted_at", null)
    .limit(10);
  if (data && data.length > 0 && !data.some((r) => r.property_id === propertyId)) {
    throw new GateScanError("WRONG_PROPERTY");
  }
}

/**
 * The RPC directly (caller's JWT), for when gate-scan cannot take a code: not
 * deployed, or an older deployment (the window between `db push` and the
 * function redeploy). Same RPC, scope and failure counter; no guardian SMS,
 * so it reports `isFallback`.
 */
async function scanByCodeDirect(input: CodeScanInput): Promise<ScanOutcome> {
  try {
    const result = await rpcScanGatePassByCode(input);
    return { ...result, isFallback: true };
  } catch (e) {
    if (isNotDeployedError(e)) throw new GateScanError("MANUAL_CODE_UNAVAILABLE");
    if (e instanceof PendingRpcError) throw new GateScanError(toScanCode(e.hint), e.message);
    throw new GateScanError(e instanceof Error && isNetworkMessage(e.message) ? "NETWORK" : "UNKNOWN");
  }
}

async function scanByCode(propertyId: string, input: CodeScanInput): Promise<ScanOutcome> {
  await assertPassNumberProperty(input.passNumber, propertyId);
  try {
    const result = await gateScanByCode(input);
    return { ...result, isFallback: false };
  } catch (e) {
    if (e instanceof EdgeFunctionError) {
      // VALIDATION_FAILED: a gate-scan deployment that predates GPM1 (the input was validated here).
      // Same idempotency key, so a scan gate-scan did record is replayed, not repeated.
      if (e.code === "VALIDATION_FAILED") return scanByCodeDirect(input);
      if (e.code === "NOT_AVAILABLE") throw new GateScanError("MANUAL_CODE_UNAVAILABLE", e.message);
      const code = toScanCode(e.code);
      throw new GateScanError(code === "UNKNOWN" && e.status === null ? "NETWORK" : code, e.message);
    }
    if (isNotDeployedError(e)) return scanByCodeDirect(input);
    throw new GateScanError(e instanceof Error && isNetworkMessage(e.message) ? "NETWORK" : "UNKNOWN");
  }
}

async function scanDirect(propertyId: string, input: QrScanInput): Promise<ScanOutcome> {
  const userId = await requireUserId().catch(() => {
    throw new GateScanError("UNKNOWN", "session");
  });
  const { data: gp, error: gpError } = await supabase
    .from("gate_passes")
    .select("id, tenant_id, property_id, block_id, student_id, pass_number, status, qr_token_hash, qr_expires_at, expected_in_at, students(full_name)")
    .eq("id", input.passId)
    .is("deleted_at", null)
    .maybeSingle();
  if (gpError) throw new GateScanError(isNetworkMessage(gpError.message) ? "NETWORK" : "UNKNOWN", gpError.message);
  if (!gp) throw new GateScanError("GATE_PASS_NOT_FOUND");
  if (gp.property_id !== propertyId) throw new GateScanError("WRONG_PROPERTY");
  if (!gp.qr_token_hash) throw new GateScanError("GATE_PASS_NO_QR");
  // B3 step 7: expiry blocks leaving only; a NULL qr_expires_at falls back to expected_in_at.
  const limit = new Date(gp.qr_expires_at ?? gp.expected_in_at).getTime();
  if (input.direction === "OUT" && limit < Date.now()) throw new GateScanError("GATE_PASS_QR_EXPIRED");
  if ((await sha256Hex(input.token)).toLowerCase() !== gp.qr_token_hash.toLowerCase()) {
    throw new GateScanError("GATE_PASS_TOKEN_INVALID");
  }

  const idem = `gp:${gp.id}:${input.direction}:${minuteBucket()}`;
  const from = input.direction === "OUT" ? "APPROVED" : "ACTIVE";
  const target = input.direction === "OUT" ? "ACTIVE" : "COMPLETED";

  // Moves the pass after its event; guarded on the state read above so a
  // concurrent scan never moves it twice.
  const movePass = async (at: string = new Date().toISOString()): Promise<void> => {
    const passPatch: TablesUpdate<"gate_passes"> =
      input.direction === "OUT" ? { status: "ACTIVE", actual_out_at: at } : { status: "COMPLETED", actual_in_at: at };
    const { data: moved, error: moveError } = await supabase
      .from("gate_passes")
      .update(passPatch)
      .eq("id", gp.id)
      .eq("status", from)
      .select("id")
      .maybeSingle();
    if (moveError) throw new GateScanError(isNetworkMessage(moveError.message) ? "NETWORK" : "UNKNOWN", moveError.message);
    if (!moved) {
      const { data: current } = await supabase.from("gate_passes").select("status").eq("id", gp.id).maybeSingle();
      if (current?.status !== target) throw new GateScanError("STATUS_CHANGED");
    }
  };

  // A retry of this scan (same minute bucket, web idempotency): the event is
  // already recorded. Finish the pass move if the first attempt stopped
  // before it, and report the recorded event instead of "already out".
  const { data: prior } = await supabase
    .from("gate_events")
    .select("id, is_late, event_at")
    .eq("tenant_id", gp.tenant_id)
    .eq("idempotency_key", idem)
    .maybeSingle();
  const base = {
    gatePassId: gp.id,
    studentId: gp.student_id,
    studentName: gp.students?.full_name ?? null,
    passNumber: gp.pass_number,
    direction: input.direction,
    isFallback: true,
  };
  if (prior && (gp.status === from || gp.status === target)) {
    if (gp.status === from) await movePass(prior.event_at);
    return { ...base, gateEventId: prior.id, status: target, isLate: prior.is_late, eventAt: prior.event_at, replayed: true };
  }

  // A retry in a later minute misses the minute key above. A pass leaves once
  // and returns once, so the latest event of this pass + direction tells:
  // - pass still in `from` with an event: a half-finished scan (event written,
  //   pass move lost). Finish the move; never insert a second event.
  // - pass already in `target`, this intent is a retry, and the event is our
  //   own: the first attempt succeeded but its response was lost.
  if (gp.status === from || (gp.status === target && input.isRetry === true)) {
    const { data: earlier, error: earlierError } = await supabase
      .from("gate_events")
      .select("id, is_late, event_at, recorded_by")
      .eq("gate_pass_id", gp.id)
      .eq("direction", input.direction)
      .order("event_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (earlierError) {
      throw new GateScanError(isNetworkMessage(earlierError.message) ? "NETWORK" : "UNKNOWN", earlierError.message);
    }
    if (earlier && (gp.status === from || earlier.recorded_by === userId)) {
      if (gp.status === from) await movePass(earlier.event_at);
      return { ...base, gateEventId: earlier.id, status: target, isLate: earlier.is_late, eventAt: earlier.event_at, replayed: true };
    }
  }

  if (input.direction === "OUT") {
    if (gp.status === "ACTIVE") throw new GateScanError("GATE_PASS_ALREADY_OUT");
    if (gp.status !== "APPROVED") throw new GateScanError("GATE_PASS_NOT_APPROVED");
  } else if (gp.status !== "ACTIVE") {
    throw new GateScanError("GATE_PASS_NOT_ACTIVE");
  }

  const { data: ev, error: evError } = await supabase
    .from("gate_events")
    .insert({
      tenant_id: gp.tenant_id,
      property_id: gp.property_id,
      block_id: gp.block_id,
      student_id: gp.student_id,
      gate_pass_id: gp.id,
      direction: input.direction,
      method: "QR",
      recorded_by: userId,
      idempotency_key: idem,
    })
    .select("id, is_late, event_at")
    .single();
  if (evError) {
    if (evError.code === "23505") {
      // Recorded by a concurrent scan of the same QR within the minute: report that event.
      const { data: raced } = await supabase
        .from("gate_events")
        .select("id, is_late, event_at")
        .eq("tenant_id", gp.tenant_id)
        .eq("idempotency_key", idem)
        .maybeSingle();
      if (raced) {
        return { ...base, gateEventId: raced.id, status: target, isLate: raced.is_late, eventAt: raced.event_at, replayed: true };
      }
    }
    if (evError.code === "42501") throw new GateScanError("GATE_FORBIDDEN", evError.message);
    throw new GateScanError(isNetworkMessage(evError.message) ? "NETWORK" : "UNKNOWN", evError.message);
  }

  await movePass();
  return { ...base, gateEventId: ev.id, status: target, isLate: ev.is_late, eventAt: ev.event_at, replayed: false };
}

/** Check a pass OUT / IN at the gate for the property in scope. */
export function useScanGatePass(propertyId: string | null) {
  const qc = useQueryClient();
  const b3 = useBackendCapability("B3");
  const gpm1 = useBackendCapability("GPM1");
  const useFunction = b3.status === "available";
  const canScanByCode = useFunction && gpm1.status === "available";
  return useMutation<ScanOutcome, Error, ScanInput>({
    mutationFn: async (input) => {
      if ("passNumber" in input) {
        const byCode = gateCodeScanSchema.safeParse(input);
        if (!byCode.success) throw new GateScanError("GATE_PASS_CODE_INVALID");
        if (!propertyId) throw new GateScanError("WRONG_PROPERTY");
        if (!canScanByCode) throw new GateScanError("MANUAL_CODE_UNAVAILABLE");
        return scanByCode(propertyId, { ...input, passNumber: byCode.data.passNumber, code: byCode.data.code });
      }
      const parsed = gateScanSchema.safeParse(input);
      if (!parsed.success) throw new GateScanError("NOT_A_PASS");
      if (!propertyId) throw new GateScanError("WRONG_PROPERTY");
      const clean: QrScanInput = { ...input, passId: parsed.data.passId, token: parsed.data.token };
      if (useFunction) {
        await assertPassProperty(clean.passId, propertyId);
        try {
          const result = await gateScan(clean);
          return { ...result, isFallback: false };
        } catch (e) {
          if (e instanceof EdgeFunctionError) {
            const code = toScanCode(e.code);
            throw new GateScanError(code === "UNKNOWN" && e.status === null ? "NETWORK" : code, e.message);
          }
          if (!isNotDeployedError(e)) {
            throw new GateScanError(e instanceof Error && isNetworkMessage(e.message) ? "NETWORK" : "UNKNOWN");
          }
          // Not deployed after all (stale capability): the direct path (contract §5.2 B3).
        }
      }
      return scanDirect(propertyId, clean);
    },
    onSettled: () => invalidateStaffDomains(qc, ["gate-passes", "gate-events", "out-pass"]),
  });
}

// ─── Visitors ───────────────────────────────────────────────────────────────

export function useCheckVisitor() {
  const qc = useQueryClient();
  return useMutation<void, Error, { visitorId: string; direction: "IN" | "OUT" }>({
    mutationFn: async ({ visitorId, direction }) => {
      const userId = await requireUserId();
      const { data: v, error: readError } = await supabase
        .from("visitors")
        .select("id, tenant_id, property_id, status")
        .eq("id", visitorId)
        .is("deleted_at", null)
        .maybeSingle();
      if (readError) throw new GateActionError("staffGate.errors.visitorFailed", readError.message);
      if (!v) throw new GateActionError("staffGate.errors.visitorNotFound");
      if (direction === "IN" && !canCheckInVisitor(v.status)) throw new GateActionError("staffGate.errors.visitorAlreadyIn");
      if (direction === "OUT" && !canCheckOutVisitor(v.status)) throw new GateActionError("staffGate.errors.visitorNotInside");

      // A visitor row checks in once and out once. An event for this
      // direction while the row is still in its from-state is a half-finished
      // earlier attempt (event written, status update lost): finish it
      // without a second event, whatever minute the retry lands in.
      const { data: earlier, error: earlierError } = await supabase
        .from("gate_events")
        .select("id, event_at")
        .eq("visitor_id", v.id)
        .eq("direction", direction)
        .order("event_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (earlierError) throw new GateActionError("staffGate.errors.visitorFailed", earlierError.message);

      if (!earlier) {
        const { error } = await supabase.from("gate_events").insert({
          tenant_id: v.tenant_id,
          property_id: v.property_id,
          visitor_id: v.id,
          direction,
          method: "MANUAL",
          recorded_by: userId,
          idempotency_key: `vis:${v.id}:${direction}:${minuteBucket()}`,
        });
        // A duplicate within the minute is the same movement (web ignores it too).
        if (error && error.code !== "23505") {
          throw new GateActionError(error.code === "42501" ? "staffGate.errors.forbidden" : "staffGate.errors.visitorFailed", error.message);
        }
      }
      const at = earlier?.event_at ?? new Date().toISOString();
      const target = direction === "IN" ? "CHECKED_IN" : "CHECKED_OUT";
      // Guarded on the status read above, so a concurrent check never moves the row twice.
      const { data: moved, error: updateError } = await supabase
        .from("visitors")
        .update(direction === "IN" ? { status: "CHECKED_IN", checked_in_at: at } : { status: "CHECKED_OUT", checked_out_at: at })
        .eq("id", v.id)
        .eq("status", v.status)
        .select("id")
        .maybeSingle();
      if (updateError) throw new GateActionError("staffGate.errors.visitorFailed", updateError.message);
      if (!moved) {
        // Moved by someone else meanwhile: fine when it reached the same state.
        const { data: current } = await supabase.from("visitors").select("status").eq("id", v.id).maybeSingle();
        if (current?.status !== target) {
          throw new GateActionError(direction === "IN" ? "staffGate.errors.visitorAlreadyIn" : "staffGate.errors.visitorNotInside");
        }
      }
    },
    onSettled: () => invalidateStaffDomains(qc, ["visitors", "gate-events"]),
  });
}

export function useRegisterVisitor(propertyId: string | null) {
  const qc = useQueryClient();
  return useMutation<void, Error, VisitorRegisterValues>({
    mutationFn: async (values) => {
      const userId = await requireUserId();
      const { data: s, error: sError } = await supabase
        .from("students")
        .select("id, tenant_id, property_id")
        .eq("id", values.hostStudentId)
        .maybeSingle();
      if (sError) throw new GateActionError("staffGate.errors.registerFailed", sError.message);
      if (!s || s.property_id !== propertyId) throw new GateActionError("staffGate.register.errors.host");
      const { error } = await supabase.from("visitors").insert({
        tenant_id: s.tenant_id,
        property_id: s.property_id,
        host_student_id: s.id,
        name: values.name,
        phone: values.phone,
        purpose: values.purpose,
        expected_at: values.expectedAt ? values.expectedAt.toISOString() : null,
        created_by: userId,
      });
      if (error) {
        throw new GateActionError(error.code === "42501" ? "staffGate.errors.forbidden" : "staffGate.errors.registerFailed", error.message);
      }
    },
    onSettled: () => invalidateStaffDomains(qc, ["visitors"]),
  });
}
