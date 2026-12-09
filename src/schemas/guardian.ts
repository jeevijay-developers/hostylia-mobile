/**
 * Parent "Edit profile": web `guardianSelfEditSchema` (src/schemas/guardian.ts),
 * a self-service update of the guardian's own `guardians` row.
 *
 * - Name: web `fullNameSchema` (2–80, letters . ' - and spaces).
 * - Email, occupation (≤ 120) and the address (line1 ≤ 200, city / state ≤ 80,
 *   pincode ≤ 12; web `addressSchema`) are optional.
 * - `phone` is NOT here: it is the sign-in identity and staff-only (web
 *   `updateGuardianPhone`, audited). Relationship and portal access live on
 *   the per-child link and are staff-controlled. The DB trigger
 *   `fn_guardians_guard_self_update` rejects a self-edit touching phone,
 *   tenant, profile, portal access, status or deletion.
 *
 * Messages are i18n keys, resolved by the form.
 */
import { z } from "zod";

import { emailSchema } from "@/schemas/auth";

const NAME_RE = /^\p{L}[\p{L}\s.'-]*$/u;
const optionalText = (max: number) => z.string().trim().max(max, "parentProfile.errors.tooLong");

export const guardianSelfEditSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "parentProfile.errors.nameRequired")
    .max(80, "parentProfile.errors.tooLong")
    .regex(NAME_RE, "parentProfile.errors.nameInvalid"),
  email: emailSchema.optional().or(z.literal("")),
  occupation: optionalText(120).optional().or(z.literal("")),
  address: z
    .object({
      line1: optionalText(200),
      city: optionalText(80),
      state: optionalText(80),
      pincode: optionalText(12),
    })
    .optional(),
});

export type GuardianSelfEditInput = z.infer<typeof guardianSelfEditSchema>;
export type GuardianEditField = "fullName" | "email" | "occupation" | "line1" | "city" | "state" | "pincode";
