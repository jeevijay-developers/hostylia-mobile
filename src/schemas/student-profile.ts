/**
 * Student self-service profile: web `studentSelfProfileSchema`
 * (src/schemas/student.ts) plus the field validators of
 * src/components/student/profile/validators.ts, with the same regexes and
 * limits. The fields are split across `students` and `profiles`; the
 * students self-update RLS policy and the guard trigger let a student write
 * these columns, so this is where format is enforced (as on web).
 *
 * Messages are i18n keys (`profile.errors.*`), resolved by the form.
 */
import { z } from "zod";

import { emailSchema } from "@/schemas/auth";

export const MIN_STUDENT_AGE_YEARS = 10;
export const MAX_STUDENT_AGE_YEARS = 100;

/** Web `phoneSchema`: optional +, 8–15 digits, no leading 0. */
const PHONE_RE = /^\+?[1-9]\d{7,14}$/;
/** Web `indianMobileSchema`. */
const INDIAN_MOBILE_RE = /^(?:\+?91)?[6-9]\d{9}$/;
/** Web `fullNameSchema` character rule. */
const NAME_RE = /^\p{L}[\p{L}\s.'-]*$/u;
const PLACE_NAME_RE = /^\p{L}[\p{L}\s.'-]*$/u;
const PINCODE_RE = /^\d{6}$/;

export const GENDERS = ["MALE", "FEMALE", "OTHER"] as const;
export type Gender = (typeof GENDERS)[number];
export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"] as const;
export type BloodGroup = (typeof BLOOD_GROUPS)[number];

const yearsSince = (dob: Date) => (Date.now() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000);

/** "YYYY-MM-DD" read as a local calendar date (never shifted by the zone). */
function parseDateKey(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

// ─── Field validators (live + submit, web validators.ts) ────────────────────

/** Web `fullNameSchema` (2–80, letters . ' - and spaces). */
function isValidName(trimmed: string): boolean {
  return trimmed.length >= 2 && trimmed.length <= 80 && NAME_RE.test(trimmed);
}

export function requiredNameError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return "profile.errors.nameRequired";
  return isValidName(trimmed) ? null : "profile.errors.nameInvalid";
}

export function optionalNameError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return isValidName(trimmed) ? null : "profile.errors.nameInvalid";
}

export function placeNameError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return PLACE_NAME_RE.test(trimmed) ? null : "profile.errors.placeInvalid";
}

export function mobileNumberError(value: string, required: boolean): string | null {
  const trimmed = value.trim();
  if (!trimmed) return required ? "profile.errors.mobileRequired" : null;
  return INDIAN_MOBILE_RE.test(trimmed) ? null : "profile.errors.mobileInvalid";
}

export function pincodeFieldError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return PINCODE_RE.test(trimmed) ? null : "profile.errors.pincodeInvalid";
}

export function emailFieldError(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const parsed = emailSchema.safeParse(trimmed);
  return parsed.success ? null : (parsed.error.issues[0]?.message ?? "auth.emailInvalid");
}

/** Institute / course: only a value that is nothing but digits is refused (web). */
export function notPurelyNumericError(value: string, field: "institute" | "course"): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  return /^\d+$/.test(trimmed) ? `profile.errors.${field}Numeric` : null;
}

export function dobFieldError(value: string): string | null {
  if (!value) return null;
  const dob = parseDateKey(value);
  if (!dob) return "profile.errors.dobInvalid";
  if (dob > new Date()) return "profile.errors.dobFuture";
  const age = yearsSince(dob);
  return age < MIN_STUDENT_AGE_YEARS || age > MAX_STUDENT_AGE_YEARS ? "profile.errors.dobInvalid" : null;
}

/** Typed characters: digits or symbols in a name-type field. */
export function nameCharError(value: string): string | null {
  if (!value) return null;
  if (/\d/.test(value)) return "profile.errors.noDigits";
  if (!/^[\p{L}\s.'-]*$/u.test(value)) return "profile.errors.noSymbols";
  return null;
}

/** Typed characters: letters or symbols in a digits-only field. */
export function digitsOnlyCharError(value: string): string | null {
  if (!value) return null;
  if (/[a-zA-Z]/.test(value)) return "profile.errors.noLetters";
  if (!/^\d*$/.test(value)) return "profile.errors.digitsOnly";
  return null;
}

// ─── Submit schema (web studentSelfProfileSchema) ───────────────────────────

const optionalText = (max: number) => z.string().trim().max(max, "profile.errors.tooLong").optional().or(z.literal(""));

export const studentSelfProfileSchema = z.object({
  full_name: z.string().trim().min(2, "profile.errors.nameRequired").max(120, "profile.errors.tooLong"),
  phone: z.string().trim().regex(PHONE_RE, "profile.errors.mobileInvalid"),
  email: emailSchema.optional().or(z.literal("")),
  date_of_birth: z
    .string()
    .optional()
    .or(z.literal(""))
    .refine(
      (v) => {
        if (!v) return true;
        const dob = parseDateKey(v);
        if (!dob || dob > new Date()) return false;
        const age = yearsSince(dob);
        return age >= MIN_STUDENT_AGE_YEARS && age <= MAX_STUDENT_AGE_YEARS;
      },
      { message: "profile.errors.dobInvalid" },
    ),
  gender: z.enum(GENDERS).optional().or(z.literal("")),
  academic_institute: optionalText(160),
  course_name: optionalText(160),
  academic_year: optionalText(40),
  blood_group: z.enum(BLOOD_GROUPS).optional().or(z.literal("")),
  emergency_contact_name: optionalText(120),
  emergency_contact_number: z.string().trim().regex(PHONE_RE, "profile.errors.mobileInvalid").optional().or(z.literal("")),
  address: z
    .object({
      line1: optionalText(200),
      city: optionalText(80),
      state: optionalText(80),
      pincode: optionalText(12),
    })
    .optional(),
});

export type StudentSelfProfileInput = z.infer<typeof studentSelfProfileSchema>;
