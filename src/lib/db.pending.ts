/**
 * Typed calls to backend items that are planned (docs/V2-PLAN.md §6) but NOT yet
 * in the live database, so they are absent from `db.types.ts`.
 *
 * Delete each wrapper once its backend batch is deployed and `db.types.ts` has
 * been regenerated from the live project — then call `supabase.rpc(...)` /
 * `supabase.functions.invoke(...)` directly with the generated types.
 *
 * Contract: docs/V2-BACKEND-CONTRACT.md did not exist when this file was
 * created (2026-12-07), so only the shared helpers live here. Add one typed
 * wrapper per item below as the contract lands, using `callPendingRpc` /
 * `invokePendingFunction` and a parser for the response (never trust the raw
 * payload shape).
 *
 * TODO — pending backend items (V2-PLAN §6), none present in the live DB on 2026-12-07:
 *   RPCs
 *   - B2  fn_decide_gate_pass(pass_id, decision, reason) → wrapper: rpcDecideGatePass (below)
 *   - B3  fn_scan_gate_pass(pass_id, token, direction, idempotency_key)  (called by gate-scan EF, never by the app)
 *   - B9  fn_register_kyc_document(...)       → wrapper: registerKycDocument (below)
 *   - B10 fn_discard_own_failed_complaint(complaint_id) → wrapper: discardOwnFailedComplaint (below)
 *   - B11 fn_update_student_details / fn_update_guardian_details → wrappers: updateStudentDetails, updateGuardianDetails (below)
 *   - B15 fn_parent_hostel_contacts(student_id) → wrapper: parentHostelContacts (below)
 *   - B18 fn_add_support_ticket_reply / fn_support_ticket_thread → wrappers: addSupportTicketReply, supportTicketThread (below)
 *   - B22 fn_admin_update_complaint(complaint_id, patch) → wrapper: adminUpdateComplaint (below)
 *   Edge Functions
 *   - B3  gate-scan              → wrapper: gateScan (below)
 *   - B4  accept-agreement       → wrapper: acceptAgreement (below)
 *   - B5  post-login-link        → wrappers: postLoginLinkSelf, confirmStudentAdmission (below)
 *   - B5a fn_activate_my_invites → wrapper: rpcActivateMyInvites (below)
 *   - B6  send-phone-otp         → wrapper: sendPhoneOtp (below)
 *   - B7  publish-notice         → wrappers: noticePublish, noticeEdit, noticeArchive, noticeRestore,
 *                                  noticeDelete, noticeAudience*, noticeChannelAvailability (below)
 *   - B8  open-parent-chat       → wrapper: openParentChat (below)
 *   - B12 record-cash-payment   → wrapper: recordCashPayment (below)
 *   - B16 fn_register_push_token / fn_unregister_push_token → wrappers: registerPushToken,
 *         unregisterPushToken (below); device_push_tokens + push-dispatch EF are server-side only
 *   - B23 fn_get_notification_preferences / fn_update_notification_preferences → wrappers:
 *         getNotificationPreferences, updateNotificationPreferences (below); the escalation scan
 *         (fn_scan_gate_pass_escalations, pg_cron) is server-side only
 *   - B24 fn_property_staff_directory → wrapper: fetchPropertyStaffDirectory (below)
 *   - B25 fn_student_finance_labels / fn_student_finance_directory / fn_student_finance_counts →
 *         wrappers: fetchStudentFinanceLabels, fetchStudentFinanceDirectory, fetchStudentFinanceCounts
 *         (below); used by src/features/finance/student-labels.ts and the accountant Students tab
 */
import { FunctionsHttpError, type PostgrestError } from "@supabase/supabase-js";
import { z } from "zod";

import { supabase } from "./supabase";

export type PendingKind = "rpc" | "function" | "table";

/** The backend item exists in the v2 plan but is not deployed to this project yet. */
export class NotDeployedError extends Error {
  readonly kind: PendingKind;
  readonly target: string;

  constructor(kind: PendingKind, target: string) {
    super(`${kind} "${target}" is not deployed yet`);
    this.name = "NotDeployedError";
    this.kind = kind;
    this.target = target;
  }
}

export function isNotDeployedError(e: unknown): e is NotDeployedError {
  return e instanceof NotDeployedError;
}

/**
 * PostgREST codes for "not in the schema cache":
 * PGRST202 = function not found, PGRST205 = table/view not found.
 */
export function isMissingRpcError(error: Pick<PostgrestError, "code"> | null): boolean {
  return error?.code === "PGRST202";
}

export function isMissingTableError(error: Pick<PostgrestError, "code"> | null): boolean {
  return error?.code === "PGRST205";
}

/**
 * The Functions gateway answers an undeployed slug with HTTP 404 and
 * `{ "code": "NOT_FOUND", "message": "Requested function was not found" }`.
 * A deployed function may return its own 404 (e.g. "pass not found"), so the
 * body is checked rather than the status alone.
 */
async function isMissingFunctionError(error: unknown): Promise<boolean> {
  if (!(error instanceof FunctionsHttpError)) return false;
  const res: unknown = error.context;
  if (!(res instanceof Response) || res.status !== 404) return false;
  try {
    const body: unknown = await res.clone().json();
    if (typeof body !== "object" || body === null) return false;
    const code = "code" in body ? body.code : undefined;
    const message = "message" in body ? body.message : undefined;
    return (
      code === "NOT_FOUND" ||
      (typeof message === "string" && /function was not found/i.test(message))
    );
  } catch {
    return false;
  }
}

/** Extracts `{ error | message }` from an Edge Function error body, if any. */
export async function functionErrorMessage(error: unknown): Promise<string> {
  const fallback = error instanceof Error ? error.message : "Request failed";
  if (!(error instanceof FunctionsHttpError)) return fallback;
  const res: unknown = error.context;
  if (!(res instanceof Response)) return fallback;
  try {
    const body: unknown = await res.clone().json();
    if (typeof body === "object" && body !== null) {
      if ("error" in body && typeof body.error === "string") return body.error;
      if ("message" in body && typeof body.message === "string") return body.message;
    }
  } catch {
    // non-JSON body
  }
  return fallback;
}

/**
 * A deployed contract RPC raised an error (V2-BACKEND-CONTRACT §0.3).
 * `code` is the SQLSTATE (`42501`, `22023`, `23505`, `23514`, …) and `hint`
 * the machine code (`KYC_FORBIDDEN`, …) when the function set one. Map `hint`
 * to a localized message; fall back to `message` (safe English). Never show
 * `details`.
 */
export class PendingRpcError extends Error {
  readonly code: string | null;
  readonly hint: string | null;

  constructor(message: string, code: string | null, hint: string | null) {
    super(message);
    this.name = "PendingRpcError";
    this.code = code;
    this.hint = hint && hint.length > 0 ? hint : null;
  }
}

/**
 * Calls an RPC that is not in the generated types yet.
 * `parse` validates the raw payload into the contract's return type.
 * Throws `NotDeployedError` on PGRST202, `PendingRpcError` (code + hint) on any
 * other failure.
 */
export async function callPendingRpc<Args extends Record<string, unknown>, Ret>(
  fn: string,
  args: Args,
  parse: (raw: unknown) => Ret,
): Promise<Ret> {
  // Not in Database["public"]["Functions"] until types are regenerated after deploy.
  const { data, error } = await supabase.rpc(fn as never, args as never);
  if (error) {
    if (isMissingRpcError(error)) throw new NotDeployedError("rpc", fn);
    throw new PendingRpcError(error.message, error.code ?? null, error.hint ?? null);
  }
  const raw: unknown = data;
  return parse(raw);
}

/**
 * A deployed Edge Function answered with an error. `code` is the contract
 * envelope's UPPER_SNAKE code (V2-BACKEND-CONTRACT §0.4) when present, so the
 * UI can map it to a localized message; `message` is the safe English text.
 */
export class EdgeFunctionError extends Error {
  readonly code: string | null;
  readonly status: number | null;

  constructor(message: string, code: string | null, status: number | null) {
    super(message);
    this.name = "EdgeFunctionError";
    this.code = code;
    this.status = status;
  }
}

async function functionErrorCode(error: unknown): Promise<{ code: string | null; status: number | null }> {
  if (!(error instanceof FunctionsHttpError)) return { code: null, status: null };
  const res: unknown = error.context;
  if (!(res instanceof Response)) return { code: null, status: null };
  try {
    const body: unknown = await res.clone().json();
    if (typeof body === "object" && body !== null && "code" in body && typeof body.code === "string") {
      return { code: body.code, status: res.status };
    }
  } catch {
    // non-JSON body
  }
  return { code: null, status: res.status };
}

