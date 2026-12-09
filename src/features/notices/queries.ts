/**
 * Student Notices reads (web `useTenantNotices` + `StudentNoticesScreen`).
 *
 * - Feed: PUBLISHED, not deleted, not yet expired notices of the student's
 *   tenant + property, newest 50, audience ALL / STUDENTS (+ CUSTOM where the
 *   student is a recipient). The live notices RLS is tenant-wide with no
 *   audience filter until B13 ships (plan S2), so the audience filter is
 *   applied here too; it stays harmless after B13 (contract §5.2).
 * - Expiry is re-checked client-side on a ticking clock (the expiry job only
 *   flips the status every 5 minutes), as web does every 30 s.
 * - Realtime: one `notices` channel per property (the table is in the
 *   publication), mounted by the student tabs layout; NOTICE_BROADCAST
 *   notifications refresh the feed as well (src/lib/notifications.ts).
 * - Read state is device-local (read-state.ts).
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useId, useMemo } from "react";
import { useNow } from "@/hooks/use-now";

import { useWorkspace } from "@/features/auth/use-workspace";
import { nextChannelSuffix, useRealtimeGate } from "@/lib/app-active";
import {
  afterNotificationsDismissed,
  dismissNotifications,
  useNotificationsKey,
  type AppNotificationRow,
} from "@/lib/notifications";
import { propertyDateKey, usePropertyTimezone } from "@/lib/property-time";
import { useActiveStudentId, useActiveTenantId } from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";

import { isNoticeEvent, isNoticesQueryKey, noticeKeys } from "./keys";
import {
  isNoticeActive,
  NOTICE_FEED_LIMIT,
  noticeTime,
  STUDENT_NOTICE_AUDIENCES,
  type DayKeyOf,
  type StudentNotice,
} from "./model";
import { noticeReadScopeKey, useNoticeReadState } from "./read-state";

const NOTICE_COLUMNS =
  "id, title, body, priority, category, audience_type, created_at, published_at, expires_at" as const;

/**
 * CUSTOM notices this student is a recipient of. `notice_recipients` is
 * staff-only under RLS (also after B13, which checks it SECURITY DEFINER), so
 * this resolves to [] and CUSTOM notices stay hidden, as on web.
 */
async function customNoticeIdsFor(studentId: string): Promise<string[]> {
  const { data, error } = await supabase.from("notice_recipients").select("notice_id").eq("student_id", studentId);
  if (error) return [];
  return (data ?? []).map((r) => r.notice_id);
}

/** PostgREST `or`: the student's audiences, plus the CUSTOM notices addressed to them. */
async function studentAudienceFilter(studentId: string | null): Promise<string> {
  const audiences = `audience_type.in.(${STUDENT_NOTICE_AUDIENCES.join(",")})`;
  const customIds = studentId ? await customNoticeIdsFor(studentId) : [];
  return customIds.length > 0
    ? `${audiences},and(audience_type.eq.CUSTOM,id.in.(${customIds.join(",")}))`
    : audiences;
}

function notLapsed(): string {
  return `expires_at.is.null,expires_at.gt.${new Date().toISOString()}`;
}

export { useNow };

/** `dayKey(ms)` on the property's clock, for grouping and expiry wording. */
export function usePropertyDayKey(propertyId: string | null | undefined): { tz: string | null; dayKey: DayKeyOf } {
  const tzQ = usePropertyTimezone(propertyId);
  const tz = tzQ.data ?? null;
  const dayKey = useCallback((ms: number) => propertyDateKey(ms, tz), [tz]);
  return { tz, dayKey };
}

/**
 * The student notice feed for `propertyId` (null = notices module off or KYC
 * not verified: no read). `data` is already filtered to unexpired rows.
 */
