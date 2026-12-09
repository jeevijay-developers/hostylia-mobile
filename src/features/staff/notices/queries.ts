/**
 * Staff Notices reads (web src/lib/property-notices.ts, notice-defaults.ts and
 * the composer's audience pickers). Plain RLS reads with the staff member's
 * own session ("notices author or admin manage": the author's own notices
 * and, with can_manage_notices, every notice of the property):
 *
 * - counts (total / active / scheduled / archived) as four head counts;
 * - the list, filtered (phase, category, audience), searched (title, body)
 *   and sorted in the database, paged as it scrolls (range, 20 a page), with
 *   CUSTOM notices' stored recipient counts;
 * - one notice (`?id=`), the property's default channels;
 * - the composer's channel availability and audience pickers: through B7
 *   (publish-notice: channel_availability / audience_blocks /
 *   audience_search / audience_preview) once deployed, else the contract
 *   §5.2 fallback: In-app only, individual residents found with a direct
 *   `students` read (ACTIVE / NOTICE_GIVEN, as the notice_recipients trigger
 *   requires), no block targeting.
 *
 * Every key is `staffKey(tenantId, propertyId, "notices", …)`: the shell's
 * realtime channel (notices table) and `invalidateStaffDomains` refresh them.
 */
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import type { CapabilityStatus } from "@/lib/backend-capabilities";
import {
  isNotDeployedError,
  noticeAudienceBlocks,
  noticeAudiencePreview,
  noticeAudienceSearch,
  noticeChannelAvailability,
  type NoticeAudienceBlock,
  type NoticeAudiencePreview,
  type NoticeAudienceStudent,
  type NoticeChannelAvailabilityMap,
} from "@/lib/db.pending";
import { supabase, type Tables } from "@/lib/supabase";
import { withInApp, type NoticeChannel } from "@/schemas/notice";

import { staffKey } from "../keys";
import {
  isNoticeCategory,
  NOTICE_PAGE_SIZE,
  PENDING_STATUSES,
  searchTerm,
  toPriority,
  type NoticeCounts,
  type NoticeListFilters,
  type StaffNotice,
} from "./model";

export interface NoticesScope {
  tenantId: string | null;
  propertyId: string | null;
}

/** A read failed; the screens show a translated message, never the raw error. */
export class NoticesReadError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "NoticesReadError";
    this.key = key;
  }
}

export function readErrorKey(e: unknown, fallback: string): string {
  return e instanceof NoticesReadError ? e.key : fallback;
}

/** Eligible = a current resident (the notice_recipients validation trigger). */
const ELIGIBLE_STUDENT_STATUSES = ["ACTIVE", "NOTICE_GIVEN"];
/** A student belongs to a block through their open, residing allocation (web notice-audience.server). */
const RESIDENT_ALLOCATION_STATUSES = ["ACTIVE", "NOTICE_GIVEN", "MOVE_OUT_INSPECTION"];

const notLapsed = (nowIso: string) => `expires_at.is.null,expires_at.gt.${nowIso}`;
const archivedOr = (nowIso: string) => `status.in.(EXPIRED,CANCELLED),expires_at.lte.${nowIso}`;

// ─── Rows ───────────────────────────────────────────────────────────────────

async function recipientCounts(ids: readonly string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  await Promise.all(
    ids.map(async (id) => {
      const { count, error } = await supabase
        .from("notice_recipients")
        .select("student_id", { count: "exact", head: true })
        .eq("notice_id", id);
      if (!error && count !== null) out.set(id, count);
    }),
  );
  return out;
}

async function toNotices(rows: readonly Tables<"notices">[]): Promise<StaffNotice[]> {
  const custom = rows.filter((r) => r.audience_type === "CUSTOM").map((r) => r.id);
  const counts = custom.length > 0 ? await recipientCounts(custom) : new Map<string, number>();
  return rows.map((r) => ({
    id: r.id,
    tenant_id: r.tenant_id,
    property_id: r.property_id,
    title: r.title,
    body: r.body,
    category: isNoticeCategory(r.category) ? r.category : "GENERAL",
    priority: toPriority(r.priority),
    audience_type: r.audience_type,
    channels: r.channels ?? [],
    status: r.status,
    publish_at: r.publish_at,
    published_at: r.published_at,
    expires_at: r.expires_at,
    created_at: r.created_at,
    created_by: r.created_by,
    recipientCount: r.audience_type === "CUSTOM" ? (counts.get(r.id) ?? null) : null,
  }));
}

