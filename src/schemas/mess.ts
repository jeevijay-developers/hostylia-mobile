/**
 * Student mess feedback: the one schema for the mobile rating form. Mirrors
 * web `MealFeedbackCard` (one 1–5 star rating per meal, web offers faces
 * 5/4/3/1; optional comment ≤ 500,
 * trimmed, empty → null) and the DB (`mess_feedback_rating_check` 1..5,
 * UNIQUE (mess_menu_id, student_id)). Messages are i18n keys.
 */
import { z } from "zod";

import { FEEDBACK_COMMENT_MAX } from "@/features/mess/model";

export const messFeedbackSchema = z.object({
  mess_menu_id: z.string().uuid("mess.feedback.errors.generic"),
  rating: z.number().int().min(1, "mess.feedback.errors.pickRating").max(5, "mess.feedback.errors.pickRating"),
  comment: z
    .string()
    .trim()
    .max(FEEDBACK_COMMENT_MAX, "mess.feedback.errors.commentLong")
    .transform((v) => (v.length > 0 ? v : null)),
});

export type MessFeedbackInput = z.input<typeof messFeedbackSchema>;
export type MessFeedbackValues = z.output<typeof messFeedbackSchema>;

/**
 * Staff menu form (web `messMenuFormSchema`, src/schemas/mess.ts): one
 * `mess_menus` row per (property, menu_date, meal); `serveTime` is that meal's
 * own time ("HH:MM", optional). Items are the textarea's lines (at least one
 * non-empty line). Title ≤ 120, optional. Messages are i18n keys.
 */
export const MESS_MENU_MEALS = ["BREAKFAST", "LUNCH", "SNACKS", "DINNER", "OTHER"] as const;
export const MESS_MENU_TITLE_MAX = 120;

export const messMenuFormSchema = z.object({
  meal: z.enum(MESS_MENU_MEALS, { message: "staffMess.form.errors.meal" }),
  title: z.string().trim().max(MESS_MENU_TITLE_MAX, "staffMess.form.errors.title").optional().or(z.literal("")),
  menuDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "staffMess.form.errors.date"),
  items: z.string().trim().min(1, "staffMess.form.errors.items"),
  serveTime: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, "staffMess.form.errors.time")
    .optional()
    .or(z.literal("")),
});

export type MessMenuFormInput = z.input<typeof messMenuFormSchema>;
export type MessMenuFormValues = z.output<typeof messMenuFormSchema>;

/**
 * Headcount (web `messHeadcountSchema` + HeadcountEditor): expected ≥ 0,
 * served optional ≥ 0 (blank = not recorded yet). Web coerces bad input to 0
 * (`parseInt || 0`); mobile only offers a number pad, so the same coercion
 * applies.
 */
export const messHeadcountSchema = z.object({
  expectedCount: z.number().int().min(0),
  actualCount: z.number().int().min(0).nullable(),
});

export type MessHeadcountValues = z.output<typeof messHeadcountSchema>;