export function useStudentNotices(propertyId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  const studentId = useActiveStudentId();
  const now = useNow();
  const q = useQuery({
    queryKey: noticeKeys.feed(tenantId, propertyId, studentId),
    enabled: !!tenantId && !!propertyId,
    staleTime: 30_000,
    queryFn: async (): Promise<StudentNotice[]> => {
      if (!tenantId || !propertyId) return [];
      const { data, error } = await supabase
        .from("notices")
        .select(NOTICE_COLUMNS)
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .eq("status", "PUBLISHED")
        .is("deleted_at", null)
        .or(await studentAudienceFilter(studentId))
        .or(notLapsed())
        .order("created_at", { ascending: false })
        .limit(NOTICE_FEED_LIMIT);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
  const active = useMemo(
    () => (q.data === undefined ? undefined : q.data.filter((n) => isNoticeActive(n, now))),
    [q.data, now],
  );
  return { ...q, data: active, now };
}

/** One notice for the detail screen, with the same audience rule (placeholder from the feed). */
export function useStudentNotice(propertyId: string | null | undefined, noticeId: string | null) {
  const tenantId = useActiveTenantId();
  const studentId = useActiveStudentId();
  const qc = useQueryClient();
  return useQuery({
    queryKey: noticeKeys.detail(tenantId, propertyId, noticeId ?? "-"),
    enabled: !!tenantId && !!propertyId && !!noticeId,
    placeholderData: () =>
      qc
        .getQueryData<StudentNotice[]>(noticeKeys.feed(tenantId, propertyId, studentId))
        ?.find((n) => n.id === noticeId),
    queryFn: async (): Promise<StudentNotice | null> => {
      if (!tenantId || !propertyId || !noticeId) return null;
      const { data, error } = await supabase
        .from("notices")
        .select(NOTICE_COLUMNS)
        .eq("id", noticeId)
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .eq("status", "PUBLISHED")
        .is("deleted_at", null)
        .or(await studentAudienceFilter(studentId))
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

/** One `notices` channel for the property: any publish / edit / archive refreshes the feed. */
export function useNoticesRealtime(propertyId: string | null | undefined) {
  const qc = useQueryClient();
  const instanceId = useId();
  // Closed in the background; resuming refetches what it may have missed.
  const isActive = useRealtimeGate(() => {
    void qc.invalidateQueries({ predicate: (query) => isNoticesQueryKey(query.queryKey) });
  });
  useEffect(() => {
    if (!propertyId || !isActive) return;
    const channel = supabase
      .channel(`student-notices-${propertyId}-${instanceId}-${nextChannelSuffix()}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "notices", filter: `property_id=eq.${propertyId}` },
        () => {
          void qc.invalidateQueries({ predicate: (query) => isNoticesQueryKey(query.queryKey) });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [instanceId, isActive, propertyId, qc]);
}

/** Device read state for the signed-in user in the active tenant. */
export function useStudentNoticeReads() {
  const { userId } = useWorkspace();
  const tenantId = useActiveTenantId();
  return useNoticeReadState(noticeReadScopeKey(userId, tenantId));
}

/** How far a bell row's `created_at` may sit from the notice's publish time to count as its alert. */
const ALERT_MATCH_BEFORE_MS = 5 * 60_000;
const ALERT_MATCH_AFTER_MS = 60 * 60_000;

type DismissableNotice = Pick<StudentNotice, "id" | "title" | "body" | "published_at" | "created_at">;

/**
 * Whether an unread NOTICE_BROADCAST bell row is THIS notice's alert. After B7
 * the payload carries `notice_id`: match on it exactly. Older rows carry only
 * `{ title, body }`, so a title alone is not enough (a recurring "Water supply
 * interruption" would clear another notice's alert, and dismissing deletes the
 * row): require the same title AND body, created around this notice's publish.
 */
function isAlertOfNotice(row: AppNotificationRow, notice: DismissableNotice): boolean {
  if (!isNoticeEvent(row.event_type) || row.read_at) return false;
  const payload = row.payload ?? {};
  const payloadId = payload.notice_id;
  if (typeof payloadId === "string" && payloadId) return payloadId === notice.id;
  if (payload.title !== notice.title || payload.body !== notice.body) return false;
  const published = Date.parse(noticeTime(notice));
  const created = Date.parse(row.created_at);
  if (!Number.isFinite(published) || !Number.isFinite(created)) return false;
  return created >= published - ALERT_MATCH_BEFORE_MS && created <= published + ALERT_MATCH_AFTER_MS;
}

/**
 * Opening a notice also clears its NOTICE_BROADCAST bell entry, like web's
 * "reading dismisses" (see `isAlertOfNotice` for the match).
 */
export function useDismissNoticeAlerts() {
  const qc = useQueryClient();
  const { key } = useNotificationsKey();
  return useCallback(
    (notice: DismissableNotice) => {
      const rows = qc.getQueryData<AppNotificationRow[]>(key) ?? [];
      const ids = rows.filter((row) => isAlertOfNotice(row, notice)).map((row) => row.id);
      if (ids.length === 0) return;
      void dismissNotifications(ids)
        .catch(() => undefined)
        .finally(() => {
          // Every notifications key, not just the inbox: the icon badge too.
          afterNotificationsDismissed(qc);
        });
    },
    [key, qc],
  );
}