// ─── Counts ─────────────────────────────────────────────────────────────────

export function useNoticeCounts(scope: NoticesScope) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "notices", "counts"),
    enabled: !!scope.propertyId,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    queryFn: async (): Promise<NoticeCounts> => {
      const propertyId = scope.propertyId;
      if (!propertyId) throw new NoticesReadError("staffNotices.errors.loadCounts");
      const nowIso = new Date().toISOString();
      const base = () =>
        supabase
          .from("notices")
          .select("id", { count: "exact", head: true })
          .eq("property_id", propertyId)
          .is("deleted_at", null);
      const res = await Promise.all([
        base(),
        base().eq("status", "PUBLISHED").or(notLapsed(nowIso)),
        base().in("status", [...PENDING_STATUSES]).or(notLapsed(nowIso)),
        base().or(archivedOr(nowIso)),
      ]);
      const failed = res.find((r) => r.error);
      if (failed?.error) throw new NoticesReadError("staffNotices.errors.loadCounts", failed.error.message);
      const [total, active, scheduled, archived] = res.map((r) => r.count ?? 0);
      return { total: total ?? 0, active: active ?? 0, scheduled: scheduled ?? 0, archived: archived ?? 0 };
    },
  });
}

// ─── List ───────────────────────────────────────────────────────────────────

export interface NoticesPage {
  rows: StaffNotice[];
  total: number;
  nextOffset: number | null;
}

/** One filtered, searched, sorted page (web useNoticeList), as an infinite list. */
export function useStaffNoticesList(scope: NoticesScope, filters: NoticeListFilters, q: string) {
  const term = searchTerm(q);
  return useInfiniteQuery({
    queryKey: [...staffKey(scope.tenantId, scope.propertyId, "notices", "list"), filters, term],
    enabled: !!scope.propertyId,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    getNextPageParam: (last: NoticesPage) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<NoticesPage> => {
      const propertyId = scope.propertyId;
      if (!propertyId) throw new NoticesReadError("staffNotices.errors.loadList");
      const nowIso = new Date().toISOString();
      let query = supabase
        .from("notices")
        .select("*", { count: "exact" })
        .eq("property_id", propertyId)
        .is("deleted_at", null);
      // Notices with no time set (no expiry, not scheduled) always sort last.
      if (filters.sort === "expires-asc" || filters.sort === "expires-desc") {
        query = query
          .order("expires_at", { ascending: filters.sort === "expires-asc", nullsFirst: false })
          .order("publish_at", { ascending: false, nullsFirst: false });
      } else {
        query = query.order("publish_at", { ascending: filters.sort === "publish-asc", nullsFirst: false });
      }
      query = query.order("created_at", { ascending: false }).order("id");

      if (filters.filter === "ACTIVE") query = query.eq("status", "PUBLISHED");
      if (filters.filter === "SCHEDULED") query = query.in("status", [...PENDING_STATUSES]);
      if (filters.audience) query = query.eq("audience_type", filters.audience);
      if (filters.category !== "ALL") query = query.eq("category", filters.category);

      // One or() tree, so the phase's time rule AND the search never depend on how repeated params combine.
      const phaseOr =
        filters.filter === "ACTIVE" || filters.filter === "SCHEDULED"
          ? notLapsed(nowIso)
          : filters.filter === "ARCHIVED"
            ? archivedOr(nowIso)
            : null;
      const searchOr = term ? `title.ilike.%${term}%,body.ilike.%${term}%` : null;
      if (phaseOr && searchOr) query = query.or(`and(or(${phaseOr}),or(${searchOr}))`);
      else if (phaseOr) query = query.or(phaseOr);
      else if (searchOr) query = query.or(searchOr);

      const { data, error, count } = await query.range(pageParam, pageParam + NOTICE_PAGE_SIZE - 1);
      if (error) throw new NoticesReadError("staffNotices.errors.loadList", error.message);
      const rows = await toNotices(data ?? []);
      const total = count ?? 0;
      const next = pageParam + rows.length;
      return { rows, total, nextOffset: rows.length === NOTICE_PAGE_SIZE && next < total ? next : null };
    },
  });
}

