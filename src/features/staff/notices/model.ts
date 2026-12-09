/**
 * Staff Notices rules: a pure port of web src/lib/property-notices.ts
 * (phases, filters), src/lib/notices-access.ts (permissions), the time rules
 * of NoticeFormDialog / RestoreNoticeDialog and the server rules of
 * src/lib/notice.functions.ts (the B7 Edge Function ports the same). No React,
 * no Supabase, no i18n.
 *
 * Phase (what the list shows and what may change):
 *   ACTIVE    PUBLISHED and not past expires_at: wording, category, priority, expiry.
 *   SCHEDULED DRAFT / SCHEDULED and not past expires_at: everything.
 *   ARCHIVED  EXPIRED / CANCELLED, or any notice past expires_at: wording,
 *             category, priority; it comes back only through Restore (unless
 *             it expired before it was ever sent).
 *
 * Permissions (UI only; RLS and the EF re-check every write):
 *   Hostel Admin: everything, on every notice.
 *   Warden: view with `notices`; create / schedule only when also
 *   property-wide (can_manage_notices is checked with block NULL); edit /
 *   archive / restore / delete only notices they wrote (UPDATE policy:
 *   author or Hostel Admin).
 */
import {
  Archive,
  Bell,
  BookOpen,
  Building2,
  CircleCheck,
  Clock,
  Flag,
  Mail,
  Megaphone,
  MessageCircle,
  MessageSquare,
  PartyPopper,
  Siren,
  UtensilsCrossed,
  Wrench,
  type LucideIcon,
} from "lucide-react-native";

import {
  NOTICE_AUDIENCES,
  NOTICE_CATEGORIES,
  type NoticeAudience,
  type NoticeCategory,
  type NoticeChannel,
  type NoticePriority,
} from "@/schemas/notice";
import type { StatusTone } from "@/theme/status";

import type { StaffRole } from "../staff-scope";

export const NOTICE_PAGE_SIZE = 20;

export const NOTICE_FILTERS = ["ALL", "ACTIVE", "SCHEDULED", "ARCHIVED"] as const;
export type NoticeFilter = (typeof NOTICE_FILTERS)[number];
export type NoticePhase = Exclude<NoticeFilter, "ALL">;

export const PENDING_STATUSES = ["DRAFT", "SCHEDULED"] as const;

export interface StaffNotice {
  id: string;
  tenant_id: string;
  property_id: string;
  title: string;
  body: string;
  category: NoticeCategory;
  priority: NoticePriority;
  audience_type: string;
  channels: string[];
  status: string;
  publish_at: string | null;
  published_at: string | null;
  expires_at: string | null;
  created_at: string;
  created_by: string | null;
  /** CUSTOM notices: residents on the stored recipient list (null when unknown). */
  recipientCount: number | null;
}

export function isNoticeCategory(v: unknown): v is NoticeCategory {
  return typeof v === "string" && (NOTICE_CATEGORIES as readonly string[]).includes(v);
}

export function isNoticeAudience(v: unknown): v is NoticeAudience {
  return typeof v === "string" && (NOTICE_AUDIENCES as readonly string[]).includes(v);
}

export function toPriority(v: string): NoticePriority {
  return v === "URGENT" || v === "IMPORTANT" ? v : "NORMAL";
}

function ms(v: string | null | undefined): number | null {
  if (!v) return null;
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
}

export function noticePhase(n: { status: string; expires_at: string | null }, now: number): NoticePhase {
  const expiry = ms(n.expires_at);
  if (expiry !== null && expiry <= now) return "ARCHIVED";
  if (n.status === "PUBLISHED") return "ACTIVE";
  if ((PENDING_STATUSES as readonly string[]).includes(n.status)) return "SCHEDULED";
  return "ARCHIVED";
}

/** It went out at some point (restore brings it back as PUBLISHED). */
export function wasPublished(n: { status: string; published_at: string | null }): boolean {
  return n.status === "PUBLISHED" || (n.status === "EXPIRED" && n.published_at !== null);
}