/**
 * Invokes an Edge Function that may not be deployed yet.
 * Throws `NotDeployedError` when the gateway reports the slug missing,
 * `EdgeFunctionError` (an `Error` whose message is the function's `{ error }`
 * body when present, plus the envelope `code`) otherwise.
 */
export async function invokePendingFunction<Body extends Record<string, unknown>, Ret>(
  slug: string,
  body: Body,
  parse: (raw: unknown) => Ret,
  headers?: Record<string, string>,
): Promise<Ret> {
  const { data, error } = await supabase.functions.invoke<unknown>(slug, { body, headers });
  if (error) {
    if (await isMissingFunctionError(error)) throw new NotDeployedError("function", slug);
    const { code, status } = await functionErrorCode(error);
    throw new EdgeFunctionError(await functionErrorMessage(error), code, status);
  }
  return parse(data);
}

// ─── Auth items (B5, B5a, B6) ───────────────────────────────────────────────

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function intField(obj: Record<string, unknown>, key: string): number {
  const v = obj[key];
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

/**
 * B6 `send-phone-otp` (verify_jwt = false). `phone` must already be the
 * normalized "+91XXXXXXXXXX". Resolves on `{ ok: true }`; throws
 * `EdgeFunctionError` with code PHONE_REGISTERED_OTHER_FORMAT, RATE_LIMITED,
 * OTP_UNAVAILABLE, OTP_SEND_FAILED or VALIDATION_FAILED, or `NotDeployedError`.
 */
export async function sendPhoneOtp(phone: string): Promise<void> {
  await invokePendingFunction("send-phone-otp", { phone }, (raw) => {
    if (!isRecord(raw) || raw.ok !== true) {
      throw new EdgeFunctionError("Unexpected send-phone-otp response", null, null);
    }
    return null;
  });
}

export interface PostLoginLinkResult {
  applicantLinked: boolean;
  guardiansLinked: number;
  studentsLinked: number;
  /**
   * B24 (D-TAKEOVER): a guardian record with this phone already belongs to another login. It was
   * NOT re-linked; a Hostel Admin review is open. False before B24.
   */
  guardianReviewPending: boolean;
}

/** B5 `post-login-link` with `{ action: "self" }`. Throws `NotDeployedError` when absent. */
export async function postLoginLinkSelf(): Promise<PostLoginLinkResult> {
  return invokePendingFunction("post-login-link", { action: "self" }, (raw) => {
    if (!isRecord(raw) || raw.ok !== true) {
      throw new EdgeFunctionError("Unexpected post-login-link response", null, null);
    }
    const applicant = isRecord(raw.applicant) ? raw.applicant : {};
    return {
      applicantLinked: applicant.linked === true,
      guardiansLinked: intField(raw, "guardians_linked"),
      studentsLinked: intField(raw, "students_linked"),
      guardianReviewPending: raw.guardian_review_pending === true,
    };
  });
}

export interface ActivateInvitesResult {
  membershipsActivated: number;
  rolesActivated: number;
}

/** B5a `fn_activate_my_invites()`. Throws `NotDeployedError` on PGRST202. */
export async function rpcActivateMyInvites(): Promise<ActivateInvitesResult> {
  return callPendingRpc("fn_activate_my_invites", {}, (raw) => {
    const obj = isRecord(raw) ? raw : {};
    return {
      membershipsActivated: intField(obj, "memberships_activated"),
      rolesActivated: intField(obj, "roles_activated"),
    };
  });
}

// ─── Student items (B4) ─────────────────────────────────────────────────────

export type FirstInvoiceStatus = "created" | "exists" | "skipped" | "failed";

export interface AcceptAgreementResult {
  alreadySigned: boolean;
  allocationStatus: string | null;
  invoiceStatus: FirstInvoiceStatus;
  invoiceId: string | null;
}

function toInvoiceStatus(value: unknown): FirstInvoiceStatus {
  return value === "created" || value === "exists" || value === "skipped" ? value : "failed";
}

/**
 * B4 `accept-agreement` (contract §B4): signs the click-wrap agreement, advances
 * the allocation and generates the first deposit/rent invoice server-side.
 * Throws `NotDeployedError` when the function is absent.
 */
export async function acceptAgreement(input: {
  agreementId: string;
  documentHash: string;
  appVersion: string | null;
}): Promise<AcceptAgreementResult> {
  return invokePendingFunction(
    "accept-agreement",
    { agreement_id: input.agreementId, document_hash: input.documentHash },
    (raw) => {
      if (!isRecord(raw) || raw.ok !== true) {
        throw new EdgeFunctionError("Unexpected accept-agreement response", null, null);
      }
      const invoice = isRecord(raw.invoice) ? raw.invoice : {};
      return {
        alreadySigned: raw.already_signed === true,
        allocationStatus: typeof raw.allocation_status === "string" ? raw.allocation_status : null,
        invoiceStatus: toInvoiceStatus(invoice.status),
        invoiceId: typeof invoice.invoice_id === "string" ? invoice.invoice_id : null,
      };
    },
    input.appVersion ? { "x-app-version": input.appVersion } : undefined,
  );
}

// ─── Student items (B9) ─────────────────────────────────────────────────────

export interface RegisterKycDocumentResult {
  documentId: string | null;
  /** Same-type REJECTED documents soft-deleted by this registration. */
  superseded: number;
}

/**
 * B9 `fn_register_kyc_document` (contract §B9): registers an object the
 * student ALREADY uploaded to `kyc-documents` under
 * `{tenant}/{property}/students/{student}/{TYPE}/…`, and supersedes the
 * student's REJECTED documents of the same type.
 * Throws `NotDeployedError` on PGRST202, `PendingRpcError` otherwise (a
 * hint-less `23505` means this path is already registered: a retry).
 */
export async function registerKycDocument(input: {
  studentId: string;
  documentType: string;
  storagePath: string;
  originalFilename: string;
  mimeType: string;
  sizeBytes: number;
}): Promise<RegisterKycDocumentResult> {
  return callPendingRpc(
    "fn_register_kyc_document",
    {
      p_student_id: input.studentId,
      p_document_type: input.documentType,
      p_storage_path: input.storagePath,
      p_original_filename: input.originalFilename,
      p_mime_type: input.mimeType,
      p_size_bytes: input.sizeBytes,
    },
    (raw) => {
      const obj = isRecord(raw) ? raw : {};
      return {
        documentId: typeof obj.document_id === "string" ? obj.document_id : null,
        superseded: intField(obj, "superseded"),
      };
    },
  );
}

// ─── Student items (B10) ────────────────────────────────────────────────────

export type DiscardComplaintReason = "not_found" | "has_attachments" | "has_comments" | null;

export interface DiscardComplaintResult {
  discarded: boolean;
  /** Why it was kept (`discarded: false`), per contract §B10. */
  reason: DiscardComplaintReason;
  /** Objects still in the complaint folder; the caller removes them from `complaint-media`. */
  storagePaths: string[];
}

function toDiscardReason(value: unknown): DiscardComplaintReason {
  return value === "not_found" || value === "has_attachments" || value === "has_comments" ? value : null;
}

/**
 * B10 `fn_discard_own_failed_complaint` (contract §B10): soft-deletes the
 * caller's own complaint created in the last 10 minutes that has no attached
 * document and no comment, so a failed first photo never leaves a photo-less
 * duplicate. Throws `NotDeployedError` on PGRST202, `PendingRpcError`
 * (`COMPLAINT_FORBIDDEN`, `COMPLAINT_TOO_OLD`) otherwise.
 */
export async function discardOwnFailedComplaint(complaintId: string): Promise<DiscardComplaintResult> {
  return callPendingRpc("fn_discard_own_failed_complaint", { p_complaint_id: complaintId }, (raw) => {
    const obj = isRecord(raw) ? raw : {};
    const paths = Array.isArray(obj.storage_paths)
      ? obj.storage_paths.filter((p): p is string => typeof p === "string" && p.length > 0)
      : [];
    return { discarded: obj.discarded === true, reason: toDiscardReason(obj.reason), storagePaths: paths };
  });
}

// ─── Staff items (B5 confirm_admission, B11, B12) ───────────────────────────

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((v): v is string => typeof v === "string") : [];
}

export interface ConfirmAdmissionResult {
  studentId: string | null;
  profileId: string | null;
  guardianCreated: boolean;
}

/**
 * B5 `post-login-link` with `{ action: "confirm_admission" }` (contract §B5):
 * staff link a student record to the account that matches its email / phone.
 * Throws `NotDeployedError` when absent, `EdgeFunctionError` with code
 * STUDENT_NOT_FOUND, ADMISSION_FORBIDDEN, STUDENT_ALREADY_LINKED,
 * ACCOUNT_NOT_FOUND, ACCOUNT_LINKED_ELSEWHERE, RATE_LIMITED otherwise.
 */
