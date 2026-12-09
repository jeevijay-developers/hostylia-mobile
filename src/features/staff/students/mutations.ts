/**
 * Writes of the staff Students module. Every one goes through a server path
 * that re-checks role, scope and state (never a direct table write):
 *
 * | Action                 | Path                                   | Live?                          |
 * |------------------------|----------------------------------------|--------------------------------|
 * | verify / reject / …    | `fn_set_student_review_status` (RPC)   | live (web calls it the same way) |
 * | staff give notice      | `fn_staff_give_notice` (RPC)           | live (web calls it the same way) |
 * | confirm & link account | B5 `post-login-link` confirm_admission | pending → Continue on web      |
 * | edit student/guardian  | B11 `fn_update_*_details`              | pending → Continue on web      |
 * | record offline payment | B12 `record-cash-payment`              | pending → Continue on web      |
 *
 * Money (B12): one idempotency key per payment intent (the caller keeps it for
 * retries of the same payload), no optimistic update, refresh after the
 * server answered.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { TFunction } from "i18next";

import {
  confirmStudentAdmission,
  EdgeFunctionError,
  isNotDeployedError,
  PendingRpcError,
  recordCashPayment,
  updateGuardianDetails,
  updateStudentDetails,
  type RecordCashPaymentResult,
  type UpdateGuardianDetailsInput,
  type UpdateStudentDetailsInput,
} from "@/lib/db.pending";
import { isNetworkError, userErrorKey } from "@/lib/errors";
import { APP_LOCALE, makeFormatters } from "@/lib/format";
import { captureError } from "@/lib/sentry";
import { supabase } from "@/lib/supabase";

import { invalidateStaffDomains } from "../keys";
import type { ValidPayment } from "./model";

/** Contract codes (RPC hints / Edge Function envelope codes) with a localized message. */
const KNOWN_CODES = new Set([
  // B11
  "STUDENT_EDIT_FORBIDDEN",
  "STUDENT_ARCHIVED",
  "NAME_INVALID",
  "PHONE_INVALID",
  "EMAIL_INVALID",
  "GENDER_INVALID",
  "TEXT_TOO_LONG",
  "ADMISSION_NUMBER_INVALID",
  "STUDENT_PHONE_TAKEN",
  "STUDENT_EMAIL_TAKEN",
  "ADMISSION_NUMBER_TAKEN",
  "GUARDIAN_EDIT_FORBIDDEN",
  "GUARDIAN_SCOPE_FORBIDDEN",
  "GUARDIAN_NOT_LINKED",
  "GUARDIAN_PHONE_TAKEN",
  "RELATIONSHIP_INVALID",
  "ADDRESS_INVALID",
  // B5
  "STUDENT_NOT_FOUND",
  "ADMISSION_FORBIDDEN",
  "ACCOUNT_NOT_FOUND",
  "ACCOUNT_AMBIGUOUS",
  "ACCOUNT_LINKED_ELSEWHERE",
  "MEMBERSHIP_BLOCKED",
  "RATE_LIMITED",
  // B12
  "PAYMENT_FORBIDDEN",
  "INVOICE_NOT_FOUND",
  "INVOICE_NOT_PAYABLE",
  "IDEMPOTENCY_KEY_REUSED",
  "AMOUNT_EXCEEDS_BALANCE",
  "PAYMENT_AMOUNT_INVALID",
  "PAYMENT_MODE_INVALID",
  "VALIDATION_FAILED",
]);

/**
 * The live lifecycle RPCs (`fn_set_student_review_status`, `fn_staff_give_notice`,
 * web 20261204090000) raise plain-text exceptions without a hint. Each known
 * message maps to a code with en.json copy (`staffStudents.codes.*`); the date
 * of NOTICE_DATE_TOO_EARLY is kept as a parameter. Unknown text is never shown
 * (QA UX-1): it gets the generic copy and goes to Sentry.
 */
const LIFECYCLE_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  // fn_set_student_review_status
  [/permission to change this student's status/i, "REVIEW_FORBIDDEN"],
  [/^this student is archived/i, "STUDENT_ARCHIVED"],
  [/^student is already /i, "STATUS_UNCHANGED"],
  [/can't be set here|can't be moved to .+ from here/i, "STATUS_CHANGE_INVALID"],
  [/^reason must be 500 characters/i, "REASON_TOO_LONG"],
  [/^give a reason for rejecting/i, "REJECT_REASON_REQUIRED"],
  [/has a bed allocation\. cancel it before rejecting/i, "STUDENT_HAS_ALLOCATION"],
  // fn_staff_give_notice
  [/permission to record a notice/i, "NOTICE_FORBIDDEN"],
  [/^allocation not found/i, "ALLOCATION_NOT_FOUND"],
  [/^student not found/i, "STUDENT_NOT_FOUND"],
  [/move-out date is required/i, "NOTICE_DATE_REQUIRED"],
  [/reason for leaving is required/i, "NOTICE_REASON_INVALID"],
  [/^remarks must be 1000 characters/i, "NOTICE_REMARKS_TOO_LONG"],
  [/notice has already been submitted/i, "NOTICE_EXISTS"],
  [/notice can only be given for an active allocation/i, "ALLOCATION_NOT_ACTIVE"],
  [/move-out date must be on or after/i, "NOTICE_DATE_TOO_EARLY"],
];

const LIFECYCLE_CODES = new Set(LIFECYCLE_PATTERNS.map(([, code]) => code));

/** A refused lifecycle RPC. `code` is null when the message is not a known one. */
export class StudentLifecycleError extends Error {
  readonly code: string | null;
  /** NOTICE_DATE_TOO_EARLY: the earliest allowed move-out date (YYYY-MM-DD). */
  readonly earliestDate: string | null;