/** An archived notice can come back unless it expired before it was ever sent (the DB forbids that). */
export function canRestoreNotice(n: { status: string; published_at: string | null }, phase: NoticePhase): boolean {
  if (phase !== "ARCHIVED") return false;
  return !(n.status === "EXPIRED" && !n.published_at);
}

/** Why an archived notice is archived (i18n key + optional time). */
export function archivedReason(n: StaffNotice): { key: "cancelled" | "expiredAt" | "expired"; at: string | null } {
  if (n.status === "CANCELLED") return { key: "cancelled", at: null };
  if (n.expires_at) return { key: "expiredAt", at: n.expires_at };
  return { key: "expired", at: null };
}

// ─── Permissions ────────────────────────────────────────────────────────────

export type NoticeScope = "ALL" | "OWN";

export interface StaffNoticesPermissions {
  canView: boolean;
  canCreate: boolean;
  canSchedule: boolean;
  editScope: NoticeScope;
  archiveScope: NoticeScope;
  deleteScope: NoticeScope;
  audiences: readonly NoticeAudience[];
  /** True for a warden with view but no create (block-scoped assignment): show web's info note. */
  isReadOnlyByBlock: boolean;
}

export function staffNoticesPermissions(
  role: StaffRole,
  can: (key: string) => boolean,
  blockId: string | null,
): StaffNoticesPermissions {
  if (role === "HOSTEL_ADMIN") {
    return {
      canView: true,
      canCreate: true,
      canSchedule: true,
      editScope: "ALL",
      archiveScope: "ALL",
      deleteScope: "ALL",
      audiences: NOTICE_AUDIENCES,
      isReadOnlyByBlock: false,
    };
  }
  const canManage = can("notices") && blockId === null;
  return {
    canView: can("notices"),
    canCreate: canManage,
    canSchedule: canManage,
    editScope: "OWN",
    archiveScope: "OWN",
    deleteScope: "OWN",
    audiences: NOTICE_AUDIENCES,
    isReadOnlyByBlock: can("notices") && !canManage,
  };
}

function scopeAllows(scope: NoticeScope, notice: { created_by: string | null }, userId: string | null): boolean {
  if (scope === "ALL") return true;
  return !!userId && notice.created_by === userId;
}

export interface NoticeRowAccess {
  canEdit: boolean;
  canArchive: boolean;
  canRestore: boolean;
  canDelete: boolean;
}

export function noticeRowAccess(
  perms: StaffNoticesPermissions,
  notice: { created_by: string | null },
  userId: string | null,
): NoticeRowAccess {
  const archive = scopeAllows(perms.archiveScope, notice, userId);
  return {
    canEdit: scopeAllows(perms.editScope, notice, userId),
    canArchive: archive,
    canRestore: archive,
    canDelete: scopeAllows(perms.deleteScope, notice, userId),
  };
}

/** The actions a notice offers now (web NoticeRowMenu). */
export function noticeActions(n: StaffNotice, phase: NoticePhase, access: NoticeRowAccess) {
  return {
    canEdit: access.canEdit,
    canArchive: access.canArchive && phase !== "ARCHIVED",
    canRestore: access.canRestore && canRestoreNotice(n, phase),
    canDelete: access.canDelete,
  };
}

// ─── Visuals ────────────────────────────────────────────────────────────────

export const CATEGORY_VISUAL: Readonly<Record<NoticeCategory, { icon: LucideIcon; tone: StatusTone }>> = {
  GENERAL: { icon: Megaphone, tone: "brand" },
  MESS: { icon: UtensilsCrossed, tone: "success" },
  MAINTENANCE: { icon: Wrench, tone: "warning" },
  ACADEMIC: { icon: BookOpen, tone: "info" },
  FACILITIES: { icon: Building2, tone: "neutral" },
  EVENT: { icon: PartyPopper, tone: "brand" },
  EMERGENCY: { icon: Siren, tone: "danger" },
};

