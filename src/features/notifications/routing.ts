/**
 * Where a notification leads in the CURRENT role (V2-PLAN Phase 1 "deep
 * links"). Port of the web bell's `handleItemClick` (NotificationBell.tsx),
 * extended to the mobile portals and to the event types the live database
 * actually sends (checked 2026-12-07):
 *
 * | Signal                                   | Student      | Warden          | Admin                    | Accountant | Parent      |
 * |------------------------------------------|--------------|-----------------|--------------------------|------------|-------------|
 * | `complaint_id` / COMPLAINT_*             | Complaint⁶   | Complaints tab  | Complaint¹⁸ / Operations → Complaints | – | Complaints  |
 * | `gate_pass_id` / `pass_id` / GATE_PASS_* | Pass detail¹ | Gate pass¹³     | Operations → Gate pass¹³ | –          | Gate Pass   |
 * | VISITOR_GATE                             | Home²⁴       | Gate (visitors) | Operations → Visitors    | –          | –           |
 * | `refund_id` / REFUND_*                   | Refund²      | –²⁵             | Approvals → Refund¹⁷     | Refund²¹   | Fees        |
 * | `invoice_id` / FEE_* / PAYMENT_*         | Invoice / Receipt³ | –               | Invoice / Payment / Dues¹⁹ | Invoice / Payment²¹ | Fees |
 * | NOTICE_BROADCAST                         | Notices⁷     | Notices¹⁵       | Operations → Notices¹⁵   | –          | Notices²³   |
 * | ADMISSION_*                              | Profile⁸     | Students¹²      | Students (applicants)    | –          | –           |
 * | KYC_* (incl. KYC_SUBMITTED, B1)          | KYC documents| Students → KYC¹²| Approvals → KYC¹⁷        | –          | –           |
 * | LEAVE_REQUEST_*                          | Leave⁴       | Leave review⁹   | Approvals → Leave⁹       | –          | Leave²³     |
 * | GATE_EVENT / LATE_ENTRY (B1)             | –            | Gate (feed)     | Operations → Gate (feed) | –          | Home¹⁰      |
 * | GATE_PASS_OVERDUE (`pass_id`)            | –            | Gate (scan)¹⁴   | Operations → Gate (scan) | –          | Home²³      |
 * | GATE_PASS_ESCALATED (B23, `gate_pass_id`)| –            | –               | Operations → Gate pass¹³ | –          | –           |
 * | CHAT_MESSAGE / `conversation_id` (B8)    | –            | Chat thread¹¹   | –¹¹                      | –          | Chat        |
 * | MOVE_OUT_*                               | Give notice⁵ | Students → Move-outs¹² | Students → Move-outs | –        | –           |
 * | SUBSCRIPTION_* / PLAN_* (plan expiry)¹⁶  | –            | –               | Dashboard (banner)       | –          | –           |
 * | `ticket_id` / SUPPORT_TICKET_*²⁰         | –            | –               | Operations → Support ticket | –       | –           |
 *
 * ¹ Student: GATE_PASS_APPROVED / _REJECTED (B1) carry `gate_pass_id`, so the
 *   pass detail opens (`?id=`); without an id the Gate Pass tab.
 * ² Student: with `refund_id` the refund detail (`?id=`), else the Refunds list.
 * ³ Student: PAYMENT_* with `payment_id` opens that receipt, without one the
 *   receipts list; FEE_* / `invoice_id` opens the invoice detail, else the Fees tab.
 * ⁴ Student: with `leave_request_id` the leave detail (`?id=`), else the Leave
 *   list; needs `attendance_view` (web shows leave on the attendance page).
 * ⁵ Student: MOVE_OUT_NOTICE_* opens the notice status (needs `profile_view`,
 *   the allocation read); MOVE_OUT_COMPLETED opens Home (contract §1.3).
 * ⁶ Student: COMPLAINT_MESSAGE / COMPLAINT_RESOLVED_SUBMITTER carry
 *   `complaint_id`, so the complaint detail opens (`?id=`); without an id the
 *   Complaints tab. Needs `complaints_view`.
 * ⁷ Student: today's payload is { title, body } (no id), so the Notices list
 *   opens; a payload with `notice_id` opens that notice. Needs `notices_view`.
 * ⁸ Student: the admission was approved, so the Profile's Academic tab
 *   (admission status, joined date, hostel stay). Needs `profile_view`.
 *
 * ⁹ Staff: LEAVE_REQUEST_SUBMITTED carries `leave_request_id`, so that request
 *   opens (`?id=`) in the Attendance stack's leave screen (warden; needs
 *   `attendance_view`, the leave_requests read) or Approvals → Leave (admin).
 * ¹⁰ Parent: the in/out card on Home for that child (contract §1.3).
 * ¹¹ Warden: with `conversation_id` that thread (Brief stack, `?id=`), else
 *   the Messages inbox; open to every warden (web MessagesPanel). Admin: no
 *   target, an admin is not a chat participant (RLS can_access_conversation)
 *   and web has no admin chat screen.
 * ¹² Warden: the Students tab (`?view=kyc` / `?view=moveouts` / `?status=APPLICANT`)
 *   needs `students_view` (its StaffModuleGuard key); KYC falls back to the
 *   Brief's KYC preview without it. KYC_SUBMITTED's `document_id` is passed
 *   as `?doc=`, so the queue opens that document's review (or its viewer once
 *   decided), like the admin Approvals route.
 * ¹³ Staff: with a pass id the Gate tab (approvals) opens and pushes that
 *   pass (`?passId=`, needs `gate_passes_view`); without one the approvals list.
 *   Admins (D-ADMIN-GATE, B23) get GATE_PASS_REQUESTED only as a fallback (no
 *   active warden can act) or opt-in, and GATE_PASS_ESCALATED when a pass is
 *   still pending past the property threshold; both open the same approval.
 * ¹⁴ Staff: the Gate Scan tab's "currently out" list, overdue first (needs
 *   gate_passes_view + gate_passes_edit + gate_events, the Scan tab's web
 *   guard); a warden without them gets the Brief's "Overdue returns".
 * ¹⁵ Staff: a payload with `notice_id` opens that notice (Brief / Operations
 *   stack → notice detail `?id=`); today's scheduler payload is { title,
 *   body }, so the Notices list. Warden needs `notices`.
 *
 * ¹⁶ B24 (20261208092100 fn_scan_subscription_expiry, cron
 *   'subscription-expiry-scan', daily 09:00 IST) sends SUBSCRIPTION_EXPIRING /
 *   SUBSCRIPTION_EXPIRED with `subscription_id` (audience ADMIN) to the
 *   tenant's active Hostel Admins, once per state per period. They open the
 *   Dashboard, whose plan-expiry banner (web usePlanExpiry rule) shows the
 *   state; PLAN_* is not sent and routes the same way.
 * ¹⁷ Admin: REFUND_PENDING_APPROVAL carries `refund_id`, so that refund's
 *   detail (with the decision) opens (`/admin/approvals/refund-detail?id=`);
 *   without an id the Refunds queue. KYC_SUBMITTED (B1) carries
 *   `document_id`, so Approvals → KYC opens that document's review (`?doc=`).
 * ¹⁸ Admin: every COMPLAINT_* the database sends to admins (CREATED, ASSIGNED,
 *   SLA_BREACH = the escalation, MESSAGE, RESOLVED, REOPEN_OVERRIDE) carries
 *   `complaint_id`, so that complaint opens directly (assign / status actions inside);
 *   without an id the Operations hub's Complaints segment.
 * ¹⁹ Admin (Finance tab Stack): `payment_id` → that payment; PAYMENT_*
 *   without one (PAYMENT_RECEIPT carries { amount_paise, payment_number })
 *   → Payments searched by that number; `invoice_id` → that invoice;
 *   FEE_OVERDUE (no id) → Outstanding dues; other FEE_* → Invoices.
 *
 * ²⁰ Admin: SUPPORT_TICKET_RESOLVED (contract routing table) carries
 *   { title, body, ticket_id } (checked 2026-12-08), so that ticket's thread
 *   opens (`/admin/operations/support-ticket?id=`, Close lives there); without
 *   an id the Support list. SUPPORT_SESSION_STARTED (support access granted
 *   to the Hostylia team) has no mobile screen: the detail sheet shows it.
 * ²¹ Accountant (read-only portal; each needs the tab's key: `refunds`,
 *   `payments_view`, `invoices_view`): `refund_id` → that refund in the
 *   Refunds tab (`/accountant/refunds/refund-detail?id=`); REFUND_APPROVED /
 *   _REJECTED (payload { title, reason, refund_number }, checked 2026-12-08)
 *   → that refund, resolved from its number at the property
 *   (`refund-detail?number=`, uniq_refunds_property_number); with no number
 *   → Refunds History (`?view=history`), other REFUND_* → Pending.
 *   `payment_id` → that payment; PAYMENT_* with `payment_number` → Payments
 *   searched by it. `invoice_id` → that invoice; FEE_OVERDUE (payload
 *   `invoice_number`, no id) → Invoices searched by the number, else
 *   Invoices filtered to Overdue; other FEE_* → Invoices.
 *
 * Staff targets need the module's StaffModuleGuard key (students_view,
 * complaints, gate_any, attendance_view, notices); admin permissions are all true.
 *
 * ²² Accountant, granted operational modules (web avatar "Tools"; V1 keeps
 *   them on web): COMPLAINT_* (`complaints`), GATE_* / VISITOR_GATE /
 *   LATE_ENTRY (`gate_any`) and NOTICE_BROADCAST (`notices`) have no phone
 *   screen, so `notificationWebPath` gives the web page and the inbox detail
 *   sheet (which shows the full title and body, e.g. the notice text) offers
 *   "Open on web". Without the grant the sheet alone is shown.
 *
 * ²³ Parent: every target adds `?child=<student_id>&n=<notification id>` so
 *   the parent scope switches to that (linked) child first. Gate pass →
 *   the pass detail in the Gate Pass tab (`id`; the tab without one), GATE_EVENT / LATE_ENTRY / overdue → Home (live
 *   in/out card), CHAT_MESSAGE → Chat (`conversationId`; the thread of that
 *   conversation, switching only to a linked child that owns it when the row
 *   has no `student_id`), FEE_* / `invoice_id`
 *   → the Fees invoice detail (`id`), PAYMENT_* with `payment_id` → that
 *   receipt, REFUND_* → Fees, NOTICE_BROADCAST → the notice detail (`id`;
 *   the Notices list without one), LEAVE_REQUEST_* → the leave detail (`id`,
 *   B15; the Leave list without one), COMPLAINT_* → Complaints
 *   (`complaintId`). Rows without `student_id` (FEE_REMINDER, legacy
 *   PAYMENT_RECEIPT with only `payment_number` → Fees › Payments receipts,
 *   NOTICE_BROADCAST without `notice_id` → Notices with the row's
 *   `property`, COMPLAINT_RESOLVED_SUBMITTER; contract §1.2) carry
 *   `?owner=<notification id>` instead: the target switches ONCE to the
 *   linked child that owns the record (read under RLS, checked against the
 *   linked list), else "not found" / "not shared".
 *
 * ²⁴ Student: VISITOR_GATE (B1.3, the host student's own visitor arrived /
 *   left) opens Home (contract §1.3); the student portal has no visitor log.
 *
 * ²⁵ Warden: refunds have no phone screen, so `notificationWebPath` gives the
 *   web page and the detail sheet offers "Open on web":
 *   REFUND_PENDING_VERIFICATION (deposit clearance) → the web Daily Brief,
 *   which lists it (`refund_verification`); other REFUND_* → web Refunds
 *   (`refunds`), as in the web bell.
 *
 * PAYMENT_NEEDS_RECONCILIATION (20261226090000; reasons include
 * activation_failed and refunded_outside_app) carries `payment_id` for admins
 * and accountants, so that payment opens with a banner that says what to
 * check. PAYMENT_CAPTURE_ALERT goes to super admins, who have no phone portal,
 * and names no payment: the detail sheet only.
 *
 * Push (Phase 6, audit 2026-12-08, V2-BACKEND-CONTRACT §1.5): every
 * event_type a push can carry for a role in the plan's mapping (pass
 * decision, fee due, complaint update, notice; new pass, new / assigned
 * complaint, late return, KYC submitted, refund pending; child out / in /
 * late, chat) resolves to a screen above. Admin CHAT_MESSAGE (only when an
 * admin was added as a participant) and Warden REFUND_PENDING_VERIFICATION
 * (deposit clearance is web-only²⁵) open the inbox detail sheet.
 *
 * Everything else (staff invites, support sessions, and the
 * "–" cells above) has no mobile screen yet: `null`, and the inbox shows the
 * detail sheet.
 *
 * Every target is checked against the same permission the shell used to
 * decide which tabs exist, because NativeTabs cannot focus a tab that has no
 * trigger. RLS still decides what the target screen can read.
 */
