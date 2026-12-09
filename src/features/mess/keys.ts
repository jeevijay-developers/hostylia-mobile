/**
 * Query keys of the student Mess domain (plan §3: `[tenantId, scopeId, domain, …]`).
 *
 * Menus are per PROPERTY (every student of the hostel reads the same
 * published menus), ratings are per STUDENT. Both live under the "mess"
 * domain so one predicate (`isMessQueryKey`) matches every mess read.
 * Import-free so notification / workspace code can use it without pulling
 * in the query module.
 */
type Id = string | null | undefined;

export const MESS_DOMAIN = "mess";

export const messKeys = {
  /** Today's published menus ("YYYY-MM-DD" = the property's today). Shared by Home and the Mess tab. */
  today: (tenantId: string | null, propertyId: Id, today: string) =>
    [tenantId, propertyId ?? null, MESS_DOMAIN, "today", today] as const,
  /** Published menus for today … today + 7 (week view + "This week's special"). */
  week: (tenantId: string | null, propertyId: Id, today: string) =>
    [tenantId, propertyId ?? null, MESS_DOMAIN, "week", today] as const,
  /** Published menus of the last HISTORY_DAYS days (not today). */
  history: (tenantId: string | null, propertyId: Id, today: string) =>
    [tenantId, propertyId ?? null, MESS_DOMAIN, "history", today] as const,
  /** The student's own ratings (newest first, bounded). */
  feedback: (tenantId: string | null, studentId: Id) =>
    [tenantId, studentId ?? null, MESS_DOMAIN, "feedback"] as const,
};

/** Matches every mess query of any property / student / tenant. */
export function isMessQueryKey(queryKey: readonly unknown[]): boolean {
  return queryKey[2] === MESS_DOMAIN;
}