export const PHASE_VISUAL: Readonly<Record<NoticePhase, { icon: LucideIcon; tone: StatusTone }>> = {
  ACTIVE: { icon: CircleCheck, tone: "success" },
  SCHEDULED: { icon: Clock, tone: "info" },
  ARCHIVED: { icon: Archive, tone: "neutral" },
};

export const PRIORITY_VISUAL: Readonly<Record<NoticePriority, { icon: LucideIcon; tone: StatusTone }>> = {
  URGENT: { icon: Flag, tone: "danger" },
  IMPORTANT: { icon: Flag, tone: "warning" },
  NORMAL: { icon: Flag, tone: "neutral" },
};

export const CHANNEL_ICON: Readonly<Record<NoticeChannel, LucideIcon>> = {
  IN_APP: Bell,
  WHATSAPP: MessageCircle,
  EMAIL: Mail,
  SMS: MessageSquare,
};

export const FILTER_ICON: Readonly<Record<NoticeFilter, LucideIcon>> = {
  ALL: Megaphone,
  ACTIVE: CircleCheck,
  SCHEDULED: Clock,
  ARCHIVED: Archive,
};

// ─── List filters ───────────────────────────────────────────────────────────

export type NoticeSortKey = "publish-desc" | "publish-asc" | "expires-asc" | "expires-desc";
export const NOTICE_SORTS: readonly NoticeSortKey[] = ["publish-desc", "publish-asc", "expires-asc", "expires-desc"];

export interface NoticeListFilters {
  filter: NoticeFilter;
  category: NoticeCategory | "ALL";
  audience: NoticeAudience | null;
  sort: NoticeSortKey;
}

export const DEFAULT_NOTICE_FILTERS: NoticeListFilters = {
  filter: "ALL",
  category: "ALL",
  audience: null,
  sort: "publish-desc",
};

/** Filters set in the sheet (not the phase chips or search). */
export function activeNoticeFilterCount(f: NoticeListFilters): number {
  return (f.category !== "ALL" ? 1 : 0) + (f.audience ? 1 : 0) + (f.sort !== "publish-desc" ? 1 : 0);
}