import type { Href } from "expo-router";

import type { WorkspaceRole } from "@/features/auth/post-login";
import {
  accountantStack,
  accountantTab,
  adminStack,
  adminTab,
  parentStack,
  parentTab,
  studentStack,
  studentTab,
  wardenStack,
  wardenTab,
} from "@/lib/routes";

import type { AppNotificationRow } from "@/lib/notifications";
import { grantedAccountantWebModule, type AccountantWebModuleKey } from "@/features/finance/accountant/web-modules";

export interface NotificationRouteContext {
  role: WorkspaceRole | null;
  /** Active workspace permissions (the shell snapshot's `can`). */
  can: (key: string) => boolean;
  /** Raw permission bag (web-module grants for the "Open on web" hand-off). */
  bag?: Record<string, boolean>;
}

type Kind =
  | "complaint"
  | "gatePass"
  | "visitor"
  | "refund"
  | "fee"
  | "payment"
  | "notice"
  | "kyc"
  | "leave"
  | "gateEvent"
  | "overdue"
  | "chat"
  | "moveOut"
  | "admission"
  /** Tenant subscription / plan reminders (SUBSCRIPTION_* / PLAN_*), admin dashboard banner. */
  | "plan"
  /** Hostylia support tickets (`ticket_id` / SUPPORT_TICKET_*), admin only. */
  | "support"
  | null;