export async function confirmStudentAdmission(studentId: string): Promise<ConfirmAdmissionResult> {
  return invokePendingFunction("post-login-link", { action: "confirm_admission", student_id: studentId }, (raw) => {
    if (!isRecord(raw) || raw.ok !== true) {
      throw new EdgeFunctionError("Unexpected post-login-link response", null, null);
    }
    return {
      studentId: typeof raw.student_id === "string" ? raw.student_id : null,
      profileId: typeof raw.profile_id === "string" ? raw.profile_id : null,
      guardianCreated: raw.guardian_created === true,
    };
  });
}

export interface UpdateStudentDetailsInput {
  studentId: string;
  fullName: string;
  /** Normalised E.164, or null to clear. */
  phone: string | null;
  email: string | null;
  /** "YYYY-MM-DD" or null. */
  dateOfBirth: string | null;
  gender: "MALE" | "FEMALE" | "OTHER" | null;
  academicInstitute: string | null;
  courseName: string | null;
  academicYear: string | null;
  /** Null / blank keeps the current admission ID. */
  admissionNumber: string | null;
}

/**
 * B11 `fn_update_student_details` (contract §B11): full replace of the
 * student's own fields, E.164 + uniqueness + audit server-side. Returns the
 * changed field names. Throws `NotDeployedError` on PGRST202, `PendingRpcError`
 * (STUDENT_EDIT_FORBIDDEN, STUDENT_ARCHIVED, *_INVALID, *_TAKEN, …) otherwise.
 */
export async function updateStudentDetails(input: UpdateStudentDetailsInput): Promise<{ changed: string[] }> {
  return callPendingRpc(
    "fn_update_student_details",
    {
      p_student_id: input.studentId,
      p_full_name: input.fullName,
      p_phone: input.phone,
      p_email: input.email,
      p_date_of_birth: input.dateOfBirth,
      p_gender: input.gender,
      p_academic_institute: input.academicInstitute,
      p_course_name: input.courseName,
      p_academic_year: input.academicYear,
      p_admission_number: input.admissionNumber,
    },
    (raw) => ({ changed: stringArray(isRecord(raw) ? raw.changed : null) }),
  );
}

export interface UpdateGuardianDetailsInput {
  studentId: string;
  guardianId: string;
  fullName: string;
  /** Normalised E.164 (required). */
  phone: string;
  email: string | null;
  occupation: string | null;
  /** Only line1 / city / state / pincode; null clears the address. */
  address: Record<string, string> | null;
  relationship: string | null;
}

/**
 * B11 `fn_update_guardian_details` (contract §B11). Returns the changed fields
 * and warnings (`PORTAL_LOGIN_PHONE_UNCHANGED`). Throws `NotDeployedError` on
 * PGRST202, `PendingRpcError` (GUARDIAN_EDIT_FORBIDDEN, GUARDIAN_SCOPE_FORBIDDEN,
 * GUARDIAN_NOT_LINKED, GUARDIAN_PHONE_TAKEN, *_INVALID, …) otherwise.
 */
export async function updateGuardianDetails(
  input: UpdateGuardianDetailsInput,
): Promise<{ changed: string[]; warnings: string[] }> {
  return callPendingRpc(
    "fn_update_guardian_details",
    {
      p_student_id: input.studentId,
      p_guardian_id: input.guardianId,
      p_full_name: input.fullName,
      p_phone: input.phone,
      p_email: input.email,
      p_occupation: input.occupation,
      p_address: input.address,
      p_relationship: input.relationship,
    },
    (raw) => {
      const obj = isRecord(raw) ? raw : {};
      return { changed: stringArray(obj.changed), warnings: stringArray(obj.warnings) };
    },
  );
}

export type ReceiptStatus = "generated" | "exists" | "failed" | "missing";

export interface RecordCashPaymentResult {
  paymentId: string;
  paymentNumber: string;
  amountPaise: number;
  replayed: boolean;
  receiptStatus: ReceiptStatus;
}

function toReceiptStatus(value: unknown): ReceiptStatus {
  return value === "generated" || value === "exists" || value === "failed" ? value : "missing";
}

/**
 * B12 `record-cash-payment` (contract §B12): records an offline payment
 * against one invoice, idempotent on `idempotencyKey` (one UUID per user
 * intent, reused for every retry of it), audited, receipt generated
 * server-side. Never call `record_manual_payment` directly. Throws
 * `NotDeployedError` when absent, `EdgeFunctionError` with code
 * PAYMENT_FORBIDDEN, INVOICE_NOT_FOUND, INVOICE_NOT_PAYABLE,
 * IDEMPOTENCY_KEY_REUSED, AMOUNT_EXCEEDS_BALANCE, PAYMENT_AMOUNT_INVALID,
 * PAYMENT_MODE_INVALID, VALIDATION_FAILED, RATE_LIMITED otherwise.
 */
export async function recordCashPayment(input: {
  invoiceId: string;
  mode: "CASH" | "CHEQUE" | "BANK_TRANSFER" | "UPI" | "OTHER";
  amountPaise: number;
  offlineReference: string | null;
  chequeDate: string | null;
  notes: string | null;
  idempotencyKey: string;
}): Promise<RecordCashPaymentResult> {
  const body: Record<string, unknown> = {
    invoice_id: input.invoiceId,
    mode: input.mode,
    amount_paise: input.amountPaise,
    idempotency_key: input.idempotencyKey,
  };
  if (input.offlineReference) body.offline_reference = input.offlineReference;
  if (input.chequeDate) body.cheque_date = input.chequeDate;
  if (input.notes) body.notes = input.notes;
  return invokePendingFunction("record-cash-payment", body, (raw) => {
    if (!isRecord(raw) || raw.ok !== true || typeof raw.payment_id !== "string") {
      throw new EdgeFunctionError("Unexpected record-cash-payment response", null, null);
    }
    const receipt = isRecord(raw.receipt) ? raw.receipt : {};
    return {
      paymentId: raw.payment_id,
      paymentNumber: typeof raw.payment_number === "string" ? raw.payment_number : "",
      amountPaise: intField(raw, "amount_paise"),
      replayed: raw.replayed === true,
      receiptStatus: toReceiptStatus(receipt.status),
    };
  });
}

// ─── Complaints (B22) ───────────────────────────────────────────────────────

/**
 * B22 patch keys (contract §B22): a present key means "set it". Values are
 * JSON strings; only `assigned_to` and `resolution_summary` may be null.
 * A raised complaint's content is read-only (CMP1, web 20261209090000): the
 * app sends only status, resolution summary and assignee. The RPC still
 * accepts title / description / category_id / priority / sla_due_at when they
 * repeat the stored value and raises 42501 COMPLAINT_IMMUTABLE otherwise.
 */
export interface AdminComplaintPatch {
  status?: "ASSIGNED" | "IN_PROGRESS" | "RESOLVED";
  resolution_summary?: string | null;
  assigned_to?: string | null;
}

export interface AdminUpdateComplaintResult {
  id: string;
  complaintNumber: string;
  status: string;
  /** Patch keys that changed (empty on a repeat of the same patch). */
  changed: string[];
}

/**
 * B22 `fn_admin_update_complaint(p_complaint_id, p_patch)`: Hostel Admin of
 * the complaint's property; transitions, summary, assignee and audit
 * server-side. Throws `NotDeployedError` on PGRST202, `PendingRpcError`
 * (COMPLAINT_FORBIDDEN, COMPLAINT_TRANSITION_INVALID, COMPLAINT_SUMMARY_REQUIRED,
 * COMPLAINT_ASSIGNEE_INVALID, COMPLAINT_IMMUTABLE, …) otherwise.
 */
export async function adminUpdateComplaint(
  complaintId: string,
  patch: AdminComplaintPatch,
): Promise<AdminUpdateComplaintResult> {
  return callPendingRpc("fn_admin_update_complaint", { p_complaint_id: complaintId, p_patch: patch }, (raw) => {
    if (!isRecord(raw) || typeof raw.id !== "string") {
      throw new PendingRpcError("Unexpected fn_admin_update_complaint response", null, null);
    }
    return {
      id: raw.id,
      complaintNumber: typeof raw.complaint_number === "string" ? raw.complaint_number : "",
      status: typeof raw.status === "string" ? raw.status : "",
      changed: stringArray(raw.changed),
    };
  });
}

// ─── Gate (B2, B3) ──────────────────────────────────────────────────────────

export interface DecidedGatePass {
  id: string;
  status: string;
}

/**
 * B2 `fn_decide_gate_pass(p_pass_id, p_decision, p_reason)`: row lock, the
 * approver type server-side, the `gate_pass_approvals` row and the approval
 * SMS. A repeat of the same decision returns the row unchanged. Throws
 * `NotDeployedError` on PGRST202, `PendingRpcError` (GATE_FORBIDDEN,
 * GATE_PASS_NOT_FOUND, GATE_PASS_NOT_PENDING, GATE_REASON_REQUIRED,
 * GATE_REASON_TOO_LONG, GATE_DECISION_INVALID) otherwise.
 */
