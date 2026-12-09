/**
 * Student gate-pass request: the one schema for the mobile apply form
 * (mirrors web `createPassSchema` in operations.functions.ts: reason 3–200,
 * destination ≤ 200) plus the time rules the form enforces before insert:
 * the return time must be after the leave time. Messages are i18n keys.
 */
import { z } from "zod";

export const gatePassRequestSchema = z
  .object({
    reason: z
      .string()
      .trim()
      .min(3, "gatePass.form.errors.reasonShort")
      .max(200, "gatePass.form.errors.reasonLong"),
    destination: z.string().trim().max(200, "gatePass.form.errors.destinationLong"),
    outAt: z.date(),
    inAt: z.date(),
  })
  .refine((v) => v.inAt.getTime() > v.outAt.getTime(), {
    path: ["inAt"],
    message: "gatePass.form.errors.returnBeforeLeave",
  });

export type GatePassRequest = z.infer<typeof gatePassRequestSchema>;

export type GatePassField = "reason" | "destination" | "outAt" | "inAt";

/** First i18n message key per field, for inline errors. */
export function gatePassFieldErrors(
  error: z.ZodError<GatePassRequest>,
): Partial<Record<GatePassField, string>> {
  const out: Partial<Record<GatePassField, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (
      (field === "reason" || field === "destination" || field === "outAt" || field === "inAt") &&
      out[field] === undefined
    ) {
      out[field] = issue.message;
    }
  }
  return out;
}

// ─── Staff decision (web decisionSchema / B2 fn_decide_gate_pass) ───────────

/** B2: `p_reason` is at most 300 characters (GATE_REASON_TOO_LONG). */
export const GATE_DECISION_REASON_MAX = 300;

/**
 * A warden / admin decision. B2 (amended during implementation) requires a
 * reason to REJECT (GATE_REASON_REQUIRED); the reason is trimmed and an
 * empty one becomes null. Approve takes no reason.
 */
export const gatePassDecisionSchema = z
  .object({
    decision: z.enum(["APPROVED", "REJECTED"]),
    reason: z.string().trim().max(GATE_DECISION_REASON_MAX, "staffGate.errors.reasonTooLong"),
  })
  .refine((v) => v.decision === "APPROVED" || v.reason.length > 0, {
    path: ["reason"],
    message: "staffGate.errors.reasonRequired",
  })
  .transform((v) => ({
    decision: v.decision,
    reason: v.decision === "REJECTED" && v.reason.length > 0 ? v.reason : null,
  }));

export type GatePassDecision = z.output<typeof gatePassDecisionSchema>;

// ─── Gate scan (web scanSchema / B3 gate-scan request) ──────────────────────

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** B3 request: a pass uuid and the QR token (8–200 characters). */
export const gateScanSchema = z.object({
  passId: z.string().trim().regex(UUID_RE, "staffGate.errors.passIdInvalid"),
  token: z.string().trim().min(8, "staffGate.errors.tokenInvalid").max(200, "staffGate.errors.tokenInvalid"),
  direction: z.enum(["IN", "OUT"]),
});

export type GateScanInput = z.output<typeof gateScanSchema>;

// ─── Manual code (GPM1, web 20261209090300_gate_pass_manual_code.sql) ───────

/**
 * The 8-character Crockford base32 manual code issued with each QR (no I, L,
 * O, U), shown as XXXX-XXXX. Same normalisation as the server
 * (fn_scan_gate_pass_by_code) and web src/schemas/gate-pass.ts: upper-case,
 * dashes / spaces dropped, O -> 0, I / L -> 1.
 */
export const MANUAL_CODE_PATTERN = /^[0-9A-HJKMNP-TV-Z]{8}$/;

export function normalizeManualCode(input: string): string {
  return input.toUpperCase().replace(/[\s-]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
}

/** XXXX-XXXX for display; anything that is not a full code is returned normalised. */
export function formatManualCode(input: string): string {
  const code = normalizeManualCode(input);
  return code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
}

/** Manual entry by pass number (GP-YYMM-NNNNN, case-insensitive) + manual code. */
export const gateCodeScanSchema = z.object({
  passNumber: z
    .string()
    .trim()
    .min(1, "staffGate.errors.passNumberInvalid")
    .max(40, "staffGate.errors.passNumberInvalid")
    .transform((v) => v.toUpperCase()),
  code: z
    .string()
    .max(20, "staffGate.errors.manualCodeInvalid")
    .transform(normalizeManualCode)
    .refine((v) => MANUAL_CODE_PATTERN.test(v), "staffGate.errors.manualCodeInvalid"),
  direction: z.enum(["IN", "OUT"]),
});

export type GateCodeScanInput = z.output<typeof gateCodeScanSchema>;