function str(payload: Record<string, unknown>, key: string): string | null {
  const value = payload[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

/** What a notification is about, from its payload ids first, then its event type. */
export function notificationKind(row: AppNotificationRow): Kind {
  const p = row.payload ?? {};
  const event = row.event_type;
  if (str(p, "complaint_id") || event.startsWith("COMPLAINT_")) return "complaint";
  if (event === "VISITOR_GATE") return "visitor";
  if (event === "GATE_PASS_OVERDUE") return "overdue";
  if (event === "GATE_EVENT" || event === "LATE_ENTRY" || str(p, "gate_event_id")) return "gateEvent";
  if (str(p, "conversation_id") || event.startsWith("CHAT_")) return "chat";
  if (str(p, "gate_pass_id") || str(p, "pass_id") || event.startsWith("GATE_PASS_")) return "gatePass";
  if (str(p, "refund_id") || event.startsWith("REFUND_")) return "refund";
  if (event.startsWith("PAYMENT_")) return "payment";
  if (str(p, "invoice_id") || event.startsWith("FEE_")) return "fee";
  if (event === "NOTICE_BROADCAST") return "notice";
  if (event.startsWith("KYC_")) return "kyc";
  if (str(p, "leave_request_id") || event.startsWith("LEAVE_REQUEST_")) return "leave";
  if (event.startsWith("MOVE_OUT_")) return "moveOut";
  if (event.startsWith("ADMISSION_")) return "admission";
  if (event.startsWith("SUBSCRIPTION_") || event.startsWith("PLAN_")) return "plan";
  if (str(p, "ticket_id") || event.startsWith("SUPPORT_TICKET_")) return "support";
  return null;
}

/** The screen to open for `row` in the current role, or null (show the detail sheet). */
export function notificationTarget(
  row: AppNotificationRow,
  ctx: NotificationRouteContext,
): Href | null {
  const kind = notificationKind(row);
  if (!kind || row.event_type === "PAYMENT_CAPTURE_ALERT") return null;
  const complaintId = str(row.payload ?? {}, "complaint_id");
  // Staff: the Complaints list opens `?complaintId=` once (pushes the detail),
  // so Back lands on the list.
  const complaintParams = complaintId ? { complaintId } : undefined;
  const { can } = ctx;

  switch (ctx.role) {
    case "STUDENT":
      switch (kind) {
        case "complaint":
          if (!can("complaints_view")) return null;
          return complaintId ? { pathname: studentStack.complaintDetail, params: { id: complaintId } } : studentTab.complaints;
        case "gatePass": {
          if (!can("gate_passes_view")) return null;
          const passId = str(row.payload ?? {}, "gate_pass_id") ?? str(row.payload ?? {}, "pass_id");
          return passId ? { pathname: studentStack.gatePassDetail, params: { id: passId } } : studentTab.gatePass;
        }
        case "refund": {
          if (!can("finance_view")) return null;
          const refundId = str(row.payload ?? {}, "refund_id");
          return refundId ? { pathname: studentStack.refundDetail, params: { id: refundId } } : studentStack.refunds;
        }
        case "payment": {
          if (!can("finance_view")) return null;
          const paymentId = str(row.payload ?? {}, "payment_id");
          return paymentId
            ? { pathname: studentStack.receipt, params: { id: paymentId } }
            : { pathname: studentStack.payments, params: { mode: "receipts" } };
        }
        case "fee": {
          if (!can("finance_view")) return null;
          const invoiceId = str(row.payload ?? {}, "invoice_id");
          return invoiceId ? { pathname: studentStack.invoiceDetail, params: { id: invoiceId } } : studentTab.fees;
        }
        case "notice": {
          if (!can("notices_view")) return null;
          const noticeId = str(row.payload ?? {}, "notice_id");
          return noticeId ? { pathname: studentStack.noticeDetail, params: { id: noticeId } } : studentStack.notices;
        }
        case "admission":
          return can("profile_view") ? { pathname: studentStack.profile, params: { tab: "academic" } } : null;
        case "kyc":
          // KYC_APPROVED / KYC_REJECTED: the documents screen (re-upload on rejection).
          return can("profile_view") ? studentStack.kyc : null;
        case "leave": {
          if (!can("attendance_view")) return null;
          const leaveId = str(row.payload ?? {}, "leave_request_id");
          return leaveId ? { pathname: studentStack.leaveDetail, params: { id: leaveId } } : studentStack.leave;
        }
        case "moveOut":
          if (row.event_type === "MOVE_OUT_COMPLETED") return studentTab.home;
          return can("profile_view") ? studentStack.giveNotice : null;
        case "visitor":
          // ²⁴ VISITOR_GATE: the student's own visitor at the gate.
          return studentTab.home;
        default:
          return null;
      }

    case "WARDEN":
      switch (kind) {
        case "complaint":
          return can("complaints") ? { pathname: wardenTab.complaints, params: complaintParams } : null;
        case "gatePass": {
          if (!can("gate_any")) return null;
          const passId = str(row.payload ?? {}, "gate_pass_id") ?? str(row.payload ?? {}, "pass_id");
          if (passId && can("gate_passes_view")) {
            return { pathname: wardenTab.gate, params: { tab: "approvals", passId } };
          }
          return row.event_type === "GATE_PASS_REQUESTED" || passId
            ? { pathname: wardenTab.gate, params: { tab: "approvals" } }
            : wardenTab.gate;
        }
        case "visitor":
          return can("gate_any") ? { pathname: wardenTab.gate, params: { tab: "visitors" } } : null;
        case "gateEvent":
          // LATE_ENTRY (B1): the live feed shows the late return.
          return can("gate_any") ? { pathname: wardenTab.gate, params: { tab: "feed" } } : null;
        case "overdue":
          // The Gate Scan tab's "currently out" list (overdue first), else the Brief's "Overdue returns".
          return can("gate_any") && can("gate_passes_view") && can("gate_passes_edit") && can("gate_events")
            ? { pathname: wardenTab.gate, params: { tab: "scan" } }
            : wardenTab.brief;
        case "notice": {
          if (!can("notices")) return null;
          const noticeId = str(row.payload ?? {}, "notice_id");
          return noticeId ? { pathname: wardenStack.noticeDetail, params: { id: noticeId } } : wardenStack.notices;
        }
        case "kyc": {
          // KYC_SUBMITTED (B1): the Students tab's KYC queue (students_view), else the Brief's preview.
          // The payload's `document_id` opens that document's review (`?doc=`), as for admins.
          if (!can("students_view")) return wardenTab.brief;
          const documentId = str(row.payload ?? {}, "document_id");
          return {
            pathname: wardenTab.students,
            params: documentId ? { view: "kyc", doc: documentId } : { view: "kyc" },
          };
        }
        case "moveOut":
          // MOVE_OUT_* : the Students tab's move-out notices.
          return can("students_view") ? { pathname: wardenTab.students, params: { view: "moveouts" } } : null;
        case "admission":
          // ADMISSION_* : new / changed applicants in the directory.
          return can("students_view") ? { pathname: wardenTab.students, params: { status: "APPLICANT" } } : null;
        case "leave": {
          if (!can("attendance_view")) return null;
          const leaveId = str(row.payload ?? {}, "leave_request_id");
          return leaveId ? { pathname: wardenStack.leaveReview, params: { id: leaveId } } : wardenStack.leaveReview;
        }
        case "chat": {
          // CHAT_MESSAGE: that conversation's thread, else the Messages inbox (Brief stack).
          const conversationId = str(row.payload ?? {}, "conversation_id");
          return conversationId ? { pathname: wardenStack.conversation, params: { id: conversationId } } : wardenStack.messages;
        }
        default:
          return null;
      }

    case "HOSTEL_ADMIN":
      switch (kind) {
        case "complaint":
          // ¹⁸ COMPLAINT_CREATED / _ASSIGNED / _SLA_BREACH (escalation) / _MESSAGE /
          // _RESOLVED / _REOPEN_OVERRIDE carry `complaint_id`: open that complaint
          // (the Operations hub sits below it, so Back lands on Complaints).
          return complaintId
            ? { pathname: adminStack.complaintDetail, params: { id: complaintId } }
            : { pathname: adminTab.operations, params: { segment: "complaints" } };
        case "gatePass": {
          const passId = str(row.payload ?? {}, "gate_pass_id") ?? str(row.payload ?? {}, "pass_id");
          return {
            pathname: adminTab.operations,
            params: passId ? { segment: "gate", tab: "approvals", passId } : { segment: "gate", tab: "approvals" },
          };
        }
        case "visitor":
          return { pathname: adminTab.operations, params: { segment: "visitors" } };
        case "gateEvent":
          return { pathname: adminTab.operations, params: { segment: "gate", tab: "feed" } };
        case "overdue":
          return { pathname: adminTab.operations, params: { segment: "gate", tab: "scan" } };
        case "refund": {
          // REFUND_PENDING_APPROVAL carries `refund_id`: open that refund (decision inside).
          const refundId = str(row.payload ?? {}, "refund_id");
          return refundId
            ? { pathname: adminStack.refundDetail, params: { id: refundId } }
            : { pathname: adminTab.approvals, params: { segment: "refunds" } };
        }
        case "kyc": {
          // KYC_SUBMITTED (B1) carries `document_id`: open that document's review.
          const documentId = str(row.payload ?? {}, "document_id");
          return {
            pathname: adminTab.approvals,
            params: documentId ? { segment: "kyc", doc: documentId } : { segment: "kyc" },
          };
        }
        case "moveOut":
          return { pathname: adminTab.students, params: { view: "moveouts" } };
        case "admission":
          return { pathname: adminTab.students, params: { status: "APPLICANT" } };
        case "leave": {
          const leaveId = str(row.payload ?? {}, "leave_request_id");
          return { pathname: adminTab.approvals, params: leaveId ? { segment: "leave", id: leaveId } : { segment: "leave" } };
        }
        case "payment": {
          const paymentId = str(row.payload ?? {}, "payment_id");
          if (paymentId) return { pathname: adminStack.financePaymentDetail, params: { id: paymentId } };
          const paymentNumber = str(row.payload ?? {}, "payment_number");
          return paymentNumber ? { pathname: adminStack.financePayments, params: { q: paymentNumber } } : adminStack.financePayments;
        }
        case "fee": {
          const invoiceId = str(row.payload ?? {}, "invoice_id");
          if (invoiceId) return { pathname: adminStack.financeInvoiceDetail, params: { id: invoiceId } };
          return row.event_type === "FEE_OVERDUE" ? adminStack.financeDues : adminStack.financeInvoices;
        }
        case "notice": {
          const noticeId = str(row.payload ?? {}, "notice_id");
          return noticeId ? { pathname: adminStack.noticeDetail, params: { id: noticeId } } : adminStack.notices;
        }
        case "plan":
          // The Dashboard shows the plan-expiry banner with Billing / Support hand-offs.
          return adminTab.dashboard;
        case "support": {
          const ticketId = str(row.payload ?? {}, "ticket_id");
          return ticketId ? { pathname: adminStack.supportTicket, params: { id: ticketId } } : adminStack.support;
        }
        default:
          return null;
      }

    case "ACCOUNTANT":
      // ²¹ Read-only portal: each target opens in its own tab Stack.
      switch (kind) {
        case "refund": {
          if (!can("refunds")) return null;
          const refundId = str(row.payload ?? {}, "refund_id");
          if (refundId) return { pathname: accountantStack.refundsRefundDetail, params: { id: refundId } };
          // REFUND_APPROVED / REFUND_REJECTED carry only the refund number: resolved on the detail route.
          const refundNumber = str(row.payload ?? {}, "refund_number");
          if (refundNumber) return { pathname: accountantStack.refundsRefundDetail, params: { number: refundNumber } };
          const decided = row.event_type === "REFUND_APPROVED" || row.event_type === "REFUND_REJECTED";
          return { pathname: accountantTab.refunds, params: { view: decided ? "history" : "pending" } };
        }
        case "payment": {
          if (!can("payments_view")) return null;
          const paymentId = str(row.payload ?? {}, "payment_id");
          if (paymentId) return { pathname: accountantStack.paymentsPaymentDetail, params: { id: paymentId } };
          const paymentNumber = str(row.payload ?? {}, "payment_number");
          return paymentNumber ? { pathname: accountantTab.payments, params: { q: paymentNumber } } : accountantTab.payments;
        }
        case "fee": {
          if (!can("invoices_view")) return null;
          const invoiceId = str(row.payload ?? {}, "invoice_id");
          if (invoiceId) return { pathname: accountantStack.invoicesInvoiceDetail, params: { id: invoiceId } };
          // FEE_OVERDUE carries `invoice_number` (no id): that invoice, searched.
          const invoiceNumber = str(row.payload ?? {}, "invoice_number");
          if (invoiceNumber) return { pathname: accountantTab.invoices, params: { q: invoiceNumber } };
          return row.event_type === "FEE_OVERDUE"
            ? { pathname: accountantTab.invoices, params: { status: "OVERDUE" } }
            : accountantTab.invoices;
        }
        default:
          return null;
      }

    case "PARENT": {
      // ²³ Every target carries the child (`student_id`, required on PARENT rows
      // by contract §1.1) plus the row id as a one-shot token; the parent scope
      // selects that child if, and only if, it is a linked child. Each screen
      // gates itself on the child's link flags, and every parent tab always
      // exists, so no permission check is needed here.
      const p = row.payload ?? {};
      const childId = str(p, "student_id");
      // No `student_id` (FEE_REMINDER, legacy PAYMENT_RECEIPT / NOTICE_BROADCAST,
      // COMPLAINT_RESOLVED_SUBMITTER): a one-shot `owner` token lets the target
      // screen look up the record's owner under RLS and switch to that LINKED
      // child once (owner-link.ts). In-app pushes never carry it.
      const withChild = (extra?: Record<string, string>) =>
        childId ? { child: childId, n: row.id, ...extra } : { owner: row.id, ...extra };
      switch (kind) {
        case "complaint":
          // The list, which pushes the detail once (Back lands on the list); the
          // detail switches to a sibling owner when the row has no student_id
          // (COMPLAINT_RESOLVED_SUBMITTER).
          return { pathname: parentStack.complaints, params: withChild(complaintId ? { complaintId } : undefined) };
        case "gatePass": {
          const passId = str(p, "gate_pass_id") ?? str(p, "pass_id");
          return passId
            ? { pathname: parentStack.gatePassDetail, params: withChild({ id: passId }) }
            : { pathname: parentTab.gatePass, params: withChild() };
        }
        case "gateEvent":
        case "overdue":
        case "moveOut":
          // The child's Home: live in/out card (gate), stay status (move-out).
          return { pathname: parentTab.home, params: withChild() };
        case "chat": {
          const conversationId = str(p, "conversation_id");
          return { pathname: parentTab.chat, params: withChild(conversationId ? { conversationId } : undefined) };
        }
        case "payment": {
          // PAYMENT_*: that receipt; else its invoice; else the Fees tab.
          const paymentId = str(p, "payment_id");
          if (paymentId) return { pathname: parentStack.receipt, params: withChild({ id: paymentId }) };
          const invoiceId = str(p, "invoice_id");
          if (invoiceId) return { pathname: parentStack.invoiceDetail, params: withChild({ id: invoiceId }) };
          // Legacy PAYMENT_RECEIPT: only `payment_number` (contract §1.2 "Fees › Payments"):
          // the receipts list, after switching to the payment's linked owner.
          const paymentNumber = str(p, "payment_number");
          return paymentNumber
            ? { pathname: parentStack.payments, params: withChild({ mode: "receipts", paymentNumber }) }
            : { pathname: parentTab.fees, params: withChild() };
        }
        case "fee": {
          // FEE_*: the invoice detail (a sibling's invoice switches child there,
          // FEE_REMINDER has no student_id); else the Fees tab.
          const invoiceId = str(p, "invoice_id");
          return invoiceId
            ? { pathname: parentStack.invoiceDetail, params: withChild({ id: invoiceId }) }
            : { pathname: parentTab.fees, params: withChild() };
        }
        case "refund":
          // Parents have no refunds screen (web parity): the child's Fees.
          return { pathname: parentTab.fees, params: withChild() };
        case "notice": {
          // B7 rows carry `notice_id`: that notice; older rows: the parent notices list.
          const noticeId = str(p, "notice_id");
          if (noticeId) return { pathname: parentStack.noticeDetail, params: withChild({ id: noticeId }) };
          // No id: the hostel that sent it picks the linked child (never more than that).
          return {
            pathname: parentStack.notices,
            params: withChild(!childId && row.property_id ? { property: row.property_id } : undefined),
          };
        }
        case "leave": {
          // LEAVE_REQUEST_*: that request of the child (read-only, B15); else the Leave list.
          const leaveId = str(p, "leave_request_id");
          return leaveId
            ? { pathname: parentStack.leaveDetail, params: withChild({ id: leaveId }) }
            : { pathname: parentStack.leave, params: withChild() };
        }
        default:
          return null;
      }
    }

    default:
      return null;
  }
}

/**
 * ²² ²⁵ A web page for a notification that has no phone screen in this role but
 * belongs to a module the user was granted on web (Accountant operational
 * modules, Warden refunds), or null. The inbox detail sheet shows it as "Open
 * on web".
 */
export function notificationWebPath(row: AppNotificationRow, ctx: NotificationRouteContext): string | null {
  const kind = notificationKind(row);
  if (ctx.role === "WARDEN" && kind === "refund") {
    if (row.event_type === "REFUND_PENDING_VERIFICATION") {
      return ctx.can("refund_verification") ? "/warden/daily-brief" : null;
    }
    return ctx.can("refunds") ? "/warden/refunds" : null;
  }
  if (ctx.role !== "ACCOUNTANT" || !ctx.bag) return null;
  let key: AccountantWebModuleKey | null = null;
  if (kind === "complaint") key = "complaints";
  else if (kind === "gatePass" || kind === "visitor" || kind === "gateEvent" || kind === "overdue") key = "gate";
  else if (kind === "notice") key = "notices";
  if (!key) return null;
  return grantedAccountantWebModule(ctx.bag, key)?.path ?? null;
}