export async function rpcDecideGatePass(
  passId: string,
  decision: "APPROVED" | "REJECTED",
  reason: string | null,
): Promise<DecidedGatePass> {
  return callPendingRpc(
    "fn_decide_gate_pass",
    { p_pass_id: passId, p_decision: decision, p_reason: reason },
    (raw) => {
      const row = Array.isArray(raw) ? raw[0] : raw;
      if (!isRecord(row) || typeof row.id !== "string" || typeof row.status !== "string") {
        throw new PendingRpcError("Unexpected fn_decide_gate_pass response", null, null);
      }
      return { id: row.id, status: row.status };
    },
  );
}

export interface GateScanResult {
  gateEventId: string;
  gatePassId: string;
  studentId: string;
  studentName: string | null;
  passNumber: string | null;
  direction: "IN" | "OUT";
  /** The pass status after the scan (ACTIVE / COMPLETED; the current one on a replay). */
  status: string;
  isLate: boolean;
  eventAt: string;
  /** True when this idempotency key was already recorded (no new side effects). */
  replayed: boolean;
}

/**
 * B3 `gate-scan` Edge Function: the token is hashed and compared server-side,
 * expiry is enforced for OUT only, the state rules (OUT needs APPROVED, IN
 * needs ACTIVE) run under a row lock, and the event is idempotent on
 * `idempotencyKey` (a UUID per scan intent, reused for every retry of it).
 * Throws `NotDeployedError` when the function is absent, `EdgeFunctionError`
 * with code GATE_FORBIDDEN, GATE_PASS_NOT_FOUND, GATE_PASS_ALREADY_OUT,
 * GATE_PASS_NOT_APPROVED, GATE_PASS_NOT_ACTIVE, GATE_PASS_QR_EXPIRED,
 * GATE_PASS_TOKEN_INVALID, GATE_PASS_NO_QR, IDEMPOTENCY_KEY_REUSED,
 * VALIDATION_FAILED, RATE_LIMITED otherwise.
 */
export async function gateScan(input: {
  passId: string;
  token: string;
  direction: "IN" | "OUT";
  idempotencyKey: string;
  deviceId?: string | null;
}): Promise<GateScanResult> {
  const body: Record<string, unknown> = {
    pass_id: input.passId,
    token: input.token,
    direction: input.direction,
    idempotency_key: input.idempotencyKey,
  };
  if (input.deviceId) body.device_id = input.deviceId.slice(0, 100);
  return invokePendingFunction("gate-scan", body, parseGateScanResult);
}

/**
 * GPM1 manual entry through the same `gate-scan` Edge Function: pass number
 * + manual code instead of pass id + token (fn_scan_gate_pass_by_code: same
 * scan path, scope, idempotency and SMS; the event's method is MANUAL).
 * A wrong / unknown pass or code is one generic `GATE_PASS_CODE_INVALID`
 * (422); repeated misses give `GATE_MANUAL_RATE_LIMITED` (429); a gate-scan
 * deployment that predates GPM1 answers `VALIDATION_FAILED`, and one whose
 * database lacks the RPC answers `NOT_AVAILABLE`. Other codes as
 * {@link gateScan}. See {@link rpcScanGatePassByCode} for the direct path.
 */
export async function gateScanByCode(input: {
  passNumber: string;
  code: string;
  direction: "IN" | "OUT";
  idempotencyKey: string;
  deviceId?: string | null;
}): Promise<GateScanResult> {
  const body: Record<string, unknown> = {
    pass_number: input.passNumber,
    code: input.code,
    direction: input.direction,
    idempotency_key: input.idempotencyKey,
  };
  if (input.deviceId) body.device_id = input.deviceId.slice(0, 100);
  return invokePendingFunction("gate-scan", body, parseGateScanResult);
}

/**
 * GPM1 `fn_scan_gate_pass_by_code` called directly with the caller's JWT:
 * the same RPC, scope and failure counter as {@link gateScanByCode}, minus
 * the guardian late-entry SMS (only gate-scan sends it). Used when gate-scan
 * is absent or predates GPM1 (the window between `db push` and the function
 * redeploy). A wrong / unknown pass or code is returned by the RPC, not
 * raised; it is thrown here as `PendingRpcError` with hint
 * `GATE_PASS_CODE_INVALID`. Other hints: GATE_MANUAL_RATE_LIMITED and the
 * {@link gateScan} codes. Throws `NotDeployedError` before the migration.
 */
export async function rpcScanGatePassByCode(input: {
  passNumber: string;
  code: string;
  direction: "IN" | "OUT";
  idempotencyKey: string;
  deviceId?: string | null;
}): Promise<GateScanResult> {
  return callPendingRpc(
    "fn_scan_gate_pass_by_code",
    {
      p_pass_number: input.passNumber,
      p_code: input.code,
      p_direction: input.direction,
      p_idempotency_key: input.idempotencyKey,
      p_device_id: input.deviceId ? input.deviceId.slice(0, 100) : null,
    },
    (raw) => {
      if (isRecord(raw) && typeof raw.error_code === "string") {
        const message = typeof raw.message === "string" ? raw.message : "Pass not found or code invalid";
        throw new PendingRpcError(message, null, raw.error_code);
      }
      if (!isRecord(raw)) throw new PendingRpcError("Unexpected fn_scan_gate_pass_by_code response", null, null);
      try {
        return parseGateScanResult({ ...raw, ok: true });
      } catch {
        throw new PendingRpcError("Unexpected fn_scan_gate_pass_by_code response", null, null);
      }
    },
  );
}

export interface IssuedGatePassCodes {
  passNumber: string | null;
  /** XXXX-XXXX; the only copy of the plaintext (the database keeps a hash). */
  manualCode: string;
}

/**
 * GPM1 `fn_issue_gate_pass_codes(pass_id, qr_token_hash)`: stores the QR
 * token hash and a fresh manual code hash in one update (caller's RLS, the
 * student self-update guard) and returns the code once. Hints:
 * GATE_PASS_NOT_FOUND, GATE_FORBIDDEN, GATE_PASS_NOT_SCANNABLE,
 * GATE_QR_HASH_INVALID. Throws `NotDeployedError` before the migration.
 */
export async function issueGatePassCodes(passId: string, qrTokenHash: string): Promise<IssuedGatePassCodes> {
  return callPendingRpc(
    "fn_issue_gate_pass_codes",
    { p_pass_id: passId, p_qr_token_hash: qrTokenHash },
    (raw) => {
      if (!isRecord(raw) || typeof raw.manual_code !== "string" || !/^[0-9A-Z]{4}-[0-9A-Z]{4}$/.test(raw.manual_code)) {
        throw new PendingRpcError("Unexpected fn_issue_gate_pass_codes response", null, null);
      }
      return {
        passNumber: typeof raw.pass_number === "string" ? raw.pass_number : null,
        manualCode: raw.manual_code,
      };
    },
  );
}

function parseGateScanResult(raw: unknown): GateScanResult {
  if (
    !isRecord(raw) ||
    raw.ok !== true ||
    typeof raw.gate_event_id !== "string" ||
    typeof raw.gate_pass_id !== "string" ||
    typeof raw.student_id !== "string" ||
    (raw.direction !== "IN" && raw.direction !== "OUT")
  ) {
    throw new EdgeFunctionError("Unexpected gate-scan response", null, null);
  }
  return {
    gateEventId: raw.gate_event_id,
    gatePassId: raw.gate_pass_id,
    studentId: raw.student_id,
    studentName: typeof raw.student_name === "string" ? raw.student_name : null,
    passNumber: typeof raw.pass_number === "string" ? raw.pass_number : null,
    direction: raw.direction,
    status: typeof raw.status === "string" ? raw.status : "",
    isLate: raw.is_late === true,
    eventAt: typeof raw.event_at === "string" ? raw.event_at : new Date().toISOString(),
    replayed: raw.replayed === true,
  };
}

// ─── Notices (B7) ───────────────────────────────────────────────────────────

/** Delivery counts of a publish-now (`null` when not reported). */
export interface NoticeDelivered {
  inApp: number;
  sms: number;
  whatsapp: number;
  email: number;
}

export interface NoticePublishResult {
  noticeId: string;
  /** SCHEDULED after publish_now = the 5-minute cron delivers it ("goes out within 5 minutes"). */
  status: "PUBLISHED" | "SCHEDULED";
  replayed: boolean;
  /** CUSTOM only. */
  recipientCount: number | null;
  delivered: NoticeDelivered | null;
}

