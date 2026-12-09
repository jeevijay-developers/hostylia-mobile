/**
 * Auth input schemas — the same rules as web
 * hostylia-residence-hub/src/schemas/auth.ts (login subset only: there is no
 * in-app sign-up, V6). Keep the regexes and limits identical so a value the web
 * accepts is accepted here and vice versa.
 *
 * Messages are i18n keys (resolved with `t()` by the form), not English text.
 */
import { z } from "zod";

/** Web `indianMobileSchema`: 10 digits starting 6–9, optional "+91" / "91" prefix. */
const INDIAN_MOBILE_RE = /^(?:\+?91)?([6-9]\d{9})$/;

/**
 * Web `normalizeIndianMobile`: the canonical "+91XXXXXXXXXX", or null when the
 * value is not a valid Indian mobile. Spaces and dashes typed by the user are
 * stripped first (the web field filters them on keystroke).
 */
export function normalizeIndianMobile(input: string): string | null {
  const compact = input.trim().replace(/[\s-]/g, "");
  const match = INDIAN_MOBILE_RE.exec(compact);
  return match ? `+91${match[1]}` : null;
}

/** Web `sanitizePhoneKeystroke`, for the +91-prefixed field: digits only, max 10. */
export function sanitizePhoneKeystroke(input: string): string {
  const digits = input.replace(/\D/g, "");
  // A pasted "+91 98765 43210" / "919876543210" keeps the last 10 digits.
  return digits.length > 10 && digits.startsWith("91") ? digits.slice(2, 12) : digits.slice(0, 10);
}

/** Outputs "+91XXXXXXXXXX" (web `indianMobileField`). */
export const indianMobileSchema = z
  .string()
  .trim()
  .min(1, "auth.phoneRequired")
  .transform((value, ctx) => {
    const normalized = normalizeIndianMobile(value);
    if (!normalized) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "auth.phoneRequired" });
      return z.NEVER;
    }
    return normalized;
  });

/** Web `emailSchema`. */
export const emailSchema = z
  .string()
  .trim()
  .email("auth.emailInvalid")
  .max(255, "auth.emailTooLong");

/** Web `passwordSchema`. */
export const passwordSchema = z
  .string()
  .min(8, "auth.passwordMin8")
  .max(128, "auth.passwordTooLong");

/** Web `otpCodeSchema`. */
export const otpCodeSchema = z.string().regex(/^\d{6}$/, "auth.otpIncomplete");

export const phoneLoginSchema = z.object({ phone: indianMobileSchema });

export const emailLoginSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
});

export const otpVerifySchema = z.object({
  phone: indianMobileSchema,
  token: otpCodeSchema,
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

/**
 * Web `changePasswordSchema`: current password entered, new password per
 * `passwordSchema`, confirmation matches, and the new one differs from the
 * current one.
 */
export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "password.errors.currentRequired"),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "password.errors.mismatch",
    path: ["confirmPassword"],
  })
  .refine((d) => d.password !== d.currentPassword, {
    message: "password.errors.sameAsCurrent",
    path: ["password"],
  });

export type PhoneLoginInput = z.infer<typeof phoneLoginSchema>;
export type EmailLoginInput = z.infer<typeof emailLoginSchema>;
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

/** First issue's message key, for a single inline form error. */
export function firstIssueKey(error: z.ZodError): string {
  return error.issues[0]?.message ?? "common.errorGeneric";
}
