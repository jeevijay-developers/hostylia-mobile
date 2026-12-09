/**
 * Staff notice composer: the one schema, ported from web `noticeSchema` /
 * `editNoticeSchema` (src/lib/notice.functions.ts) and the publish-notice EF
 * (B7): title 3–200, body 3–4000 (trimmed), priority, category, audience,
 * channels (In-app always included), custom selection ≤ 1000 students and
 * ≤ 100 blocks. Times are validated by `validateComposerTimes` (features/staff/notices/model.ts),
 * because they depend on the notice's phase and the clock. Messages are i18n
 * keys.
 */
import { z } from "zod";

export const NOTICE_PRIORITIES = ["NORMAL", "IMPORTANT", "URGENT"] as const;
export const NOTICE_CATEGORIES = ["GENERAL", "MESS", "MAINTENANCE", "ACADEMIC", "FACILITIES", "EVENT", "EMERGENCY"] as const;
export const NOTICE_AUDIENCES = ["ALL", "STUDENTS", "PARENTS", "WARDENS", "ACCOUNTANTS", "CUSTOM"] as const;
export const NOTICE_CHANNELS = ["IN_APP", "WHATSAPP", "EMAIL", "SMS"] as const;

export type NoticePriority = (typeof NOTICE_PRIORITIES)[number];
export type NoticeCategory = (typeof NOTICE_CATEGORIES)[number];
export type NoticeAudience = (typeof NOTICE_AUDIENCES)[number];
export type NoticeChannel = (typeof NOTICE_CHANNELS)[number];

export const NOTICE_TITLE_MIN = 3;
export const NOTICE_TITLE_MAX = 200;
export const NOTICE_BODY_MIN = 3;
export const NOTICE_BODY_MAX = 4000;
/** Web notice-audience.constants.ts. */
export const MAX_CUSTOM_STUDENTS = 1000;
export const MAX_CUSTOM_BLOCKS = 100;

/** The given channels with In-app always included, in display order (web `withInApp`). */
export function withInApp(channels: readonly string[]): NoticeChannel[] {
  return NOTICE_CHANNELS.filter((c) => c === "IN_APP" || channels.includes(c));
}

export const noticeContentSchema = z.object({
  title: z
    .string()
    .trim()
    .min(NOTICE_TITLE_MIN, "staffNotices.form.errors.title")
    .max(NOTICE_TITLE_MAX, "staffNotices.form.errors.title"),
  body: z
    .string()
    .trim()
    .min(NOTICE_BODY_MIN, "staffNotices.form.errors.body")
    .max(NOTICE_BODY_MAX, "staffNotices.form.errors.body"),
  priority: z.enum(NOTICE_PRIORITIES),
  category: z.enum(NOTICE_CATEGORIES),
});

export const noticeDeliverySchema = z.object({
  audience: z.enum(NOTICE_AUDIENCES),
  channels: z.array(z.enum(NOTICE_CHANNELS)).min(1).transform(withInApp),
  customStudentIds: z.array(z.string().uuid()).max(MAX_CUSTOM_STUDENTS, "staffNotices.form.errors.tooManyStudents"),
  customBlockIds: z.array(z.string().uuid()).max(MAX_CUSTOM_BLOCKS, "staffNotices.form.errors.tooManyBlocks"),
});

export type NoticeContentValues = z.output<typeof noticeContentSchema>;
export type NoticeDeliveryValues = z.output<typeof noticeDeliverySchema>;
