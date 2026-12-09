/**
 * Query keys of the parent portal (V2-PLAN §3: `[tenantId, studentId, domain, …]`).
 *
 * Every parent read is scoped to the SELECTED linked child: the child's
 * tenant first, then its `students.id`. Reused student modules (fees, gate
 * passes, attendance, leave) already key by `[tenantId, studentId, …]`, so a
 * parent and the child's own app never share a cache entry across users
 * (the cache is cleared on sign-out and workspace switch anyway).
 *
 * Import-free so notification / provider code can match keys without
 * pulling in the query modules.
 */
type Id = string | null | undefined;

export const GATE_EVENTS_DOMAIN = "gate-events";
export const PARENT_NOTICES_DOMAIN = "notices";
export const KYC_DOMAIN = "kyc";
export const CONTACTS_DOMAIN = "hostel-contacts";
/** Parent ↔ hostel chat (conversation, thread, unread). */
export const CHAT_DOMAIN = "chat";

export const parentKeys = {
  /** Latest gate scans of the child (live in/out card). */
  gateEvents: (tenantId: string | null, studentId: Id) =>
    [tenantId, studentId ?? null, GATE_EVENTS_DOMAIN, "latest"] as const,
  /** The child's last 30 scans (Attendance + Gate Pass "Gate activity"; web shares one entry too). */
  gateActivity: (tenantId: string | null, studentId: Id) =>
    [tenantId, studentId ?? null, GATE_EVENTS_DOMAIN, "activity"] as const,
  /** Scans inside one property-local month ("YYYY-MM"), for the selected-day card. */
  gateEventsMonth: (tenantId: string | null, studentId: Id, month: string) =>
    [tenantId, studentId ?? null, GATE_EVENTS_DOMAIN, "month", month] as const,
  /** Scans recorded against one gate pass (pass detail). */
  gateEventsForPass: (tenantId: string | null, studentId: Id, passId: string) =>
    [tenantId, studentId ?? null, GATE_EVENTS_DOMAIN, "pass", passId] as const,
  /** The child's KYC document states (only with `can_view_documents`). */
  kyc: (tenantId: string | null, studentId: Id) => [tenantId, studentId ?? null, KYC_DOMAIN, "parent-summary"] as const,
  /**
   * Parent notice feed (audience ALL / PARENTS) of the child's property. The
   * domain sits at index 2, so `isNoticesQueryKey` (realtime and
   * NOTICE_BROADCAST invalidation) matches it too.
   */
  notices: (tenantId: string | null, studentId: Id) =>
    [tenantId, studentId ?? null, PARENT_NOTICES_DOMAIN, "parent-feed"] as const,
  /** One parent notice (detail screen); domain at index 2, so realtime / NOTICE_BROADCAST refresh it. */
  notice: (tenantId: string | null, studentId: Id, noticeId: string) =>
    [tenantId, studentId ?? null, PARENT_NOTICES_DOMAIN, "parent-detail", noticeId] as const,
  /** Office contact + on-duty wardens (B15) or the office fallback. */
  contacts: (tenantId: string | null, studentId: Id, source: "rpc" | "office") =>
    [tenantId, studentId ?? null, CONTACTS_DOMAIN, source] as const,
  /**
   * The child's chat with the hostel: B8 open-parent-chat (find-or-create)
   * or the contract §5.2 fallback read of an existing conversation.
   */
  chatConversation: (tenantId: string | null, studentId: Id) =>
    [tenantId, studentId ?? null, CHAT_DOMAIN, "conversation"] as const,
  /** One conversation of the child: status + participants (roles, read receipts). */
  chatMeta: (tenantId: string | null, studentId: Id, conversationId: Id) =>
    [tenantId, studentId ?? null, CHAT_DOMAIN, "meta", conversationId ?? null] as const,
  /** The newest messages of one conversation of the child. */
  chatThread: (tenantId: string | null, studentId: Id, conversationId: Id) =>
    [tenantId, studentId ?? null, CHAT_DOMAIN, "thread", conversationId ?? null] as const,
  /** Which linked child a conversation id from a notification belongs to (sibling switch). */
  chatOwner: (tenantId: string | null, studentId: Id, conversationId: Id) =>
    [tenantId, studentId ?? null, CHAT_DOMAIN, "owner", conversationId ?? null] as const,
  /**
   * Unread messages per LINKED child of this hostel (tab badge, Home alert,
   * sibling hint). Not one child's data, so the student slot is null and a
   * child switch keeps it (it already covers every linked child).
   */
  chatUnread: (tenantId: string | null, userId: Id, childIds: readonly string[]) =>
    // Prefixed so a one-child list never equals a bare student id (isChildScopedKey).
    [tenantId, null, CHAT_DOMAIN, "unread", userId ?? null, `children:${childIds.join(",")}`] as const,
};

/** Gate scans of any child (realtime / GATE_* notification invalidation). */
export function isGateEventsQueryKey(queryKey: readonly unknown[]): boolean {
  return queryKey[2] === GATE_EVENTS_DOMAIN;
}

/**
 * Gate-pass reads of any student (`gatePassKeys` in gate-pass/queries.ts,
 * domain "gate-passes"), matched here without importing the query module.
 */
export function isAnyGatePassKey(queryKey: readonly unknown[]): boolean {
  return queryKey[2] === "gate-passes";
}

/**
 * Whether a cached query belongs to `studentId` (any position in the key):
 * the parent provider drops these after the parent switches child, so the
 * previous child's data never lingers in memory.
 */
export function isChildScopedKey(queryKey: readonly unknown[], studentId: string): boolean {
  return queryKey.some((part) => part === studentId);
}

/** GATE_EVENT / LATE_ENTRY / GATE_PASS_* rows (B1) change the in/out card. */
export function isGateActivityEvent(eventType: string): boolean {
  return eventType === "GATE_EVENT" || eventType === "LATE_ENTRY" || eventType.startsWith("GATE_PASS_");
}

/** The KYC state of one child (`parentKeys.kyc`, the Fees pay lock), for pull-to-refresh. */
export function isKycQueryKeyFor(queryKey: readonly unknown[], studentId: string): boolean {
  return queryKey[1] === studentId && queryKey[2] === KYC_DOMAIN;
}

/** Any parent chat read (realtime, CHAT_MESSAGE notifications, mark read). */
export function isChatQueryKey(queryKey: readonly unknown[]): boolean {
  return queryKey[2] === CHAT_DOMAIN;
}

/**
 * Chat reads that change with every message: the thread, its read receipts
 * (meta) and the unread counts. NOT the open (B8 find-or-create is rate
 * limited, 30 per 10 min) nor the owner lookup, which only pull-to-refresh
 * re-runs.
 */
export function isChatLiveQueryKey(queryKey: readonly unknown[]): boolean {
  return queryKey[2] === CHAT_DOMAIN && (queryKey[3] === "thread" || queryKey[3] === "meta" || queryKey[3] === "unread");
}

/** CHAT_MESSAGE (B8 trigger) and any later CHAT_* row. */
export function isChatEvent(eventType: string): boolean {
  return eventType.startsWith("CHAT_");
}
