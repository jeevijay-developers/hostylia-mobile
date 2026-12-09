/**
 * Pure rules of the staff Students module (web src/lib/property-students.ts,
 * student-detail.ts, students-access.ts, student-detail-access.ts and the
 * student schemas), kept free of React so they can be checked in isolation.
 *
 * Everything here is UI gating or input shaping: every action is re-checked
 * by its RPC / Edge Function and RLS decides what loads.
 */
import type { TFunction } from "i18next";
import {
  Archive,
  Bell,
  CircleCheck,
  CircleX,
  Clock,
  DoorOpen,
  Hourglass,
  ShieldCheck,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react-native";
import { z } from "zod";

import type { StatusTone } from "@/theme/status";

import type { StaffRole } from "../staff-scope";

// ─── Directory filters ──────────────────────────────────────────────────────

/** Web STUDENT_FILTERS (same order). ARCHIVED = soft-deleted (deleted_at set). */
export const STUDENT_FILTERS = [
  "ALL",
  "APPLICANT",
  "VERIFIED",
  "ACTIVE",
  "NOTICE_GIVEN",
  "MOVED_OUT",
  "REJECTED",
  "ARCHIVED",
] as const;
export type StudentFilter = (typeof STUDENT_FILTERS)[number];

export function parseStudentFilter(raw: string | string[] | undefined): StudentFilter | null {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.toUpperCase();
  return STUDENT_FILTERS.find((f) => f === value) ?? null;
}

/** Brief KPI deep links (`?attendance=`): today's status, unmarked = present. */
export type AttendanceFilter = "PRESENT" | "ABSENT";

export function parseAttendanceFilter(raw: string | string[] | undefined): AttendanceFilter | null {
  const value = (Array.isArray(raw) ? raw[0] : raw)?.toUpperCase();
  return value === "PRESENT" || value === "ABSENT" ? value : null;
}

/** Students tab views (`?view=`): directory, move-out notices, KYC queue. */
export type StudentsView = "directory" | "moveouts" | "kyc";

export function parseStudentsView(raw: string | string[] | undefined): StudentsView {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "moveouts" || value === "kyc" ? value : "directory";
}

export interface StudentCounts {
  total: number;
  applicant: number;
  verified: number;
  active: number;
  noticeGiven: number;
  movedOut: number;
  rejected: number;
  archived: number;
}

export function filterCount(counts: StudentCounts, filter: StudentFilter): number {
  switch (filter) {
    case "ALL":
      return counts.total;
    case "APPLICANT":
      return counts.applicant;
    case "VERIFIED":
      return counts.verified;
    case "ACTIVE":
      return counts.active;
    case "NOTICE_GIVEN":
      return counts.noticeGiven;
    case "MOVED_OUT":
      return counts.movedOut;
    case "REJECTED":
      return counts.rejected;
    case "ARCHIVED":
      return counts.archived;
  }
}

/** PostgREST's or() treats , ( ) as separators: keep them (and wildcards) out of a search term. */
export function sanitizeSearch(q: string): string {
  return q.replace(/[,()*%\\]/g, " ").trim();
}

// ─── Status visuals (colour + icon, web StudentStatusPill) ──────────────────

const STATUS_VISUAL: Readonly<Record<string, { tone: StatusTone; icon: LucideIcon }>> = {
  APPLICANT: { tone: "info", icon: Clock },
  VERIFIED: { tone: "brand", icon: ShieldCheck },
  ACTIVE: { tone: "success", icon: CircleCheck },
  NOTICE_GIVEN: { tone: "warning", icon: Bell },
  MOVED_OUT: { tone: "neutral", icon: DoorOpen },
  REJECTED: { tone: "danger", icon: CircleX },
  ARCHIVED: { tone: "neutral", icon: Archive },
};

export function studentStatusVisual(status: string): { tone: StatusTone; icon: LucideIcon } {
  return STATUS_VISUAL[status] ?? { tone: "neutral", icon: Clock };
}

export function studentStatusLabel(t: TFunction, status: string): string {
  return t(`staffStudents.status.${status}`, {
    defaultValue: status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, " "),
  });
}

// ─── Stays ──────────────────────────────────────────────────────────────────

