/**
 * Query keys of the student Complaints domain (plan §3: `[tenantId, scopeId, domain, …]`).
 *
 * - The student's own complaints, their comments, reopen stamp and photo
 *   metadata live under `[tenantId, studentId, "complaints", …]`, so one
 *   predicate (`isComplaintQueryKey`) refreshes them after realtime or a
 *   COMPLAINT_* notification.
 * - Signed photo URLs are a separate domain ("complaint-media") so a refresh
 *   never re-signs every thumbnail; they re-sign on their own timer.
 * - Categories and the office contact are per PROPERTY.
 *
 * Import-free so notification / workspace code can use it without pulling in
 * the query module.
 */
type Id = string | null | undefined;

export const COMPLAINTS_DOMAIN = "complaints";

export const complaintKeys = {
  all: (tenantId: string | null, studentId: Id) => [tenantId, studentId ?? null, COMPLAINTS_DOMAIN] as const,
  list: (tenantId: string | null, studentId: Id) =>
    [tenantId, studentId ?? null, COMPLAINTS_DOMAIN, "list"] as const,
  detail: (tenantId: string | null, studentId: Id, complaintId: string) =>
    [tenantId, studentId ?? null, COMPLAINTS_DOMAIN, "detail", complaintId] as const,
  reopenedAt: (tenantId: string | null, studentId: Id, complaintId: string) =>
    [tenantId, studentId ?? null, COMPLAINTS_DOMAIN, "reopened-at", complaintId] as const,
  attachments: (tenantId: string | null, studentId: Id, complaintId: string) =>
    [tenantId, studentId ?? null, COMPLAINTS_DOMAIN, "attachments", complaintId] as const,
  comments: (tenantId: string | null, studentId: Id, complaintId: string) =>
    [tenantId, studentId ?? null, COMPLAINTS_DOMAIN, "comments", complaintId] as const,
  createdBy: (tenantId: string | null, studentId: Id, complaintId: string) =>
    [tenantId, studentId ?? null, COMPLAINTS_DOMAIN, "created-by", complaintId] as const,
  /** Owner lookup for a deep-linked complaint (parent sibling switch), under the CURRENT child's key. */
  owner: (tenantId: string | null, studentId: Id, complaintId: string) =>
    [tenantId, studentId ?? null, COMPLAINTS_DOMAIN, "owner", complaintId] as const,
  resolvedBy: (tenantId: string | null, studentId: Id, userId: string) =>
    [tenantId, studentId ?? null, COMPLAINTS_DOMAIN, "resolved-by", userId] as const,
  bedCode: (tenantId: string | null, studentId: Id, bedId: string) =>
    [tenantId, studentId ?? null, COMPLAINTS_DOMAIN, "bed", bedId] as const,
  photoUrl: (tenantId: string | null, studentId: Id, documentId: string) =>
    [tenantId, studentId ?? null, "complaint-media", documentId] as const,
  categories: (tenantId: string | null, propertyId: Id) =>
    [tenantId, propertyId ?? null, "complaint-categories"] as const,
  officeContact: (tenantId: string | null, propertyId: Id) =>
    [tenantId, propertyId ?? null, "hostel-contact"] as const,
};

/** Every student complaint read (list, detail, comments, photos metadata), never the signed URLs. */
export function isComplaintQueryKey(queryKey: readonly unknown[]): boolean {
  return queryKey[2] === COMPLAINTS_DOMAIN;
}

/**
 * Comments only. `complaint_comments` is not in the realtime publication, so
 * a COMPLAINT_MESSAGE notification is the live signal for a staff reply.
 */
export function isComplaintCommentsKey(queryKey: readonly unknown[]): boolean {
  return queryKey[2] === COMPLAINTS_DOMAIN && queryKey[3] === "comments";
}

/** COMPLAINT_MESSAGE, COMPLAINT_RESOLVED_SUBMITTER, … (fn_notify_complaint_message & co.). */
export function isComplaintEvent(eventType: string): boolean {
  return eventType.startsWith("COMPLAINT_");
}
