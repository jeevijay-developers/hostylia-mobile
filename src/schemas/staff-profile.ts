/**
 * Warden self-service profile edit: web `wardenProfileEditSchema`
 * (src/schemas/profile.ts) with the same rules: full name 2–80 letters
 * . ' -, phone / emergency number / alternate phone as web `phoneSchema`
 * (optional +, 8–15 digits, no leading 0), email required, emergency
 * contact name 2–120, optional DOB / gender / blood group / address
 * (line1 ≤ 200, city / state ≤ 80, pincode ≤ 12). Written to the caller's own
 * `profiles` row (self-update RLS); role, property, block and employee ID are
 * never editable here.
 *
 * Messages are i18n keys (`staffProfile.errors.*`, `auth.*`), resolved by the form.
 */
import { z } from "zod";

import { emailSchema } from "@/schemas/auth";
import { BLOOD_GROUPS, GENDERS } from "@/schemas/student-profile";

const PHONE_RE = /^\+?[1-9]\d{7,14}$/;
const NAME_RE = /^\p{L}[\p{L}\s.'-]*$/u;

const phone = z.string().trim().regex(PHONE_RE, "staffProfile.errors.phoneInvalid");
const optionalText = (max: number) => z.string().trim().max(max, "staffProfile.errors.tooLong");

export const staffProfileEditSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "staffProfile.errors.nameRequired")
    .max(80, "staffProfile.errors.tooLong")
    .regex(NAME_RE, "staffProfile.errors.nameInvalid"),
  phone,
  email: emailSchema,
  emergencyContactName: z
    .string()
    .trim()
    .min(2, "staffProfile.errors.emergencyNameRequired")
    .max(120, "staffProfile.errors.tooLong"),
  emergencyContactNumber: phone,
  alternatePhone: phone.optional().or(z.literal("")),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "staffProfile.errors.dobInvalid")
    .optional()
    .or(z.literal("")),
  gender: z.enum(GENDERS).optional(),
  bloodGroup: z.enum(BLOOD_GROUPS).optional(),
  address: z
    .object({
      line1: optionalText(200),
      city: optionalText(80),
      state: optionalText(80),
      pincode: optionalText(12),
    })
    .optional(),
});

export type StaffProfileEditInput = z.infer<typeof staffProfileEditSchema>;
export type StaffProfileField = keyof StaffProfileEditInput | "line1" | "city" | "state" | "pincode";

/**
 * Hostel Admin / Accountant self-service edit (web `adminProfileEditSchema` /
 * `accountantProfileEditSchema`, src/schemas/profile.ts): email is the
 * auth-controlled login and never edited here; phone is required, emergency
 * contact and the rest are optional. The Accountant also edits the address; the Admin's
 * profile has no address (web admin profile page). Role, property and
 * employee ID are never editable.
 */
const optionalPhone = phone.optional().or(z.literal(""));
const officeProfileBase = {
  fullName: staffProfileEditSchema.shape.fullName,
  phone,
  alternatePhone: optionalPhone,
  dateOfBirth: staffProfileEditSchema.shape.dateOfBirth,
  gender: z.enum(GENDERS).optional(),
  bloodGroup: z.enum(BLOOD_GROUPS).optional(),
  emergencyContactName: optionalText(120).optional().or(z.literal("")),
  emergencyContactNumber: optionalPhone,
};

export const adminProfileEditSchema = z.object(officeProfileBase);
export type AdminProfileEditInput = z.infer<typeof adminProfileEditSchema>;

export const accountantProfileEditSchema = z.object({
  ...officeProfileBase,
  address: staffProfileEditSchema.shape.address,
});
export type AccountantProfileEditInput = z.infer<typeof accountantProfileEditSchema>;

/** Which self-service form a staff member gets (web: one per role). */
export type ProfileRole = "WARDEN" | "HOSTEL_ADMIN" | "ACCOUNTANT";

/** What each role's form edits (the screen hides the rest). */
export function profileFormRules(role: ProfileRole): {
  isEmailEditable: boolean;
  hasAddress: boolean;
  /** Emergency name and number are required (warden only). Phone always is. */
  isContactRequired: boolean;
} {
  return {
    isEmailEditable: role === "WARDEN",
    hasAddress: role !== "HOSTEL_ADMIN",
    isContactRequired: role === "WARDEN",
  };
}
