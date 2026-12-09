/**
 * Student complaints: the one schema per form, ported from web
 * `src/schemas/complaint.ts` (complaintFormSchema, complaintCommentSchema,
 * ratingSchema) and the DB checks (`complaints_priority_check`,
 * `complaints_rating_check` 1..5, `complaint_comments_body_check`).
 * Messages are i18n keys (the screens translate them).
 */
import { z } from "zod";

export const COMPLAINT_PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;
export const complaintPriorityEnum = z.enum(COMPLAINT_PRIORITIES);
export type ComplaintPriority = z.infer<typeof complaintPriorityEnum>;

export const COMPLAINT_TITLE_MIN = 3;
export const COMPLAINT_TITLE_MAX = 160;
export const COMPLAINT_DESCRIPTION_MIN = 5;
export const COMPLAINT_DESCRIPTION_MAX = 4000;
export const COMPLAINT_COMMENT_MAX = 2000;
export const COMPLAINT_RATING_COMMENT_MAX = 1000;

/**
 * Web complaintFormSchema: what a student / parent sends when raising a
 * complaint. There is no priority field (CMP1, owner decision 2026-12-09): the
 * database sets it from the title + description on insert
 * (`fn_complaint_classify_priority`, category default as the baseline) and
 * ignores any client value. Once raised, a complaint's content never changes
 * for anyone (`trg_complaints_immutable_content`); only its status, assigned
 * warden, resolution, rating and conversation do.
 */
export const complaintFormSchema = z.object({
  category_id: z.string().uuid("complaints.form.errors.category"),
  title: z
    .string()
    .trim()
    .min(COMPLAINT_TITLE_MIN, "complaints.form.errors.title")
    .max(COMPLAINT_TITLE_MAX, "complaints.form.errors.title"),
  description: z
    .string()
    .trim()
    .min(COMPLAINT_DESCRIPTION_MIN, "complaints.form.errors.description")
    .max(COMPLAINT_DESCRIPTION_MAX, "complaints.form.errors.description"),
  is_anonymous: z.boolean().default(false),
});
export type ComplaintFormInput = z.input<typeof complaintFormSchema>;
export type ComplaintFormValues = z.output<typeof complaintFormSchema>;

/** Web complaintCommentSchema (also the reopen reason, which web posts as a comment). */
export const complaintCommentSchema = z.object({
  body: z
    .string()
    .trim()
    .min(1, "complaints.chat.errors.empty")
    .max(COMPLAINT_COMMENT_MAX, "complaints.chat.errors.tooLong"),
});
export type ComplaintCommentValues = z.output<typeof complaintCommentSchema>;

/** Web ratingSchema: 1..5 stars, optional comment ≤ 1000 (empty → null). */
export const complaintRatingSchema = z.object({
  rating: z
    .number()
    .int()
    .min(1, "complaints.rating.errors.pick")
    .max(5, "complaints.rating.errors.pick"),
  rating_comment: z
    .string()
    .trim()
    .max(COMPLAINT_RATING_COMMENT_MAX, "complaints.rating.errors.tooLong")
    .transform((v) => (v.length > 0 ? v : null)),
});
export type ComplaintRatingValues = z.output<typeof complaintRatingSchema>;

// ─── Staff (web resolutionSchema / reopenOverrideSchema) ────────────────────

export const RESOLUTION_SUMMARY_MIN = 3;
export const RESOLUTION_SUMMARY_MAX = 2000;
export const REOPEN_OVERRIDE_REASON_MIN = 10;
export const REOPEN_OVERRIDE_REASON_MAX = 1000;

/** Code points, like the DB check (`char_length`): an emoji is one character. */
const codePoints = (v: string) => Array.from(v).length;

/**
 * Resolving a complaint (web resolutionSchema; DB
 * fn_complaint_require_resolution_summary: at least 3 characters after trimming).
 */
export const resolutionSummarySchema = z
  .string()
  .trim()
  .max(RESOLUTION_SUMMARY_MAX, "staffComplaints.errors.summaryTooLong")
  .refine((v) => codePoints(v) >= RESOLUTION_SUMMARY_MIN, "staffComplaints.errors.summaryRequired");

/** Admin reopen override reason (web reopenOverrideSchema; fn_admin_reopen_complaint checks again). */
export const reopenOverrideReasonSchema = z
  .string()
  .trim()
  .max(REOPEN_OVERRIDE_REASON_MAX, "staffComplaints.errors.reasonTooLong")
  .refine((v) => codePoints(v) >= REOPEN_OVERRIDE_REASON_MIN, "staffComplaints.errors.reasonRequired");