/** Allocation states that hold a bed (web BED_HOLDING = pending + LIVE_STAY). */
export const BED_HOLDING: readonly string[] = [
  "PENDING_AGREEMENT",
  "PENDING_PAYMENT",
  "ACTIVE",
  "NOTICE_GIVEN",
  "MOVE_OUT_INSPECTION",
];

export interface StayBed {
  code: string;
  room: { room_number: string } | null;
  floor: { name: string | null; floor_number: number | null } | null;
  block: { name: string } | null;
}

/** "Block A · Floor 1 · Room 101 · Bed B1" (only the parts that exist). */
export function stayLocation(t: TFunction, bed: StayBed | null): string | null {
  if (!bed) return null;
  const floor =
    bed.floor?.name ??
    (bed.floor?.floor_number != null ? t("staffStudents.stay.floor", { n: bed.floor.floor_number }) : null);
  return [
    bed.block?.name ? t("staffStudents.stay.block", { name: bed.block.name }) : null,
    floor,
    bed.room?.room_number ? t("staffStudents.stay.room", { n: bed.room.room_number }) : null,
    t("staffStudents.stay.bed", { code: bed.code }),
  ]
    .filter((p): p is string => !!p)
    .join(" · ");
}

// ─── Dues ───────────────────────────────────────────────────────────────────

/** Owed = still carrying a balance (web OWED_INVOICE_STATUSES / OPEN_INVOICE). */
export const OWED_INVOICE_STATUSES: readonly string[] = ["ISSUED", "PARTIALLY_PAID", "OVERDUE", "PARTIALLY_REFUNDED"];
/** Billed = any issued invoice, paid or not (web BILLED_INVOICE). */
export const BILLED_INVOICE_STATUSES: readonly string[] = [...OWED_INVOICE_STATUSES, "PAID", "REFUNDED"];
/** record_manual_payment's status guard: only these accept an offline payment. */
export const PAYABLE_INVOICE_STATUSES: readonly string[] = ["ISSUED", "PARTIALLY_PAID", "OVERDUE"];

export type DuesState =
  | { kind: "DUE"; paise: number }
  | { kind: "PAID" }
  | { kind: "SETTLED" }
  | { kind: "NOT_BILLED" };

/** Web directory dues cell: owed > 0 → due; billed and nothing owed → paid / settled; else not billed. */
export function duesState(
  invoices: ReadonlyArray<{ status: string; balance_paise: number }>,
  studentStatus: string,
): DuesState {
  if (invoices.length === 0) return { kind: "NOT_BILLED" };
  const owed = invoices
    .filter((i) => OWED_INVOICE_STATUSES.includes(i.status) && i.balance_paise > 0)
    .reduce((sum, i) => sum + i.balance_paise, 0);
  if (owed > 0) return { kind: "DUE", paise: owed };
  return studentStatus === "MOVED_OUT" ? { kind: "SETTLED" } : { kind: "PAID" };
}

// ─── Permissions (web student-detail-access.ts / students-access.ts) ────────

export interface StudentPermissions {
  /** List + detail at all (warden: students_view; web page refusal). */
  canView: boolean;
  /** Edit details (B11). Warden: students_edit. */
  canEdit: boolean;
  /** Verify / back to applicant / reject / restore. Warden: students_edit. */
  canChangeStatus: boolean;
  /** Record move-out notice (+ move-out on web). Warden: allocations_edit. */
  canMoveOut: boolean;
  /** Record an offline payment (B12). Warden: Cash collection on (payments_create + invoices_view). */
  canRecordPayment: boolean;
  /** Dues + invoices. Warden: "View dues" (invoices_view, off by default). */
  canViewDues: boolean;
  /** Payments + receipts. Hostel Admin only on this screen (payments_view is never a Warden key: PRM1). */
  canViewPayments: boolean;
  /** KYC tab (any warden of the property). */
  canViewKyc: boolean;
  /** Approve / reject KYC (warden_can_write_scope, not a key). */
  canReviewKyc: boolean;
  /** Edit the primary guardian. Warden: students_edit (web canEditGuardian). */
  canEditGuardian: boolean;
  /** Confirm & link account (B5 confirm_admission; any in-scope warden). */
  canLinkAccount: boolean;
  /** Attendance tab. Warden: attendance_view. */
  canViewAttendance: boolean;
  /** Complaints tab. Warden: complaints. */
  canViewComplaints: boolean;
  /** Gate passes tab (mobile addition). Warden: gate_passes_view. */
  canViewGatePasses: boolean;
}