/** PostgREST or() treats , ( ) as separators — keep them out of the search term (web). */
export function searchTerm(q: string): string {
  return q.replace(/[,()*%\\"]/g, " ").trim();
}

export interface NoticeCounts {
  total: number;
  active: number;
  scheduled: number;
  archived: number;
}

export function filterCount(c: NoticeCounts, f: NoticeFilter): number {
  if (f === "ACTIVE") return c.active;
  if (f === "SCHEDULED") return c.scheduled;
  if (f === "ARCHIVED") return c.archived;
  return c.total;
}

// ─── Composer times ─────────────────────────────────────────────────────────

export interface ComposerTimeInput {
  /** Audience / channels / publish time may change (create, or a SCHEDULED notice). */
  canEditDelivery: boolean;
  /** Expiry may change (not ARCHIVED). */
  canEditExpiry: boolean;
  when: "NOW" | "SCHEDULE";
  /** Picked schedule instant (ms) or null when none picked. */
  publishAt: number | null;
  initialPublishAt: number | null;
  /** Picked expiry (ms) or null for no expiry. */
  expiresAt: number | null;
  initialExpiresAt: number | null;
  /** When an already-sent notice went out (edit of ACTIVE / ARCHIVED). */
  sentAt: number | null;
  now: number;
}

/**
 * Web NoticeFormDialog time validation (also what publishNotice / editNotice
 * enforce): a schedule must be in the future (when changed), an expiry must be
 * in the future (when changed) and after the moment the notice goes out.
 * Returns the i18n key of the first problem, and whether a schedule time is
 * still missing (a neutral hint, not an error).
 */
export function validateComposerTimes(i: ComposerTimeInput): { error: string | null; needsPublishTime: boolean } {
  const publishChanged = i.when === "NOW" || i.publishAt !== i.initialPublishAt;
  const expiryChanged = i.expiresAt !== i.initialExpiresAt;
  const needsPublishTime = i.canEditDelivery && i.when === "SCHEDULE" && i.publishAt === null;
  const goesOut = !i.canEditDelivery ? i.sentAt : i.when === "NOW" ? i.now : i.publishAt;
  if (i.canEditDelivery && i.when === "SCHEDULE" && i.publishAt !== null && publishChanged && i.publishAt <= i.now) {
    return { error: "staffNotices.form.errors.scheduleFuture", needsPublishTime };
  }
  if (i.canEditExpiry && i.expiresAt !== null && (expiryChanged || publishChanged)) {
    if (expiryChanged && i.expiresAt <= i.now) return { error: "staffNotices.form.errors.expiryFuture", needsPublishTime };
    if (goesOut !== null && i.expiresAt <= goesOut) return { error: "staffNotices.form.errors.expiryAfter", needsPublishTime };
  }
  return { error: null, needsPublishTime };
}

/** Restore dialog rules (web RestoreNoticeDialog / restoreNotice). */
export function validateRestoreTimes(i: {
  wasPublished: boolean;
  publishAt: number | null;
  expiresAt: number | null;
  now: number;
}): { error: string | null; needsPublishTime: boolean } {
  const needsPublishTime = !i.wasPublished && i.publishAt === null;
  if (!i.wasPublished && i.publishAt !== null && i.publishAt <= i.now) {
    return { error: "staffNotices.form.errors.scheduleFuture", needsPublishTime };
  }
  if (i.expiresAt !== null) {
    if (i.expiresAt <= i.now) return { error: "staffNotices.form.errors.expiryFuture", needsPublishTime };
    if (i.publishAt !== null && !i.wasPublished && i.expiresAt <= i.publishAt) {
      return { error: "staffNotices.form.errors.expiryAfterSchedule", needsPublishTime };
    }
  }
  return { error: null, needsPublishTime };
}

// ─── Errors ─────────────────────────────────────────────────────────────────

/** B7 envelope codes the composer explains (contract §B7 errors). */
const KNOWN_CODES = new Set([
  "NOTICE_FORBIDDEN",
  "NOTICE_NOT_FOUND",
  "NOTICE_PHASE_LOCKED",
  "NOTICE_ALREADY_ARCHIVED",
  "NOTICE_NOT_ARCHIVED",
  "NOTICE_NOT_RESTORABLE",
  "NOTICE_CHANGED",
  "NOTICE_CHANNEL_UNAVAILABLE",
  "NOTICE_NO_RECIPIENTS",
  "NOTICE_AUDIENCE_INVALID",
  "NOTICE_TIME_INVALID",
  "IDEMPOTENCY_KEY_REUSED",
  "RATE_LIMITED",
  "VALIDATION_FAILED",
]);

/** A failed notice write the app explains with a translated message (`key`). */
export class NoticeActionError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "NoticeActionError";
    this.key = key;
  }
}

export function noticeErrorKey(e: unknown, fallback: string): string {
  if (e instanceof NoticeActionError) return e.key;
  const code = e && typeof e === "object" && "code" in e && typeof e.code === "string" ? e.code : null;
  if (code && KNOWN_CODES.has(code)) return `staffNotices.errors.${code}`;
  if (code === "42501") return "staffNotices.errors.NOTICE_FORBIDDEN";
  if (code === "22023") return "staffNotices.errors.NOTICE_TIME_INVALID";
  return fallback;
}

/** Every notice audience except CUSTOM (what the B7 fallback can publish without a recipient list). */
export function isBroadcastAudience(a: NoticeAudience): boolean {
  return a !== "CUSTOM";
}
