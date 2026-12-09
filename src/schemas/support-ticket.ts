/**
 * Hostylia support tickets raised by a Hostel Admin (web src/schemas/support-ticket.ts):
 * the same enums, lengths and rules. Messages are i18n keys, resolved by the forms.
 */
import { z } from "zod";

export const supportTicketCategorySchema = z.enum([
  "TECHNICAL_ISSUE",
  "LOGIN_AUTH",
  "FINANCE_BILLING",
  "GATE_PASS",
  "ATTENDANCE",
  "COMPLAINTS",
  "REPORTS",
  "STUDENT_MANAGEMENT",
  "OTHER",
]);
export type SupportTicketCategory = z.infer<typeof supportTicketCategorySchema>;

export const supportTicketPrioritySchema = z.enum(["LOW", "MEDIUM", "HIGH", "URGENT"]);
export type SupportTicketPriority = z.infer<typeof supportTicketPrioritySchema>;

export const supportTicketStatusSchema = z.enum(["OPEN", "IN_PROGRESS", "WAITING_FOR_ADMIN", "RESOLVED", "CLOSED"]);
export type SupportTicketStatus = z.infer<typeof supportTicketStatusSchema>;

export const SUPPORT_SUBJECT_MIN = 3;
export const SUPPORT_SUBJECT_MAX = 200;
export const SUPPORT_DESCRIPTION_MIN = 10;
export const SUPPORT_DESCRIPTION_MAX = 5000;
export const SUPPORT_MESSAGE_MAX = 5000;

/** Web createSupportTicketSchema (the "New ticket" form). */
export const createSupportTicketSchema = z.object({
  tenant_id: z.string().uuid(),
  subject: z
    .string()
    .trim()
    .min(SUPPORT_SUBJECT_MIN, "support.form.errors.subject")
    .max(SUPPORT_SUBJECT_MAX, "support.form.errors.subjectLong"),
  category: supportTicketCategorySchema,
  priority: supportTicketPrioritySchema.default("MEDIUM"),
  description: z
    .string()
    .trim()
    .min(SUPPORT_DESCRIPTION_MIN, "support.form.errors.description")
    .max(SUPPORT_DESCRIPTION_MAX, "support.form.errors.descriptionLong"),
});
export type CreateSupportTicketInput = z.infer<typeof createSupportTicketSchema>;

/** Web addSupportTicketMessageSchema (Hostel Admin branch: never an internal note) = B18 rule. */
export const supportReplySchema = z.object({
  ticket_id: z.string().uuid(),
  message: z.string().trim().min(1, "support.reply.errors.empty").max(SUPPORT_MESSAGE_MAX, "support.reply.errors.tooLong"),
});
export type SupportReplyInput = z.infer<typeof supportReplySchema>;