export interface NoticePublishInput {
  tenantId: string;
  propertyId: string;
  title: string;
  body: string;
  priority: "NORMAL" | "IMPORTANT" | "URGENT";
  category: string;
  audienceType: string;
  channels: readonly string[];
  publishNow: boolean;
  /** ISO, required (and in the future) when publishNow is false. */
  publishAt: string | null;
  expiresAt: string | null;
  customStudentIds: readonly string[];
  customBlockIds: readonly string[];
  /** One UUID per compose intent (→ notices.client_request_id), reused on retry. */
  idempotencyKey: string;
}

export interface NoticeEditInput {
  noticeId: string;
  title: string;
  body: string;
  priority: "NORMAL" | "IMPORTANT" | "URGENT";
  category?: string;
  audienceType?: string;
  customRecipients?: { studentIds: readonly string[]; blockIds: readonly string[] };
  channels?: readonly string[];
  publishNow?: boolean;
  publishAt?: string | null;
  /** undefined = unchanged, null = no expiry. */
  expiresAt?: string | null;
}

export interface NoticeAudienceBlock {
  id: string;
  name: string;
  studentCount: number;
}

export interface NoticeAudienceStudent {
  id: string;
  fullName: string;
  admissionNumber: string;
  blockId: string | null;
  blockName: string | null;
}

export interface NoticeAudiencePreview {
  count: number;
  individual: number;
  fromBlocks: number;
  duplicates: number;
}

export type NoticeChannelKey = "IN_APP" | "SMS" | "WHATSAPP" | "EMAIL";
export type NoticeChannelAvailabilityMap = Record<NoticeChannelKey, { available: boolean; reason: string | null }>;

function noticeOk(raw: unknown, action: string): Record<string, unknown> {
  if (!isRecord(raw) || raw.ok !== true) {
    throw new EdgeFunctionError(`Unexpected publish-notice ${action} response`, null, null);
  }
  return raw;
}

