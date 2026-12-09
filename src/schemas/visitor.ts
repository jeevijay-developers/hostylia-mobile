/**
 * Visitor registration by staff: the one schema, ported from web
 * `createVisitorSchema` (operations.functions.ts: name 2–120, phone 6–20,
 * purpose 2–200, all trimmed) plus `isExpectedYearValid` (the expected date,
 * when given, must fall in the current year or the next one; the web date
 * input is limited to the current year). Messages are i18n keys.
 */
import { z } from "zod";

export const VISITOR_NAME_MAX = 120;
export const VISITOR_PHONE_MAX = 20;
export const VISITOR_PURPOSE_MAX = 200;

/** Web isExpectedYearValid on the expected instant (device year, like the web date input). */
export function isExpectedYearValid(value: Date, now: Date = new Date()): boolean {
  if (Number.isNaN(value.getTime())) return false;
  const year = value.getFullYear();
  const currentYear = now.getFullYear();
  return year >= currentYear && year <= currentYear + 1;
}

export const visitorRegisterSchema = z.object({
  hostStudentId: z.string().uuid("staffGate.register.errors.host"),
  name: z
    .string()
    .trim()
    .min(2, "staffGate.register.errors.name")
    .max(VISITOR_NAME_MAX, "staffGate.register.errors.name"),
  phone: z
    .string()
    .trim()
    .min(6, "staffGate.register.errors.phone")
    .max(VISITOR_PHONE_MAX, "staffGate.register.errors.phone"),
  purpose: z
    .string()
    .trim()
    .min(2, "staffGate.register.errors.purpose")
    .max(VISITOR_PURPOSE_MAX, "staffGate.register.errors.purpose"),
  expectedAt: z
    .date()
    .nullable()
    .refine((d) => d === null || isExpectedYearValid(d), "staffGate.register.errors.expected"),
});

export type VisitorRegisterInput = z.input<typeof visitorRegisterSchema>;
export type VisitorRegisterValues = z.output<typeof visitorRegisterSchema>;

export type VisitorField = "hostStudentId" | "name" | "phone" | "purpose" | "expectedAt";

/** First i18n message key per field, for inline errors. */
export function visitorFieldErrors(error: z.ZodError): Partial<Record<VisitorField, string>> {
  const out: Partial<Record<VisitorField, string>> = {};
  for (const issue of error.issues) {
    const field = issue.path[0];
    if (
      (field === "hostStudentId" ||
        field === "name" ||
        field === "phone" ||
        field === "purpose" ||
        field === "expectedAt") &&
      out[field] === undefined
    ) {
      out[field] = issue.message;
    }
  }
  return out;
}
