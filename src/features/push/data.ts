/**
 * The push `data` object (V2-BACKEND-CONTRACT §1.4, built by `push-dispatch`)
 * and how a tap on it maps onto the in-app notification model:
 *
 *   { notification_id, event_type, tenant_id, property_id|null, audience|null,
 *     <entity key>: uuid, …, student_id|null }   (+ legacy `pass_id`)
 *
 * Never trusted: every field is validated, unknown keys are dropped, and the
 * routing still goes through the role's permission checks and RLS.
 */
import type { NotificationResponse } from "expo-notifications";

import type { Workspace, WorkspaceRole } from "@/features/auth/post-login";
import type { AppNotificationRow } from "@/lib/notifications";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVENT_RE = /^[A-Z][A-Z0-9_]{1,63}$/;

/** §1.1 entity keys, plus the legacy `pass_id` (§1.2). */
const ENTITY_KEYS = [
  "gate_pass_id",
  "gate_event_id",
  "visitor_id",
  "document_id",
  "complaint_id",
  "refund_id",
  "leave_request_id",
  "invoice_id",
  "payment_id",
  "notice_id",
  "conversation_id",
  "ticket_id",
  "allocation_id",
  "pass_id",
] as const;

export type PushAudience = "STUDENT" | "PARENT" | "WARDEN" | "ADMIN" | "ACCOUNTANT";

export interface PushData {
  notificationId: string;
  eventType: string;
  tenantId: string;
  propertyId: string | null;
  audience: PushAudience | null;
  studentId: string | null;
  /** Validated entity ids only (§1.1 keys). */
  entities: Record<string, string>;
}

function uuid(value: unknown): string | null {
  return typeof value === "string" && UUID_RE.test(value) ? value : null;
}

function toAudience(value: unknown): PushAudience | null {
  return value === "STUDENT" ||
    value === "PARENT" ||
    value === "WARDEN" ||
    value === "ADMIN" ||
    value === "ACCOUNTANT"
    ? value
    : null;
}

/**
 * Legacy rows (contract §1.2) that carry no `audience` but always go to one
 * role. push-dispatch already fills these in (§1.5); this only covers an
 * older dispatcher, so a multi-role user still lands in the right workspace.
 */
function fixedAudience(eventType: string): PushAudience | null {
  switch (eventType) {
    case "KYC_APPROVED":
    case "KYC_REJECTED":
      return "STUDENT";
    case "COMPLAINT_RESOLVED":
    case "REFUND_PENDING_APPROVAL":
    case "SUPPORT_TICKET_RESOLVED":
      return "ADMIN";
    case "REFUND_PENDING_VERIFICATION":
      return "WARDEN";
    default:
      return null;
  }
}

/** Parses a push `data` object; null when it is not a Hostylia notification push. */
export function parsePushData(raw: unknown): PushData | null {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  const record: Record<string, unknown> = { ...raw };
  const notificationId = uuid(record.notification_id);
  const tenantId = uuid(record.tenant_id);
  const eventType = typeof record.event_type === "string" && EVENT_RE.test(record.event_type) ? record.event_type : null;
  if (!notificationId || !tenantId || !eventType) return null;
  const entities: Record<string, string> = {};
  for (const key of ENTITY_KEYS) {
    const id = uuid(record[key]);
    if (id) entities[key] = id;
  }
  return {
    notificationId,
    eventType,
    tenantId,
    propertyId: uuid(record.property_id),
    audience: toAudience(record.audience) ?? fixedAudience(eventType),
    studentId: uuid(record.student_id),
    entities,
  };
}

/** The push data carried by a tap, or null (a local or foreign notification). */
export function pushDataFromResponse(response: NotificationResponse): PushData | null {
  return parsePushData(response.notification.request.content.data);
}

/**
 * An inbox row rebuilt from the push data, for when the database row cannot be
 * read (already dismissed on another device, offline). It carries the ids the
 * routing table needs; display extras (numbers, names) are absent.
 */
export function rowFromPushData(data: PushData): AppNotificationRow {
  const payload: Record<string, unknown> = { ...data.entities };
  if (data.audience) payload.audience = data.audience;
  if (data.studentId) payload.student_id = data.studentId;
  return {
    id: data.notificationId,
    tenant_id: data.tenantId,
    property_id: data.propertyId,
    recipient_user_id: null,
    event_type: data.eventType,
    channel: "IN_APP",
    template_key: "",
    payload,
    status: "DELIVERED",
    read_at: null,
    created_at: new Date().toISOString(),
  };
}

/** The portal role that serves a notification audience (contract §1.1). */
function roleForAudience(audience: PushAudience): WorkspaceRole {
  return audience === "ADMIN" ? "HOSTEL_ADMIN" : audience;
}

export type PushWorkspaceChoice =
  /** Route in the active workspace. */
  | { kind: "stay" }
  /** Switch to this workspace first (existing V15 flow), then route. */
  | { kind: "switch"; workspace: Workspace }
  /** The user holds no workspace in the push's tenant: open the inbox. */
  | { kind: "inbox" };

/**
 * Where a push for `data` should be opened. Only workspaces in the push's
 * tenant qualify; among them the one whose role serves the audience wins,
 * then the same property, then (parent) the same child. The active workspace
 * is kept whenever it already serves the push: a parent's child switch is
 * done by the target screen (`?child=`), never by a workspace switch, unless
 * the child lives in another tenant.
 */
export function chooseWorkspaceForPush(
  data: PushData,
  active: Workspace | null,
  workspaces: readonly Workspace[],
): PushWorkspaceChoice {
  const inTenant = workspaces.filter((w) => w.tenantId === data.tenantId && w.role !== "SUPER_ADMIN");
  if (inTenant.length === 0) return { kind: "inbox" };
  const wantedRole = data.audience ? roleForAudience(data.audience) : null;
  const serves = (w: Workspace) => wantedRole === null || w.role === wantedRole;

  if (active && active.tenantId === data.tenantId && serves(active)) {
    // Property-keyed workspaces (a warden / accountant / student row per
    // property): a push for another property opens that property's workspace
    // when the user holds one with the same role; otherwise the active one
    // (tenant-wide scope, or the push has no property). A parent with this
    // child under another workspace of the SAME tenant is still served here:
    // the parent portal switches child from `?child=`. A Hostel Admin's
    // property is not a workspace: PushBindings selects it before routing.
    if (
      data.propertyId &&
      active.role !== "PARENT" &&
      active.role !== "HOSTEL_ADMIN" &&
      active.propertyId !== null &&
      active.propertyId !== data.propertyId
    ) {
      const sameRoleThere = inTenant.find((w) => w.role === active.role && w.propertyId === data.propertyId);
      if (sameRoleThere) return { kind: "switch", workspace: sameRoleThere };
    }
    return { kind: "stay" };
  }

  const score = (w: Workspace): number => {
    let s = 0;
    if (wantedRole && w.role === wantedRole) s += 8;
    if (data.propertyId && w.propertyId === data.propertyId) s += 4;
    if (data.studentId && w.role === "PARENT" && w.studentId === data.studentId) s += 2;
    if (active && w.role === active.role) s += 1;
    return s;
  };
  const best = [...inTenant].sort((a, b) => score(b) - score(a))[0];
  if (!best) return { kind: "inbox" };
  if (active && best.key === active.key) return { kind: "stay" };
  // No workspace here serves that audience: stay put when already in the tenant.
  if (!serves(best) && active && active.tenantId === data.tenantId) return { kind: "stay" };
  return { kind: "switch", workspace: best };
}