  constructor(message: string) {
    super(message);
    this.name = "StudentLifecycleError";
    this.code = LIFECYCLE_PATTERNS.find(([re]) => re.test(message))?.[1] ?? null;
    this.earliestDate =
      this.code === "NOTICE_DATE_TOO_EARLY" ? (/(\d{4}-\d{2}-\d{2})/.exec(message)?.[1] ?? null) : null;
  }
}

/** The contract code of a failed call, if any. */
export function errorCode(e: unknown): string | null {
  if (e instanceof PendingRpcError) return e.hint;
  if (e instanceof EdgeFunctionError) return e.code;
  if (e instanceof StudentLifecycleError) return e.code;
  return null;
}

/** A calendar date (YYYY-MM-DD) as "20 Dec 2026", independent of the device zone. */
const calendarDate = makeFormatters(APP_LOCALE, "UTC").date;

/**
 * A user-facing message from en.json only: the localized contract / lifecycle
 * code, else offline or generic copy. Server text never reaches the screen
 * (QA UX-1); `reportUnexpectedStudentError` sends the unknown ones to Sentry.
 */
export function studentActionError(t: TFunction, e: unknown): string {
  if (isNotDeployedError(e)) return t("staffStudents.errors.notDeployed");
  const code = errorCode(e);
  if (code === "NOTICE_DATE_TOO_EARLY" && e instanceof StudentLifecycleError && e.earliestDate) {
    return t("staffStudents.codes.NOTICE_DATE_TOO_EARLY_ON", { date: calendarDate(`${e.earliestDate}T00:00:00Z`) });
  }
  if (code && (KNOWN_CODES.has(code) || LIFECYCLE_CODES.has(code))) return t(`staffStudents.codes.${code}`);
  return t(userErrorKey(e, "common.errorGeneric"));
}

/** `onError` of the Students mutations: a failure with no known code is a bug or an outage worth seeing. */
function reportUnexpectedStudentError(e: unknown, where: string): void {
  if (isNotDeployedError(e)) return;
  const code = errorCode(e);
  if (code && (KNOWN_CODES.has(code) || LIFECYCLE_CODES.has(code))) return;
  if (isNetworkError(e)) return;
  captureError(e, { where });
}

// ─── Lifecycle (live RPCs) ──────────────────────────────────────────────────

export function useSetReviewStatus() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { studentId: string; status: "APPLICANT" | "VERIFIED" | "REJECTED"; reason: string | null }) => {
      const { error } = await supabase.rpc("fn_set_student_review_status", {
        p_student_id: input.studentId,
        p_status: input.status,
        ...(input.reason ? { p_reason: input.reason } : {}),
      });
      if (error) throw new StudentLifecycleError(error.message);
    },
    onError: (e) => reportUnexpectedStudentError(e, "staff.students.reviewStatus"),
    onSettled: () => invalidateStaffDomains(qc, ["students"]),
  });
}

export function useStaffGiveNotice() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: { allocationId: string; date: string; reason: string; remarks: string }) => {
      const { error } = await supabase.rpc("fn_staff_give_notice", {
        p_allocation_id: input.allocationId,
        p_requested_move_out_date: input.date,
        p_reason: input.reason,
        ...(input.remarks ? { p_remarks: input.remarks } : {}),
      });
      if (error) throw new StudentLifecycleError(error.message);
    },
    onError: (e) => reportUnexpectedStudentError(e, "staff.students.giveNotice"),
    onSettled: () => invalidateStaffDomains(qc, ["students", "move-out"]),
  });
}

// ─── Pending backend items ──────────────────────────────────────────────────

/** B5 confirm_admission. `alreadyLinked` when another reviewer linked it first. */
export function useConfirmAdmission() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (studentId: string): Promise<{ alreadyLinked: boolean }> => {
      try {
        await confirmStudentAdmission(studentId);
        return { alreadyLinked: false };
      } catch (e) {
        if (errorCode(e) === "STUDENT_ALREADY_LINKED") return { alreadyLinked: true };
        throw e;
      }
    },
    onError: (e) => reportUnexpectedStudentError(e, "staff.students.confirmAdmission"),
    onSettled: () => invalidateStaffDomains(qc, ["students"]),
  });
}

export function useUpdateStudentDetails() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateStudentDetailsInput) => updateStudentDetails(input),
    onError: (e) => reportUnexpectedStudentError(e, "staff.students.updateStudent"),
    onSuccess: () => invalidateStaffDomains(qc, ["students", "kyc", "move-out"]),
  });
}

export function useUpdateGuardianDetails() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: UpdateGuardianDetailsInput) => updateGuardianDetails(input),
    onError: (e) => reportUnexpectedStudentError(e, "staff.students.updateGuardian"),
    onSuccess: () => invalidateStaffDomains(qc, ["students"]),
  });
}

/**
 * B12. `idempotencyKey` belongs to the payment intent: the sheet keeps it for
 * every retry of the same payload and makes a new one when the payload
 * changes. Never optimistic: dues / payments refetch after the answer.
 */
export function useRecordCashPayment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: ValidPayment & { idempotencyKey: string }): Promise<RecordCashPaymentResult> =>
      recordCashPayment({
        invoiceId: input.invoiceId,
        mode: input.mode,
        amountPaise: input.amountPaise,
        offlineReference: input.reference,
        chequeDate: input.chequeDate,
        notes: input.notes,
        idempotencyKey: input.idempotencyKey,
      }),
    onError: (e) => reportUnexpectedStudentError(e, "staff.students.recordCashPayment"),
    // Refresh on failure too: a timeout may still have recorded the payment.
    onSettled: () => invalidateStaffDomains(qc, ["finance", "students"]),
  });
}