/**
 * Hostel Admin: everything. Warden: web wardenStudentDetailPermissions over the
 * warden-permissions port (`can` already applies the role defaults). Under the
 * staff permission catalog (PRM1, 20261209090100) a Warden's only finance keys
 * are the optional Cash collection pair (owner decision 2026-12-09, both off by
 * default): "View dues" (invoices_view) shows dues + invoices, and "Collect"
 * (payments_create, which requires View dues) adds Record payment (B12; the
 * sheet gets canShareReceipt=false because payments_view is never a Warden key —
 * the receipt still reaches the student and guardians). Payment history,
 * deposit ledger, fee plans and refunds stay off for a Warden.
 */
export function studentPermissions(role: StaffRole, can: (key: string) => boolean): StudentPermissions {
  if (role === "HOSTEL_ADMIN") {
    return {
      canView: true,
      canEdit: true,
      canChangeStatus: true,
      canMoveOut: true,
      canRecordPayment: true,
      canViewDues: true,
      canViewPayments: true,
      canViewKyc: true,
      canReviewKyc: true,
      canEditGuardian: true,
      canLinkAccount: true,
      canViewAttendance: true,
      canViewComplaints: true,
      canViewGatePasses: true,
    };
  }
  return {
    canView: can("students_view"),
    canEdit: can("students_edit"),
    canChangeStatus: can("students_edit"),
    canMoveOut: can("allocations_edit"),
    canRecordPayment: can("payments_create") && can("invoices_view"),
    canViewDues: can("invoices_view"),
    canViewPayments: false,
    canViewKyc: true,
    canReviewKyc: true,
    canEditGuardian: can("students_edit"),
    canLinkAccount: true,
    canViewAttendance: can("attendance_view"),
    canViewComplaints: can("complaints"),
    canViewGatePasses: can("gate_passes_view"),
  };
}

// ─── Lifecycle moves (fn_set_student_review_status) ─────────────────────────

export type ReviewMove = "VERIFY" | "UNVERIFY" | "REJECT" | "RESTORE";

/** The moves valid from `status` (the RPC re-validates every transition). */
export function reviewMoves(status: string): ReviewMove[] {
  switch (status) {
    case "APPLICANT":
      return ["VERIFY", "REJECT"];
    case "VERIFIED":
      return ["UNVERIFY", "REJECT"];
    case "REJECTED":
      return ["RESTORE"];
    default:
      return [];
  }
}

export function reviewTarget(move: ReviewMove): "APPLICANT" | "VERIFIED" | "REJECTED" {
  if (move === "VERIFY") return "VERIFIED";
  if (move === "REJECT") return "REJECTED";
  return "APPLICANT";
}

/** web studentReviewStatusSchema: a rejection needs a reason of 3–500 chars. */
export const rejectReasonSchema = z
  .string()
  .trim()
  .min(3, "staffStudents.errors.rejectReasonShort")
  .max(500, "staffStudents.errors.reasonLong");

// ─── Move-out notice (fn_staff_give_notice) ─────────────────────────────────

/** "YYYY-MM-DD" ± days, calendar arithmetic in UTC. */
export function addIsoDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Earliest move-out date fn_staff_give_notice accepts:
 * GREATEST(COALESCE(lock_in_until, today), today + notice_period_days), where
 * `today` is the RPC's IST date (`now() AT TIME ZONE 'Asia/Kolkata'`).
 */
export function earliestNoticeDate(todayIst: string, noticePeriodDays: number | null, lockInUntil: string | null): string {
  const withNotice = addIsoDays(todayIst, Math.max(0, noticePeriodDays ?? 0));
  const lockIn = lockInUntil ?? todayIst;
  return withNotice > lockIn ? withNotice : lockIn;
}