function nullableInt(obj: Record<string, unknown>, key: string): number | null {
  const v = obj[key];
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function invokeNotice<Ret>(action: string, body: Record<string, unknown>, parse: (raw: Record<string, unknown>) => Ret) {
  return invokePendingFunction("publish-notice", { action, ...body }, (raw) => parse(noticeOk(raw, action)));
}

/**
 * B7 `publish-notice` action `publish` (contract §B7): validated like web
 * publishNotice, written with the caller's JWT (RLS insert policy), idempotent
 * on `idempotency_key` → `notices.client_request_id`. Errors carry the
 * contract codes (NOTICE_FORBIDDEN, NOTICE_CHANNEL_UNAVAILABLE,
 * NOTICE_NO_RECIPIENTS, NOTICE_AUDIENCE_INVALID, NOTICE_TIME_INVALID,
 * IDEMPOTENCY_KEY_REUSED, NOTICE_CHANGED, RATE_LIMITED, VALIDATION_FAILED).
 */
export async function noticePublish(input: NoticePublishInput): Promise<NoticePublishResult> {
  const body: Record<string, unknown> = {
    tenant_id: input.tenantId,
    property_id: input.propertyId,
    title: input.title,
    body: input.body,
    priority: input.priority,
    category: input.category,
    audience_type: input.audienceType,
    channels: [...input.channels],
    publish_now: input.publishNow,
    expires_at: input.expiresAt,
    idempotency_key: input.idempotencyKey,
  };
  if (!input.publishNow) body.publish_at = input.publishAt;
  if (input.audienceType === "CUSTOM") {
    body.custom_student_ids = [...input.customStudentIds];
    body.custom_block_ids = [...input.customBlockIds];
  }
  return invokeNotice("publish", body, (raw) => {
    if (typeof raw.notice_id !== "string") {
      throw new EdgeFunctionError("Unexpected publish-notice publish response", null, null);
    }
    const d = isRecord(raw.delivered) ? raw.delivered : null;
    return {
      noticeId: raw.notice_id,
      status: raw.status === "PUBLISHED" ? "PUBLISHED" : "SCHEDULED",
      replayed: raw.replayed === true,
      recipientCount: nullableInt(raw, "recipient_count"),
      delivered: d
        ? { inApp: intField(d, "in_app"), sms: intField(d, "sms"), whatsapp: intField(d, "whatsapp"), email: intField(d, "email") }
        : null,
    };
  });
}

/** B7 action `edit`: web editNotice phase rules server-side; `published_now` when a send-now went out. */
export async function noticeEdit(input: NoticeEditInput): Promise<{ recipientCount: number | null; publishedNow: boolean }> {
  const body: Record<string, unknown> = {
    notice_id: input.noticeId,
    title: input.title,
    body: input.body,
    priority: input.priority,
  };
  if (input.category !== undefined) body.category = input.category;
  if (input.audienceType !== undefined) body.audience_type = input.audienceType;
  if (input.customRecipients) {
    body.custom_recipients = {
      student_ids: [...input.customRecipients.studentIds],
      block_ids: [...input.customRecipients.blockIds],
    };
  }
  if (input.channels !== undefined) body.channels = [...input.channels];
  if (input.publishNow !== undefined) body.publish_now = input.publishNow;
  if (input.publishAt !== undefined) body.publish_at = input.publishAt;
  if (input.expiresAt !== undefined) body.expires_at = input.expiresAt;
  return invokeNotice("edit", body, (raw) => ({
    recipientCount: nullableInt(raw, "recipient_count"),
    publishedNow: raw.published_now === true,
  }));
}

/** B7 action `archive`: SCHEDULED → CANCELLED, ACTIVE → EXPIRED now. */
export async function noticeArchive(noticeId: string): Promise<{ archivedAs: "CANCELLED" | "EXPIRED" }> {
  return invokeNotice("archive", { notice_id: noticeId }, (raw) => ({
    archivedAs: raw.archived_as === "CANCELLED" ? "CANCELLED" : "EXPIRED",
  }));
}

/** B7 action `restore`: back to PUBLISHED (was sent) or SCHEDULED at `publishAt`. */
export async function noticeRestore(input: {
  noticeId: string;
  expiresAt: string | null;
  publishAt?: string | null;
}): Promise<{ restoredTo: "PUBLISHED" | "SCHEDULED" }> {
  const body: Record<string, unknown> = { notice_id: input.noticeId, expires_at: input.expiresAt };
  if (input.publishAt !== undefined) body.publish_at = input.publishAt;
  return invokeNotice("restore", body, (raw) => ({
    restoredTo: raw.restored_to === "SCHEDULED" ? "SCHEDULED" : "PUBLISHED",
  }));
}

/** B7 action `delete`: soft delete (a not-yet-sent notice is also cancelled). */
export async function noticeDelete(noticeId: string): Promise<void> {
  await invokeNotice("delete", { notice_id: noticeId }, () => null);
}

/** B7 action `audience_blocks`: the property's blocks with their eligible resident counts. */
export async function noticeAudienceBlocks(tenantId: string, propertyId: string): Promise<NoticeAudienceBlock[]> {
  return invokeNotice("audience_blocks", { tenant_id: tenantId, property_id: propertyId }, (raw) => {
    const list = Array.isArray(raw.blocks) ? raw.blocks : [];
    return list.filter(isRecord).flatMap((b) =>
      typeof b.id === "string" && typeof b.name === "string"
        ? [{ id: b.id, name: b.name, studentCount: intField(b, "student_count") }]
        : [],
    );
  });
}

/** B7 action `audience_search`: up to 20 eligible residents (no phone / email / profile id). */
export async function noticeAudienceSearch(
  tenantId: string,
  propertyId: string,
  q: string,
): Promise<NoticeAudienceStudent[]> {
  return invokeNotice("audience_search", { tenant_id: tenantId, property_id: propertyId, q: q.slice(0, 100) }, (raw) => {
    const list = Array.isArray(raw.students) ? raw.students : [];
    return list.filter(isRecord).flatMap((s) =>
      typeof s.id === "string" && typeof s.full_name === "string"
        ? [
            {
              id: s.id,
              fullName: s.full_name,
              admissionNumber: typeof s.admission_number === "string" ? s.admission_number : "",
              blockId: typeof s.block_id === "string" ? s.block_id : null,
              blockName: typeof s.block_name === "string" ? s.block_name : null,
            },
          ]
        : [],
    );
  });
}

/** B7 action `audience_preview`: the selection resolved exactly as publishing will. */
export async function noticeAudiencePreview(input: {
  tenantId: string;
  propertyId: string;
  studentIds: readonly string[];
  blockIds: readonly string[];
}): Promise<NoticeAudiencePreview> {
  return invokeNotice(
    "audience_preview",
    {
      tenant_id: input.tenantId,
      property_id: input.propertyId,
      student_ids: [...input.studentIds],
      block_ids: [...input.blockIds],
    },
    (raw) => ({
      count: intField(raw, "count"),
      individual: intField(raw, "individual"),
      fromBlocks: intField(raw, "from_blocks"),
      duplicates: intField(raw, "duplicates"),
    }),
  );
}

/** B7 action `channel_availability`: which channels can deliver now (In-app always). */
export async function noticeChannelAvailability(tenantId: string): Promise<NoticeChannelAvailabilityMap> {
  return invokeNotice("channel_availability", { tenant_id: tenantId }, (raw) => {
    const channels = isRecord(raw.channels) ? raw.channels : {};
    const read = (key: NoticeChannelKey) => {
      const c = channels[key];
      if (key === "IN_APP") return { available: true, reason: null };
      if (!isRecord(c)) return { available: false, reason: null };
      const available = c.available === true;
      return { available, reason: available ? null : typeof c.reason === "string" ? c.reason.slice(0, 200) : null };
    };
    return { IN_APP: read("IN_APP"), SMS: read("SMS"), WHATSAPP: read("WHATSAPP"), EMAIL: read("EMAIL") };
  });
}

// ─── Support replies (B18) ──────────────────────────────────────────────────

export interface SupportReplyResult {
  id: string;
  createdAt: string;
}

/**
 * B18 `fn_add_support_ticket_reply(p_ticket_id, p_message)`: Hostel Admin of
 * the ticket's tenant; `tenant_id` from the ticket row, never an internal
 * note, the trimmed text stored. Returns the inserted
 * `support_ticket_messages` row. Throws `NotDeployedError` on PGRST202,
 * `PendingRpcError` (TICKET_NOT_FOUND, TICKET_FORBIDDEN, TICKET_CLOSED,
 * MESSAGE_INVALID) otherwise.
 */
export async function addSupportTicketReply(ticketId: string, message: string): Promise<SupportReplyResult> {
  return callPendingRpc("fn_add_support_ticket_reply", { p_ticket_id: ticketId, p_message: message }, (raw) => {
    const row = Array.isArray(raw) ? raw[0] : raw;
    if (!isRecord(row) || typeof row.id !== "string") {
      throw new PendingRpcError("Unexpected fn_add_support_ticket_reply response", null, null);
    }
    return { id: row.id, createdAt: typeof row.created_at === "string" ? row.created_at : new Date().toISOString() };
  });
}

export type SupportAuthorKind = "SELF" | "TENANT_ADMIN" | "SUPPORT";

export interface SupportThreadMessage {
  id: string;
  authorKind: SupportAuthorKind;
  /** The caller's / a colleague's name; always "Hostylia support" for SUPPORT. */
  authorName: string | null;
  isMine: boolean;
  message: string;
  createdAt: string;
}

/**
 * B18 (optional read) `fn_support_ticket_thread(p_ticket_id)`: the thread
 * oldest first, internal notes never returned, with colleague names (profiles
 * are self-only under RLS). Same errors as the reply RPC except TICKET_CLOSED.
 */
export async function supportTicketThread(ticketId: string): Promise<SupportThreadMessage[]> {
  return callPendingRpc("fn_support_ticket_thread", { p_ticket_id: ticketId }, (raw) => {
    if (!Array.isArray(raw)) throw new PendingRpcError("Unexpected fn_support_ticket_thread response", null, null);
    const out: SupportThreadMessage[] = [];
    for (const r of raw) {
      if (!isRecord(r) || typeof r.id !== "string" || typeof r.created_at !== "string") continue;
      const kind = r.author_kind === "SELF" || r.author_kind === "TENANT_ADMIN" ? r.author_kind : "SUPPORT";
      out.push({
        id: r.id,
        authorKind: kind,
        authorName: typeof r.author_name === "string" && r.author_name.trim() ? r.author_name.trim() : null,
        isMine: r.is_mine === true,
        message: typeof r.message === "string" ? r.message : "",
        createdAt: r.created_at,
      });
    }
    return out;
  });
}

// ─── Parent items (B15) ─────────────────────────────────────────────────────

export interface HostelOfficeAddress {
  line1: string | null;
  line2: string | null;
  landmark: string | null;
  city: string | null;
  state: string | null;
  postalCode: string | null;
}

export interface HostelOffice {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  address: HostelOfficeAddress;
  timezone: string | null;
}

export interface OnDutyWarden {
  name: string;
  /** Roster phone; always null for ROLE entries (personal numbers are never exposed). */
  phone: string | null;
  designation: string | null;
  shiftName: string | null;
  /** "HH:MM" on the property clock. */
  shiftStart: string | null;
  shiftEnd: string | null;
  blockName: string | null;
  source: "ROSTER" | "ROLE";
}

export interface ParentHostelContacts {
  office: HostelOffice;
  onDuty: OnDutyWarden[];
  generatedAt: string | null;
}

function strOrNull(obj: Record<string, unknown>, key: string): string | null {
  const v = obj[key];
  return typeof v === "string" && v.trim().length > 0 ? v.trim() : null;
}

/**
 * B15 `fn_parent_hostel_contacts(p_student_id)` (contract §2 B15): the hostel
 * office and up to 5 on-duty wardens for a linked child. Throws
 * `NotDeployedError` on PGRST202, `PendingRpcError` with hint
 * CONTACTS_FORBIDDEN (42501) / STUDENT_NOT_FOUND (P0002) otherwise.
 */
export async function parentHostelContacts(studentId: string): Promise<ParentHostelContacts> {
  return callPendingRpc("fn_parent_hostel_contacts", { p_student_id: studentId }, (raw) => {
    const p = isRecord(raw) && isRecord(raw.property) ? raw.property : null;
    const propertyId = p && typeof p.id === "string" ? p.id : null;
    if (!isRecord(raw) || !p || !propertyId) {
      throw new PendingRpcError("Unexpected fn_parent_hostel_contacts response", null, null);
    }
    const a = isRecord(p.address) ? p.address : {};
    const onDuty: OnDutyWarden[] = [];
    if (Array.isArray(raw.on_duty)) {
      for (const r of raw.on_duty) {
        if (!isRecord(r)) continue;
        onDuty.push({
          name: strOrNull(r, "name") ?? "",
          phone: strOrNull(r, "phone"),
          designation: strOrNull(r, "designation"),
          shiftName: strOrNull(r, "shift_name"),
          shiftStart: strOrNull(r, "shift_start"),
          shiftEnd: strOrNull(r, "shift_end"),
          blockName: strOrNull(r, "block_name"),
          source: r.source === "ROSTER" ? "ROSTER" : "ROLE",
        });
      }
    }
    return {
      office: {
        id: propertyId,
        name: strOrNull(p, "name") ?? "",
        phone: strOrNull(p, "phone"),
        email: strOrNull(p, "email"),
        address: {
          line1: strOrNull(a, "line1"),
          line2: strOrNull(a, "line2"),
          landmark: strOrNull(a, "landmark"),
          city: strOrNull(a, "city"),
          state: strOrNull(a, "state"),
          postalCode: strOrNull(a, "postal_code"),
        },
        timezone: strOrNull(p, "timezone"),
      },
      onDuty: onDuty.slice(0, 5),
      generatedAt: typeof raw.generated_at === "string" ? raw.generated_at : null,
    };
  });
}

// ─── B8 open-parent-chat ────────────────────────────────────────────────────

export interface OpenParentChatResult {
  conversationId: string;
  /** True when this call created the conversation. */
  created: boolean;
  /** Distinct active wardens in the conversation; 0 = "No warden assigned yet" (not an error). */
  wardenCount: number;
}

/**
 * B8 `open-parent-chat` (contract §2 B8): find-or-create the OPEN
 * `PARENT_WARDEN` conversation for a linked child, add the caller as PARENT
 * and every active warden of the property as WARDEN. Idempotent (natural
 * find-or-create plus the unique index). Throws `NotDeployedError` when the
 * slug is missing, `EdgeFunctionError` with code CHAT_NOT_LINKED (403),
 * STUDENT_NOT_FOUND (404), RATE_LIMITED (429), VALIDATION_FAILED or INTERNAL.
 */
export async function openParentChat(studentId: string): Promise<OpenParentChatResult> {
  return invokePendingFunction("open-parent-chat", { student_id: studentId }, (raw) => {
    if (!isRecord(raw) || raw.ok !== true || typeof raw.conversation_id !== "string" || raw.conversation_id.length === 0) {
      throw new EdgeFunctionError("Unexpected open-parent-chat response", null, null);
    }
    return {
      conversationId: raw.conversation_id,
      created: raw.created === true,
      wardenCount: intField(raw, "warden_count"),
    };
  });
}

// ─── B16 push tokens ────────────────────────────────────────────────────────

/**
 * PostgreSQL `42883` (undefined_function): an older PostgREST, or a signature
 * mismatch while the migration is half-applied. Treated like PGRST202.
 */
function isUndefinedFunctionError(e: unknown): boolean {
  return e instanceof PendingRpcError && e.code === "42883";
}

export type PushPlatform = "ios" | "android";

export interface RegisterPushTokenInput {
  /** `ExponentPushToken[…]` from `getExpoPushTokenAsync`. */
  expoPushToken: string;
  platform: PushPlatform;
  /** App installation id (stable per install; the server drops this install's older tokens). */
  deviceId: string | null;
  /** The ACTIVE workspace's tenant: only that tenant's notifications reach the device. */
  tenantId: string;
  appVersion: string | null;
  /** Always `en` (D-EN, English only); the server ignores it and stores `en`. */
  locale: string | null;
}

/**
 * B16 `fn_register_push_token` (contract §B16): upserts this device's token
 * for the caller (re-assigning it from another user), refreshes
 * `last_seen_at` and resets `failure_count`. Returns the row id.
 * Throws `NotDeployedError` on PGRST202 / 42883, `PendingRpcError` otherwise
 * (`22023` PUSH_TOKEN_INVALID / PUSH_PLATFORM_INVALID, `42501`
 * PUSH_TENANT_FORBIDDEN, `28000` NOT_AUTHENTICATED).
 */
export async function registerPushToken(input: RegisterPushTokenInput): Promise<string | null> {
  try {
    return await callPendingRpc(
      "fn_register_push_token",
      {
        p_expo_push_token: input.expoPushToken,
        p_platform: input.platform,
        p_device_id: input.deviceId,
        p_tenant_id: input.tenantId,
        p_app_version: input.appVersion,
        p_locale: input.locale,
      },
      (raw) => (typeof raw === "string" && raw.length > 0 ? raw : null),
    );
  } catch (e) {
    if (isUndefinedFunctionError(e)) throw new NotDeployedError("rpc", "fn_register_push_token");
    throw e;
  }
}

/**
 * B16 `fn_unregister_push_token`: deletes the caller's own row for `token`
 * (someone else's or an unknown token is a silent no-op). Needs the session,
 * so logout calls it BEFORE `auth.signOut()`. Throws `NotDeployedError` on
 * PGRST202 / 42883, `PendingRpcError` otherwise.
 */
export async function unregisterPushToken(expoPushToken: string): Promise<void> {
  try {
    await callPendingRpc("fn_unregister_push_token", { p_expo_push_token: expoPushToken }, () => null);
  } catch (e) {
    if (isUndefinedFunctionError(e)) throw new NotDeployedError("rpc", "fn_unregister_push_token");
    throw e;
  }
}

// ─── B23 notification preferences (D-ADMIN-GATE) ────────────────────────────

/** Push categories = the Android channel ids (contract §1.4), in canonical order. */
export const PUSH_CATEGORIES = ["gate", "fees", "complaints", "notices", "chat", "general"] as const;
export type PushCategory = (typeof PUSH_CATEGORIES)[number];

export function isPushCategory(value: unknown): value is PushCategory {
  return typeof value === "string" && (PUSH_CATEGORIES as readonly string[]).includes(value);
}

/** `fn_get_notification_preferences` / `fn_update_notification_preferences` response (contract §B23). */
export interface NotificationPreferences {
  tenantId: string;
  /** Effective: the stored opt-in AND the caller is still a Hostel Admin of the tenant. */
  gatePassRequestsAll: boolean;
  lateReturnsAll: boolean;
  /** Push is not sent for these categories in this workspace; the inbox row always is. */
  pushMutedCategories: PushCategory[];
  /** Only Hostel Admins see the two gate opt-ins. */
  canOptInGateAlerts: boolean;
  /** Always pushed, whatever the mutes (GATE_EVENT, GATE_PASS_OVERDUE, GATE_PASS_ESCALATED). */
  criticalEventTypes: string[];
  /** Default escalation threshold in minutes (a property may override it). */
  gateEscalationDefaultMinutes: number;
  updatedAt: string | null;
}

function parseNotificationPreferences(raw: unknown): NotificationPreferences {
  if (!isRecord(raw) || typeof raw.tenant_id !== "string") {
    throw new PendingRpcError("Unexpected notification preferences response", null, null);
  }
  const muted = Array.isArray(raw.push_muted_categories) ? raw.push_muted_categories : [];
  const critical = Array.isArray(raw.critical_event_types) ? raw.critical_event_types : [];
  const minutes = raw.gate_escalation_default_minutes;
  return {
    tenantId: raw.tenant_id,
    gatePassRequestsAll: raw.gate_pass_requests_all === true,
    lateReturnsAll: raw.late_returns_all === true,
    // Unknown categories from a newer server are dropped instead of failing the screen.
    pushMutedCategories: PUSH_CATEGORIES.filter((c) => muted.includes(c)),
    canOptInGateAlerts: raw.can_opt_in_gate_alerts === true,
    criticalEventTypes: critical.filter((t): t is string => typeof t === "string"),
    gateEscalationDefaultMinutes:
      typeof minutes === "number" && Number.isInteger(minutes) && minutes > 0 ? minutes : 30,
    updatedAt: typeof raw.updated_at === "string" ? raw.updated_at : null,
  };
}

/**
 * B23 `fn_get_notification_preferences(p_tenant_id)`: the caller's own settings for the
 * workspace (defaults when nothing was saved). Self-only: the identity is `auth.uid()` and the
 * tenant is checked against the caller's own memberships / guardian links / student record.
 * Throws `NotDeployedError` on PGRST202 / 42883, `PendingRpcError` otherwise (`42501`
 * PREFS_TENANT_FORBIDDEN, `P0002` PREFS_NO_WORKSPACE, `28000` NOT_AUTHENTICATED).
 */
export async function getNotificationPreferences(
  tenantId: string | null,
): Promise<NotificationPreferences> {
  try {
    return await callPendingRpc(
      "fn_get_notification_preferences",
      { p_tenant_id: tenantId },
      parseNotificationPreferences,
    );
  } catch (e) {
    if (isUndefinedFunctionError(e)) throw new NotDeployedError("rpc", "fn_get_notification_preferences");
    throw e;
  }
}

export interface UpdateNotificationPreferencesInput {
  tenantId: string | null;
  /** Omitted = unchanged. Hostel Admin only (else `42501` PREFS_OPT_IN_FORBIDDEN). */
  gatePassRequestsAll?: boolean;
  lateReturnsAll?: boolean;
  /** The full muted set (replaces the stored one); omitted = unchanged. */
  pushMutedCategories?: readonly PushCategory[];
}

/**
 * B23 `fn_update_notification_preferences`: partial update, returns the saved settings (same shape
 * as the getter). Throws `NotDeployedError` on PGRST202 / 42883, `PendingRpcError` otherwise
 * (`42501` PREFS_OPT_IN_FORBIDDEN / PREFS_TENANT_FORBIDDEN, `22023` PREFS_CATEGORY_INVALID,
 * `28000` NOT_AUTHENTICATED).
 */
export async function updateNotificationPreferences(
  input: UpdateNotificationPreferencesInput,
): Promise<NotificationPreferences> {
  try {
    return await callPendingRpc(
      "fn_update_notification_preferences",
      {
        p_tenant_id: input.tenantId,
        p_gate_pass_requests_all: input.gatePassRequestsAll ?? null,
        p_late_returns_all: input.lateReturnsAll ?? null,
        p_push_muted_categories: input.pushMutedCategories ? [...input.pushMutedCategories] : null,
      },
      parseNotificationPreferences,
    );
  } catch (e) {
    if (isUndefinedFunctionError(e)) {
      throw new NotDeployedError("rpc", "fn_update_notification_preferences");
    }
    throw e;
  }
}

export type StaffDirectoryRole = "WARDEN" | "HOSTEL_ADMIN" | "ACCOUNTANT";

export interface StaffDirectoryEntry {
  userId: string;
  /** profiles.full_name, else the roster name; null when neither is set. */
  fullName: string | null;
  role: StaffDirectoryRole;
  /** Block-scoped grant; null = every block of the property. */
  blockId: string | null;
  employeeId: string | null;
  /** WARDEN with `permissions.complaints !== false`; always true for Hostel Admins. */
  handlesComplaints: boolean;
  /** False for a former staff member returned only because their id was asked for. */
  isCurrent: boolean;
}

const STAFF_DIRECTORY_ROLES: readonly StaffDirectoryRole[] = ["WARDEN", "HOSTEL_ADMIN", "ACCOUNTANT"];

function parseStaffDirectory(raw: unknown): StaffDirectoryEntry[] {
  if (!Array.isArray(raw)) throw new PendingRpcError("Unexpected staff directory response", null, null);
  const out: StaffDirectoryEntry[] = [];
  for (const row of raw) {
    if (!isRecord(row) || typeof row.user_id !== "string") continue;
    const role = STAFF_DIRECTORY_ROLES.find((r) => r === row.role);
    if (!role) continue;
    out.push({
      userId: row.user_id,
      fullName: strOrNull(row, "full_name")?.trim() || null,
      role,
      blockId: strOrNull(row, "block_id"),
      employeeId: strOrNull(row, "employee_id"),
      handlesComplaints: row.handles_complaints === true,
      isCurrent: row.is_current !== false,
    });
  }
  return out;
}

/**
 * B24 `fn_property_staff_directory(p_property_id, p_user_ids)`: names of the property's Hostel
 * Admins, wardens and accountants (no phone / email) for assign lists and "assigned to" labels,
 * readable by any staff member of the property (profiles stay self-only under RLS). `userIds` adds
 * people on screen who may have left (`isCurrent = false`). Web reads the same RPC
 * (src/lib/staff-directory.ts). Throws `NotDeployedError` before B24, `PendingRpcError` otherwise
 * (`42501` STAFF_DIRECTORY_FORBIDDEN, `P0002` PROPERTY_NOT_FOUND).
 */
export async function fetchPropertyStaffDirectory(
  propertyId: string,
  userIds?: readonly string[],
): Promise<StaffDirectoryEntry[]> {
  return callPendingRpc(
    "fn_property_staff_directory",
    { p_property_id: propertyId, p_user_ids: userIds && userIds.length > 0 ? [...userIds] : null },
    parseStaffDirectory,
  );
}

// ---------------------------------------------------------------------------
// B25 (S3, accountant student access): the finance identity of students.
// ---------------------------------------------------------------------------

/**
 * One student's FINANCE IDENTITY (B25, migration 20261208092200): name, admission number, status,
 * archived state, whether a portal login exists and the current stay (bed-holding allocation, else the
 * latest one). Never phone, email, date of birth, photo, academic data, guardians or KYC. Since B25 a
 * finance-only Accountant reads no `students` / `guardians` / `student_guardians` rows, so every
 * accountant-reachable screen reads student names through these RPCs. Web uses the same RPCs
 * (src/lib/student-finance-directory.ts).
 */
export interface StudentFinanceLabel {
  studentId: string;
  tenantId: string;
  propertyId: string;
  fullName: string;
  admissionNumber: string;
  status: string;
  isArchived: boolean;
  archivedAt: string | null;
  hasPortalAccount: boolean;
  allocationId: string | null;
  allocationStatus: string | null;
  startDate: string | null;
  endDate: string | null;
  roomNumber: string | null;
  bedCode: string | null;
  feePlanId: string | null;
  rentSnapshotPaise: number | null;
  depositSnapshotPaise: number | null;
  /** The stay holds a bed (PENDING_AGREEMENT, PENDING_PAYMENT, ACTIVE, NOTICE_GIVEN, MOVE_OUT_INSPECTION). */
  hasOpenAllocation: boolean;
}

const financeLabelSchema = z.object({
  student_id: z.string(),
  tenant_id: z.string(),
  property_id: z.string(),
  full_name: z.string(),
  admission_number: z.string(),
  status: z.string(),
  is_archived: z.boolean(),
  archived_at: z.string().nullable(),
  has_portal_account: z.boolean(),
  allocation_id: z.string().nullable(),
  allocation_status: z.string().nullable(),
  start_date: z.string().nullable(),
  end_date: z.string().nullable(),
  room_number: z.string().nullable(),
  bed_code: z.string().nullable(),
  fee_plan_id: z.string().nullable(),
  rent_snapshot_paise: z.number().nullable(),
  deposit_snapshot_paise: z.number().nullable(),
  has_open_allocation: z.boolean(),
});

function toFinanceLabel(r: z.infer<typeof financeLabelSchema>): StudentFinanceLabel {
  return {
    studentId: r.student_id,
    tenantId: r.tenant_id,
    propertyId: r.property_id,
    fullName: r.full_name,
    admissionNumber: r.admission_number,
    status: r.status,
    isArchived: r.is_archived,
    archivedAt: r.archived_at,
    hasPortalAccount: r.has_portal_account,
    allocationId: r.allocation_id,
    allocationStatus: r.allocation_status,
    startDate: r.start_date,
    endDate: r.end_date,
    roomNumber: r.room_number,
    bedCode: r.bed_code,
    feePlanId: r.fee_plan_id,
    rentSnapshotPaise: r.rent_snapshot_paise,
    depositSnapshotPaise: r.deposit_snapshot_paise,
    hasOpenAllocation: r.has_open_allocation,
  };
}

function parseFinanceLabels(raw: unknown): StudentFinanceLabel[] {
  const parsed = z.array(financeLabelSchema).safeParse(raw ?? []);
  if (!parsed.success) throw new PendingRpcError("Unexpected student label response", null, null);
  return parsed.data.map(toFinanceLabel);
}

/**
 * B25 `fn_student_finance_labels(p_student_ids)`: labels for up to 500 ids the caller may see (staff of
 * the student's property: Hostel Admin, an assigned unrevoked Accountant, a Warden who can see
 * students or finance). Others are silently left out. Throws `NotDeployedError` before B25,
 * `PendingRpcError` otherwise (`22023` TOO_MANY_IDS).
 */
export async function fetchStudentFinanceLabels(studentIds: readonly string[]): Promise<StudentFinanceLabel[]> {
  if (studentIds.length === 0) return [];
  return callPendingRpc("fn_student_finance_labels", { p_student_ids: [...studentIds] }, parseFinanceLabels);
}

export const STUDENT_FINANCE_FILTERS = [
  "ALL",
  "DUES",
  "APPLICANT",
  "VERIFIED",
  "ACTIVE",
  "NOTICE_GIVEN",
  "MOVED_OUT",
  "REJECTED",
  "ARCHIVED",
] as const;
export type StudentFinanceFilter = (typeof STUDENT_FINANCE_FILTERS)[number];

export interface StudentFinanceDirectoryPage {
  rows: StudentFinanceLabel[];
  /** Rows matching before paging. */
  total: number;
}

/**
 * B25 `fn_student_finance_directory(p_property_id, p_search, p_filter, p_sort, p_offset, p_limit)`:
 * one property's students for the finance Students list. Search covers name and admission number
 * only; `DUES` = owes on a readable invoice (needs invoices_view: `42501` INVOICES_VIEW_FORBIDDEN);
 * limit 1..100. `42501` STUDENT_DIRECTORY_FORBIDDEN for a property the caller is not staff of.
 */
export async function fetchStudentFinanceDirectory(input: {
  propertyId: string;
  search: string;
  filter: StudentFinanceFilter;
  sort: "NAME" | "RECENT";
  offset: number;
  limit: number;
}): Promise<StudentFinanceDirectoryPage> {
  return callPendingRpc(
    "fn_student_finance_directory",
    {
      p_property_id: input.propertyId,
      p_search: input.search.trim() ? input.search.trim() : null,
      p_filter: input.filter,
      p_sort: input.sort,
      p_offset: input.offset,
      p_limit: input.limit,
    },
    (raw): StudentFinanceDirectoryPage => {
      const parsed = z.array(financeLabelSchema.extend({ total_count: z.number() })).safeParse(raw ?? []);
      if (!parsed.success) throw new PendingRpcError("Unexpected student directory response", null, null);
      return { rows: parsed.data.map(toFinanceLabel), total: parsed.data[0]?.total_count ?? 0 };
    },
  );
}

export interface StudentFinanceCounts {
  total: number;
  applicant: number;
  verified: number;
  active: number;
  noticeGiven: number;
  movedOut: number;
  rejected: number;
  archived: number;
  /** Null without invoices_view. */
  owesDues: number | null;
}

/** B25 `fn_student_finance_counts(p_property_id)`: filter-chip head counts (live students; archived apart). */
export async function fetchStudentFinanceCounts(propertyId: string): Promise<StudentFinanceCounts> {
  return callPendingRpc("fn_student_finance_counts", { p_property_id: propertyId }, (raw): StudentFinanceCounts => {
    const parsed = z
      .object({
        total: z.number(),
        applicant: z.number(),
        verified: z.number(),
        active: z.number(),
        notice_given: z.number(),
        moved_out: z.number(),
        rejected: z.number(),
        archived: z.number(),
        owes_dues: z.number().nullable(),
      })
      .safeParse(raw);
    if (!parsed.success) throw new PendingRpcError("Unexpected student counts response", null, null);
    const c = parsed.data;
    return {
      total: c.total,
      applicant: c.applicant,
      verified: c.verified,
      active: c.active,
      noticeGiven: c.notice_given,
      movedOut: c.moved_out,
      rejected: c.rejected,
      archived: c.archived,
      owesDues: c.owes_dues,
    };
  });
}