// ─── One notice ─────────────────────────────────────────────────────────────

/** One notice; `null` when it is gone (deleted) or not readable. */
export function useStaffNotice(scope: NoticesScope, noticeId: string | null) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "notices", "one", noticeId),
    enabled: !!scope.propertyId && !!noticeId,
    queryFn: async (): Promise<StaffNotice | null> => {
      if (!scope.propertyId || !noticeId) return null;
      const { data, error } = await supabase
        .from("notices")
        .select("*")
        .eq("id", noticeId)
        .eq("property_id", scope.propertyId)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) throw new NoticesReadError("staffNotices.errors.loadOne", error.message);
      if (!data) return null;
      const [notice] = await toNotices([data]);
      return notice ?? null;
    },
  });
}

/** Display name of the notice's author (profiles; null when not readable). */
export function useNoticeAuthor(scope: NoticesScope, profileId: string | null) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "notices", "author", profileId),
    enabled: !!profileId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<string | null> => {
      if (!profileId) return null;
      const { data } = await supabase.from("profiles").select("full_name").eq("id", profileId).maybeSingle();
      return data?.full_name ?? null;
    },
  });
}

// ─── Composer data ──────────────────────────────────────────────────────────

function readDefaultChannels(settings: unknown): NoticeChannel[] {
  if (settings && typeof settings === "object" && !Array.isArray(settings) && "notice_default_channels" in settings) {
    const raw: unknown = settings.notice_default_channels;
    if (Array.isArray(raw)) return withInApp(raw.filter((c): c is string => typeof c === "string"));
  }
  return ["IN_APP"];
}

/** The property's default broadcast channels (properties.settings.notice_default_channels). */
export function useNoticeDefaultChannels(scope: NoticesScope) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "notices", "default-channels"),
    enabled: !!scope.propertyId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<NoticeChannel[]> => {
      if (!scope.propertyId) return ["IN_APP"];
      const { data, error } = await supabase.from("properties").select("settings").eq("id", scope.propertyId).maybeSingle();
      if (error) throw new NoticesReadError("staffNotices.errors.loadDefaults", error.message);
      return readDefaultChannels(data?.settings ?? null);
    },
  });
}

/** Without B7 only In-app can deliver (contract §5.2: channels ['IN_APP'] only). */
export const FALLBACK_CHANNELS: NoticeChannelAvailabilityMap = {
  IN_APP: { available: true, reason: null },
  SMS: { available: false, reason: null },
  WHATSAPP: { available: false, reason: null },
  EMAIL: { available: false, reason: null },
};

export interface ChannelAvailability {
  map: NoticeChannelAvailabilityMap;
  /** True when the map is the fallback (B7 not deployed): explain why external channels are off. */
  isFallback: boolean;
}

export function useNoticeChannelAvailability(scope: NoticesScope, b7: CapabilityStatus, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "notices", "channels", b7),
    enabled: enabled && b7 !== "loading" && !!scope.tenantId,
    staleTime: 60_000,
    queryFn: async (): Promise<ChannelAvailability> => {
      if (b7 !== "available" || !scope.tenantId) return { map: FALLBACK_CHANNELS, isFallback: true };
      try {
        return { map: await noticeChannelAvailability(scope.tenantId), isFallback: false };
      } catch (e) {
        if (isNotDeployedError(e)) return { map: FALLBACK_CHANNELS, isFallback: true };
        throw new NoticesReadError("staffNotices.errors.loadChannels", e instanceof Error ? e.message : undefined);
      }
    },
  });
}

/** Blocks for a custom audience (B7 only; the fallback cannot target blocks). */
export function useNoticeAudienceBlocks(scope: NoticesScope, b7: CapabilityStatus, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "notices", "audience-blocks", b7),
    enabled: enabled && b7 === "available" && !!scope.tenantId && !!scope.propertyId,
    staleTime: 60_000,
    queryFn: async (): Promise<NoticeAudienceBlock[]> => {
      if (!scope.tenantId || !scope.propertyId) return [];
      try {
        return await noticeAudienceBlocks(scope.tenantId, scope.propertyId);
      } catch (e) {
        if (isNotDeployedError(e)) return [];
        throw new NoticesReadError("staffNotices.errors.loadBlocks", e instanceof Error ? e.message : undefined);
      }
    },
  });
}

