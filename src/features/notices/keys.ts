/**
 * Query keys of the student Notices domain (plan §3: `[tenantId, propertyId, domain, …]`).
 * Notices are published per PROPERTY, so the property is the scope segment.
 *
 * Import-free so notification / workspace code can use it without pulling in
 * the query module.
 */
type Id = string | null | undefined;

export const NOTICES_DOMAIN = "notices";

export const noticeKeys = {
  /** Published, unexpired notices of the student's audiences (newest 50). */
  feed: (tenantId: string | null, propertyId: Id, studentId: Id) =>
    [tenantId, propertyId ?? null, NOTICES_DOMAIN, "feed", studentId ?? null] as const,
  /** One notice (detail screen). */
  detail: (tenantId: string | null, propertyId: Id, noticeId: string) =>
    [tenantId, propertyId ?? null, NOTICES_DOMAIN, "detail", noticeId] as const,
};

/** Every notices read of any tenant / property (realtime and NOTICE_BROADCAST invalidation). */
export function isNoticesQueryKey(queryKey: readonly unknown[]): boolean {
  return queryKey[2] === NOTICES_DOMAIN;
}

/** The in-app row a published notice fans out to (fn_publish_scheduled_notices, web publish). */
export function isNoticeEvent(eventType: string): boolean {
  return eventType === "NOTICE_BROADCAST";
}