/** web staffGiveNoticeSchema (giveNoticeSchema + staff reason wording). */
export const staffNoticeSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "staffStudents.notice.errors.date"),
  reason: z.string().trim().min(3, "staffStudents.notice.errors.reason").max(500, "staffStudents.errors.reasonLong"),
  remarks: z.string().trim().max(1000, "staffStudents.notice.errors.remarks"),
});

// ─── Offline payment (B12, web RecordPaymentDialog) ─────────────────────────

export const OFFLINE_PAYMENT_MODES = ["CASH", "UPI", "BANK_TRANSFER", "CHEQUE", "OTHER"] as const;
export type OfflinePaymentMode = (typeof OFFLINE_PAYMENT_MODES)[number];
/** Modes where a transaction / UTR / cheque number must be captured. */
export const MODES_NEEDING_REFERENCE: readonly OfflinePaymentMode[] = ["UPI", "BANK_TRANSFER", "CHEQUE"];
/** ₹1 crore in paise: the largest single amount web accepts. */
export const MAX_AMOUNT_PAISE = 1_000_000_000;

const RUPEES_TEXT = /^\d{1,8}(\.\d{1,2})?$/;

/** "4500.5" → 450050 paise without float error; "" → 0; invalid → null. */
export function rupeesTextToPaise(value: string): number | null {
  const v = value.trim();
  if (!v) return 0;
  if (!RUPEES_TEXT.test(v)) return null;
  const [whole, frac = ""] = v.split(".");
  return Number(whole) * 100 + Number(`${frac}00`.slice(0, 2));
}

/** 450050 → "4500.50", 450000 → "4500". */
export function paiseToRupeesText(paise: number): string {
  const whole = Math.floor(paise / 100);
  const frac = paise % 100;
  return frac === 0 ? String(whole) : `${whole}.${String(frac).padStart(2, "0")}`;
}

export interface PaymentDraft {
  invoiceId: string;
  amountText: string;
  mode: OfflinePaymentMode;
  reference: string;
  chequeDate: string;
  notes: string;
}

export type PaymentField = "invoiceId" | "amountText" | "reference" | "chequeDate" | "notes";

export interface ValidPayment {
  invoiceId: string;
  amountPaise: number;
  mode: OfflinePaymentMode;
  reference: string | null;
  chequeDate: string | null;
  notes: string | null;
}

/** Field errors (i18n keys) for a payment draft against the chosen invoice's balance. */
export function validatePayment(
  draft: PaymentDraft,
  balancePaise: number | null,
): { errors: Partial<Record<PaymentField, string>>; value: ValidPayment | null } {
  const errors: Partial<Record<PaymentField, string>> = {};
  if (!draft.invoiceId || balancePaise === null) errors.invoiceId = "staffStudents.pay.errors.invoice";
  const paise = rupeesTextToPaise(draft.amountText);
  if (paise === null) errors.amountText = "staffStudents.pay.errors.amountFormat";
  else if (paise < 1) errors.amountText = "staffStudents.pay.errors.amountRequired";
  else if (paise > MAX_AMOUNT_PAISE) errors.amountText = "staffStudents.pay.errors.amountMax";
  else if (balancePaise !== null && paise > balancePaise) errors.amountText = "staffStudents.pay.errors.amountOverBalance";
  const reference = draft.mode === "CASH" ? "" : draft.reference.trim();
  if (MODES_NEEDING_REFERENCE.includes(draft.mode) && !reference) {
    errors.reference =
      draft.mode === "CHEQUE" ? "staffStudents.pay.errors.chequeNumber" : "staffStudents.pay.errors.reference";
  } else if (reference.length > 120) {
    errors.reference = "staffStudents.pay.errors.referenceLong";
  }
  if (draft.mode === "CHEQUE" && !/^\d{4}-\d{2}-\d{2}$/.test(draft.chequeDate)) {
    errors.chequeDate = "staffStudents.pay.errors.chequeDate";
  }
  if (draft.notes.trim().length > 500) errors.notes = "staffStudents.pay.errors.notesLong";
  if (Object.keys(errors).length > 0 || paise === null) return { errors, value: null };
  return {
    errors,
    value: {
      invoiceId: draft.invoiceId,
      amountPaise: paise,
      mode: draft.mode,
      reference: reference || null,
      chequeDate: draft.mode === "CHEQUE" ? draft.chequeDate : null,
      notes: draft.notes.trim() || null,
    },
  };
}