async function searchStudentsDirect(propertyId: string, q: string): Promise<NoticeAudienceStudent[]> {
  const clean = searchTerm(q).slice(0, 60);
  let query = supabase
    .from("students")
    .select("id, full_name, admission_number")
    .eq("property_id", propertyId)
    .is("deleted_at", null)
    .in("status", ELIGIBLE_STUDENT_STATUSES);
  if (clean) query = query.or(`full_name.ilike.%${clean}%,admission_number.ilike.%${clean}%`);
  const { data, error } = await query.order("full_name", { ascending: true }).limit(20);
  if (error) throw new NoticesReadError("staffNotices.errors.loadStudents", error.message);
  const rows = data ?? [];
  if (rows.length === 0) return [];
  const { data: allocs } = await supabase
    .from("allocations")
    .select("student_id, block_id")
    .eq("property_id", propertyId)
    .is("deleted_at", null)
    .in("status", RESIDENT_ALLOCATION_STATUSES)
    .in(
      "student_id",
      rows.map((r) => r.id),
    );
  const blockOf = new Map((allocs ?? []).map((a) => [a.student_id, a.block_id]));
  const blockIds = [...new Set([...blockOf.values()].filter((b): b is string => !!b))];
  const names = new Map<string, string>();
  if (blockIds.length > 0) {
    const { data: blocks } = await supabase.from("blocks").select("id, name").in("id", blockIds);
    for (const b of blocks ?? []) names.set(b.id, b.name);
  }
  return rows.map((s) => {
    const blockId = blockOf.get(s.id) ?? null;
    return {
      id: s.id,
      fullName: s.full_name,
      admissionNumber: s.admission_number,
      blockId,
      blockName: blockId ? (names.get(blockId) ?? null) : null,
    };
  });
}

/** Up to 20 eligible residents matching `q` (B7 audience_search, else a direct RLS read). */
export function useNoticeAudienceSearch(scope: NoticesScope, b7: CapabilityStatus, q: string, enabled: boolean) {
  const term = searchTerm(q);
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "notices", "audience-search", b7, term),
    enabled: enabled && b7 !== "loading" && !!scope.tenantId && !!scope.propertyId,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    queryFn: async (): Promise<NoticeAudienceStudent[]> => {
      if (!scope.tenantId || !scope.propertyId) return [];
      if (b7 === "available") {
        try {
          return await noticeAudienceSearch(scope.tenantId, scope.propertyId, term);
        } catch (e) {
          if (!isNotDeployedError(e)) {
            throw new NoticesReadError("staffNotices.errors.loadStudents", e instanceof Error ? e.message : undefined);
          }
        }
      }
      return searchStudentsDirect(scope.propertyId, term);
    },
  });
}

/**
 * The selection resolved exactly as publishing will (B7 audience_preview).
 * Fallback: individual residents only, each already picked from the eligible
 * search, so the count is the selection itself.
 */
export function useNoticeAudiencePreview(
  scope: NoticesScope,
  b7: CapabilityStatus,
  studentIds: readonly string[],
  blockIds: readonly string[],
  enabled: boolean,
) {
  const sortedStudents = [...studentIds].sort().join(",");
  const sortedBlocks = [...blockIds].sort().join(",");
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "notices", "audience-preview", b7, sortedStudents, sortedBlocks),
    enabled: enabled && b7 !== "loading" && (studentIds.length > 0 || blockIds.length > 0),
    staleTime: 15_000,
    retry: false,
    queryFn: async (): Promise<NoticeAudiencePreview> => {
      const local = { count: studentIds.length, individual: studentIds.length, fromBlocks: 0, duplicates: 0 };
      if (b7 !== "available" || !scope.tenantId || !scope.propertyId) return local;
      try {
        return await noticeAudiencePreview({ tenantId: scope.tenantId, propertyId: scope.propertyId, studentIds, blockIds });
      } catch (e) {
        if (isNotDeployedError(e)) return local;
        throw new NoticesReadError("staffNotices.errors.loadPreview", e instanceof Error ? e.message : undefined);
      }
    },
  });
}