// ─── Phone / identity (web normalizeIndianPhone / displayIndianPhone) ───────

/** Bare 10 digits → +91…; a leading + is kept; any other digits → + digits. */
export function normalizeIndianPhone(phone: string): string {
  const trimmed = phone.trim();
  if (trimmed.startsWith("+")) return trimmed;
  const digits = trimmed.replace(/\D/g, "");
  return digits.length === 10 ? `+91${digits}` : `+${digits}`;
}

/** "+919876543210" → "9876543210" (other countries as stored). */
export function displayIndianPhone(phone: string): string {
  const trimmed = phone.trim();
  if (trimmed.startsWith("+91") && trimmed.length === 13) return trimmed.slice(3);
  if (trimmed.startsWith("91") && trimmed.length === 12) return trimmed.slice(2);
  return trimmed;
}

export function telHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, "")}`;
}

/** E.164 after normalisation (contract B11 phone rule). */
export function isValidE164(phone: string): boolean {
  return /^\+[1-9][0-9]{7,14}$/.test(phone);
}

// ─── Edit form (B11, web studentDetailsSchema + guardian fields) ────────────

export interface StudentEditDraft {
  fullName: string;
  admissionNumber: string;
  phone: string;
  email: string;
  dateOfBirth: string;
  gender: "" | "MALE" | "FEMALE" | "OTHER";
  institute: string;
  course: string;
  academicYear: string;
}

export interface GuardianEditDraft {
  fullName: string;
  phone: string;
  email: string;
  relationship: string;
  occupation: string;
  line1: string;
  city: string;
  state: string;
  pincode: string;
}

export type StudentEditField = keyof StudentEditDraft;
export type GuardianEditField = keyof GuardianEditDraft;

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const ADMISSION = /^[A-Za-z0-9][A-Za-z0-9\-/_.]*$/;

/** Field errors (i18n keys) matching fn_update_student_details' validation. */
export function validateStudentDraft(d: StudentEditDraft): Partial<Record<StudentEditField, string>> {
  const e: Partial<Record<StudentEditField, string>> = {};
  const name = d.fullName.trim();
  if (name.length < 2 || name.length > 120) e.fullName = "staffStudents.edit.errors.name";
  const admission = d.admissionNumber.trim();
  if (admission && (admission.length > 40 || !ADMISSION.test(admission))) {
    e.admissionNumber = "staffStudents.edit.errors.admission";
  }
  if (d.phone.trim() && !isValidE164(normalizeIndianPhone(d.phone))) e.phone = "staffStudents.edit.errors.phone";
  const email = d.email.trim();
  if (email && (email.length > 255 || !EMAIL.test(email))) e.email = "staffStudents.edit.errors.email";
  if (d.institute.trim().length > 160) e.institute = "staffStudents.edit.errors.textLong";
  if (d.course.trim().length > 160) e.course = "staffStudents.edit.errors.textLong";
  if (d.academicYear.trim().length > 40) e.academicYear = "staffStudents.edit.errors.yearLong";
  return e;
}

/** Field errors (i18n keys) matching fn_update_guardian_details' validation. */
export function validateGuardianDraft(d: GuardianEditDraft): Partial<Record<GuardianEditField, string>> {
  const e: Partial<Record<GuardianEditField, string>> = {};
  const name = d.fullName.trim();
  if (name.length < 2 || name.length > 80) e.fullName = "staffStudents.edit.errors.guardianName";
  if (!isValidE164(normalizeIndianPhone(d.phone))) e.phone = "staffStudents.edit.errors.phone";
  const email = d.email.trim();
  if (email && (email.length > 255 || !EMAIL.test(email))) e.email = "staffStudents.edit.errors.email";
  const rel = d.relationship.trim();
  if (rel.length < 2 || rel.length > 60) e.relationship = "staffStudents.edit.errors.relationship";
  if (d.occupation.trim().length > 120) e.occupation = "staffStudents.edit.errors.textLong";
  if (d.line1.trim().length > 200) e.line1 = "staffStudents.edit.errors.textLong";
  if (d.city.trim().length > 80) e.city = "staffStudents.edit.errors.textLong";
  if (d.state.trim().length > 80) e.state = "staffStudents.edit.errors.textLong";
  if (!/^([0-9]{6})?$/.test(d.pincode.trim())) e.pincode = "staffStudents.edit.errors.pincode";
  return e;
}

/** The guardian address the RPC accepts: only line1 / city / state / pincode strings, or null. */
export function guardianAddressPayload(d: GuardianEditDraft): Record<string, string> | null {
  const address = {
    line1: d.line1.trim(),
    city: d.city.trim(),
    state: d.state.trim(),
    pincode: d.pincode.trim(),
  };
  return Object.values(address).some((v) => v.length > 0) ? address : null;
}

/** Reads a stored guardians.address jsonb into the four editable strings. */
export function readGuardianAddress(raw: unknown): Pick<GuardianEditDraft, "line1" | "city" | "state" | "pincode"> {
  const obj = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const str = (k: string) => (typeof obj[k] === "string" ? (obj[k] as string) : "");
  return { line1: str("line1"), city: str("city"), state: str("state"), pincode: str("pincode") };
}

// ─── KYC summary (web summarizeKyc) ─────────────────────────────────────────

export interface KycSummary {
  verified: number;
  total: number;
  key: "pending" | "rejected" | "verified" | "review";
  tone: StatusTone;
  icon: LucideIcon;
}

export function summarizeKyc(docs: ReadonlyArray<{ verification_status: string }>): KycSummary {
  const total = docs.length;
  const verified = docs.filter((d) => d.verification_status === "VERIFIED").length;
  if (total === 0) return { verified, total, key: "pending", tone: "warning", icon: Clock };
  if (docs.some((d) => d.verification_status === "REJECTED")) {
    return { verified, total, key: "rejected", tone: "danger", icon: TriangleAlert };
  }
  if (verified === total) return { verified, total, key: "verified", tone: "success", icon: ShieldCheck };
  return { verified, total, key: "review", tone: "info", icon: Hourglass };
}

// ─── Attendance (web useStudentAttendance) ──────────────────────────────────

export const ATTENDANCE_WINDOW_DAYS = 30;

export interface AttendanceRowIn {
  attendance_date: string;
  session: string;
  status: string;
  marked_at: string;
  notes: string | null;
}

export interface AttendanceSummary {
  days: Array<{ date: string; status: string; session: string; notes: string | null }>;
  counts: { PRESENT: number; ABSENT: number; LATE: number; ON_LEAVE: number };
  /** (Present + Late) / (Present + Late + Absent), null when nothing was marked. */
  pct: number | null;
}

/** One status per day (the DAILY session, else the latest mark), newest first. */
export function summarizeAttendance(rows: readonly AttendanceRowIn[]): AttendanceSummary {
  const byDay = new Map<string, AttendanceRowIn>();
  for (const r of rows) {
    const prev = byDay.get(r.attendance_date);
    if (!prev) {
      byDay.set(r.attendance_date, r);
      continue;
    }
    if (prev.session === "DAILY") continue;
    if (r.session === "DAILY" || r.marked_at > prev.marked_at) byDay.set(r.attendance_date, r);
  }
  const days = [...byDay.values()]
    .sort((a, b) => (a.attendance_date < b.attendance_date ? 1 : -1))
    .map((r) => ({ date: r.attendance_date, status: r.status, session: r.session, notes: r.notes }));
  const counts = { PRESENT: 0, ABSENT: 0, LATE: 0, ON_LEAVE: 0 };
  for (const d of days) {
    if (d.status === "PRESENT" || d.status === "ABSENT" || d.status === "LATE" || d.status === "ON_LEAVE") {
      counts[d.status] += 1;
    }
  }
  const base = counts.PRESENT + counts.LATE + counts.ABSENT;
  return { days, counts, pct: base > 0 ? Math.round(((counts.PRESENT + counts.LATE) / base) * 100) : null };
}

/** April 1 of the Indian financial year containing `today` ("YYYY-MM-DD"). */
export function financialYearStart(today: string): string {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  return `${month >= 4 ? year : year - 1}-04-01`;
}
