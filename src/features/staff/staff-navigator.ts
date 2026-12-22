/**
 * Where a staff module navigates to, per shell. The warden screens used to
 * push `wardenTab` / `wardenStack` hrefs directly; mounted inside the admin
 * shell those would leave the admin portal (RoleShellGate would bounce the
 * user back). `useStaffNavigator()` keeps the warden hrefs unchanged and maps
 * the same intents onto admin routes:
 *
 * | Intent            | Warden                         | Hostel Admin                              |
 * |-------------------|--------------------------------|-------------------------------------------|
 * | students (filter) | Students tab `?attendance=` / `?status=` | Students tab (same params)      |
 * | students view     | Students tab `?view=`          | Students tab `?view=`                     |
 * | KYC queue         | Students tab `?view=kyc`       | Approvals tab `?segment=kyc`              |
 * | complaints        | Complaints tab `?status=` / `?complaintId=` | Operations hub segment Complaints `?complaintStatus=` / `?complaintId=` |
 * | complaint detail  | Complaints stack → detail `?id=` | Operations stack → complaint-detail `?id=` |
 * | attendance (status) | Attendance tab `?status=`    | Operations hub segment Attendance `?status=` |
 * | leave review (id) | Attendance stack → leave `?id=` | Approvals tab `?segment=leave&id=`       |
 * | gate (inner tab)  | Gate tab `?tab=`               | Operations hub segment Gate `?tab=` (visitors → Visitors segment) |
 * | gate pass detail  | Gate stack → pass `?id=`       | Operations stack → gate-pass `?id=`       |
 * | mess              | Brief stack → mess             | Operations hub segment Mess               |
 * | notices/reports/activity | Brief stack (reports `?view=`) | Operations stack (reports `?view=`) |
 * | notice detail / composer | Brief stack `?id=`     | Operations stack `?id=`                   |
 * | staff roster / vacancy | Brief stack              | Operations stack                          |
 * | messages / one thread | Brief stack (`?id=`)      | – (web: wardens only; admins are not chat participants) |
 * | student detail/edit | Students stack               | Students stack                            |
 * | finance (revenue / ledger / dues) | – (web-only for wardens) | Finance stack → revenue / deposit-ledger / dues |
 * | invoice detail    | – (web-only for wardens)       | Finance stack → invoice-detail `?id=`     |
 * | property overview | – (admin only)                 | Operations stack → property               |
 * | support / ticket  | – (admin only)                 | Operations stack → support / support-ticket `?id=` |
 *
 * Intents that open a TAB ROOT (students, KYC queue, complaints, attendance,
 * gate, admin approvals / Operations hub) go through `useShellNavigate()`
 * (src/lib/shell-navigation.ts): the target tab's existing root is reused and
 * any stale detail above it popped, instead of a second root being pushed
 * (QA NAV-2). Details are still pushed inside the current tab.
 */
import { useRouter, type Href } from "expo-router";
import { useMemo } from "react";

import { adminStack, adminTab, wardenStack, wardenTab } from "@/lib/routes";
import { useShellNavigate } from "@/lib/shell-navigation";

import type { ReportView } from "./reports/model";

import {
  useOperationsHub,
  useOptionalStaffScope,
  type GateTabParam,
  type GateViewParam,
  type OperationsSegment,
  type OperationsSegmentParams,
} from "./staff-scope";

export type StudentRouteParams = { id: string; name: string };

/** Directory deep links: the Brief attendance KPIs, or one status filter. */
export type StudentsFilterParams = { attendance: "PRESENT" | "ABSENT" } | { status: string };

/** Complaints list deep link (web complaintsSearchSchema: `?status=PENDING`, `?complaintId=`). */
export type ComplaintsListParams = { status?: "PENDING" | "UNASSIGNED" | "OVERDUE"; complaintId?: string };

/** Attendance roster status filter (web attendanceSearchSchema `?status=`). */
export type AttendanceStatusParam = "PRESENT" | "ABSENT" | "LATE" | "ON_LEAVE" | "OUT_PASS" | "NOT_MARKED";

export interface StaffNavigator {
  toStudents: (filter?: StudentsFilterParams) => void;
  /** Students tab view: move-out notices or the KYC queue (`?view=`). */
  toStudentsView: (view: "moveouts" | "kyc") => void;
  /** The property's pending KYC queue (warden: Students tab; admin: Approvals). */
  toKycQueue: () => void;
  /**
   * Complaints list: `status` filters it (web `?status=PENDING` = not resolved
   * yet), `complaintId` makes the list open that complaint once.
   */
  toComplaints: (params?: ComplaintsListParams) => void;
  /** One complaint (pushed detail screen). */
  toComplaintDetail: (complaintId: string) => void;
  /** Attendance roster, optionally filtered to one day status (`?status=`). */
  toAttendance: (status?: AttendanceStatusParam) => void;
  /** Leave requests of the property; with an id that request's detail opens. */
  toLeaveReview: (requestId?: string) => void;
  /** Gate module, optionally on one inner tab and one deep-link view (`?view=late-today`). */
  toGate: (tab?: GateTabParam, view?: GateViewParam) => void;
  /** One gate pass (pushed detail screen). */
  toGatePassDetail: (passId: string) => void;
  toMess: () => void;
  toNotices: () => void;
  /** One notice (pushed detail screen). */
  toNoticeDetail: (noticeId: string) => void;
  /** The composer: a new notice, or edit `noticeId`. */
  toNoticeCompose: (noticeId?: string) => void;
  /** Reports, optionally opened on one view (`?view=`, e.g. "collections"). */
  toReports: (view?: ReportView) => void;
  toActivity: () => void;
  /** Read-only staff roster of the property. */
  toStaffRoster: () => void;
  /** Rooms & beds vacancy (rooms_beds_view). */
  toVacancy: () => void;
  /** One room of the Vacancy list (pushed detail screen). */
  toRoomDetail: (roomId: string) => void;
  /** Parent chats inbox (warden only; a no-op in the admin shell). */
  toMessages: () => void;
  /** One parent chat thread (warden only; a no-op in the admin shell). */
  toConversation: (conversationId: string) => void;
  /** Finance tab screens (Hostel Admin only; a no-op in the warden shell, where Finance is web-only). */
  toFinance: (view: "revenue" | "depositLedger" | "dues") => void;
  /** One invoice (Hostel Admin only; a no-op for a warden). */
  toInvoiceDetail: (invoiceId: string) => void;
  /** Property overview (Hostel Admin only; a no-op for a warden). */
  toPropertyOverview: () => void;
  /** Every property of the tenant (portfolio list; Hostel Admin only, a no-op for a warden). */
  toProperties: () => void;
  /** Support tickets with Hostylia, or one ticket (Hostel Admin only; a no-op for a warden). */
  toSupport: (ticketId?: string) => void;
  toStudentDetail: (params: StudentRouteParams) => void;
  toStudentEdit: (params: StudentRouteParams) => void;
  /** Fallback when a pushed student screen has nothing to go back to. */
  studentsHref: Href;
}

export function useStaffNavigator(): StaffNavigator {
  const router = useRouter();
  const scope = useOptionalStaffScope();
  const hub = useOperationsHub();
  const isAdmin = scope?.kind === "admin";
  // Tab roots: never a second copy of the root above a stale detail (QA NAV-2).
  const openTab = useShellNavigate();

  return useMemo<StaffNavigator>(() => {
    if (!isAdmin) {
      return {
        toStudents: (filter) =>
          openTab(filter ? { pathname: wardenTab.students, params: filter } : wardenTab.students),
        toStudentsView: (view) => openTab({ pathname: wardenTab.students, params: { view } }),
        toKycQueue: () => openTab({ pathname: wardenTab.students, params: { view: "kyc" } }),
        toComplaints: (params) =>
          openTab(params ? { pathname: wardenTab.complaints, params } : wardenTab.complaints),
        toComplaintDetail: (id) => router.push({ pathname: wardenStack.complaintDetail, params: { id } }),
        toAttendance: (status) =>
          openTab(status ? { pathname: wardenTab.attendance, params: { status } } : wardenTab.attendance),
        toLeaveReview: (requestId) =>
          router.push(requestId ? { pathname: wardenStack.leaveReview, params: { id: requestId } } : wardenStack.leaveReview),
        toGate: (tab, view) =>
          openTab(
            tab || view
              ? { pathname: wardenTab.gate, params: { ...(tab ? { tab } : {}), ...(view ? { view } : {}) } }
              : wardenTab.gate,
          ),
        toGatePassDetail: (id) => router.push({ pathname: wardenStack.gatePassDetail, params: { id } }),
        toMess: () => router.push(wardenStack.mess),
        toNotices: () => router.push(wardenStack.notices),
        toNoticeDetail: (id) => router.push({ pathname: wardenStack.noticeDetail, params: { id } }),
        toNoticeCompose: (id) =>
          router.push(id ? { pathname: wardenStack.noticeCompose, params: { id } } : wardenStack.noticeCompose),
        toReports: (view) =>
          router.push(view ? { pathname: wardenStack.reports, params: { view } } : wardenStack.reports),
        toActivity: () => router.push(wardenStack.activity),
        // No warden Staff section (owner 2026-12-09): the roster is Hostel Admin only.
        toStaffRoster: () => undefined,
        toVacancy: () => router.push(wardenStack.vacancy),
        toRoomDetail: (id) => router.push({ pathname: wardenStack.room, params: { id } }),
        toMessages: () => router.push(wardenStack.messages),
        toConversation: (id) => router.push({ pathname: wardenStack.conversation, params: { id } }),
        toFinance: () => undefined,
        toInvoiceDetail: () => undefined,
        toPropertyOverview: () => undefined,
        toProperties: () => undefined,
        toSupport: () => undefined,
        toStudentDetail: (params) => router.push({ pathname: wardenStack.studentDetail, params }),
        toStudentEdit: (params) => router.push({ pathname: wardenStack.studentEdit, params }),
        studentsHref: wardenTab.students,
      };
    }

    // Inside the hub: switch segment in place. Elsewhere (Dashboard, Students):
    // a push to the Operations tab root is a tab jump carrying the segment.
    const openHub = (segment: OperationsSegment, tab?: GateTabParam, extra?: OperationsSegmentParams) => {
      if (hub) {
        hub.select(segment, tab, extra);
        return;
      }
      openTab({
        pathname: adminTab.operations,
        params: {
          segment: segment === "gate" && tab === "visitors" ? "visitors" : segment,
          ...(tab && tab !== "visitors" ? { tab } : {}),
          ...(extra?.status ? { status: extra.status } : {}),
          ...(extra?.complaintStatus ? { complaintStatus: extra.complaintStatus } : {}),
          ...(extra?.complaintId ? { complaintId: extra.complaintId } : {}),
          ...(segment === "gate" && tab !== "visitors" && extra?.gateView ? { view: extra.gateView } : {}),
        },
      });
    };

    return {
      toStudents: (filter) =>
        openTab(filter ? { pathname: adminTab.students, params: filter } : adminTab.students),
      toStudentsView: (view) => openTab({ pathname: adminTab.students, params: { view } }),
      toKycQueue: () => openTab({ pathname: adminTab.approvals, params: { segment: "kyc" } }),
      toComplaints: (params) =>
        openHub("complaints", undefined, { complaintStatus: params?.status, complaintId: params?.complaintId }),
      toComplaintDetail: (id) => router.push({ pathname: adminStack.complaintDetail, params: { id } }),
      toAttendance: (status) => openHub("attendance", undefined, status ? { status } : undefined),
      toLeaveReview: (requestId) =>
        openTab({
          pathname: adminTab.approvals,
          params: requestId ? { segment: "leave", id: requestId } : { segment: "leave" },
        }),
      toGate: (tab, view) => openHub("gate", tab, view ? { gateView: view } : undefined),
      toGatePassDetail: (id) => router.push({ pathname: adminStack.gatePassDetail, params: { id } }),
      toMess: () => openHub("mess"),
      toNotices: () => router.push(adminStack.notices),
      toNoticeDetail: (id) => router.push({ pathname: adminStack.noticeDetail, params: { id } }),
      toNoticeCompose: (id) =>
        router.push(id ? { pathname: adminStack.noticeCompose, params: { id } } : adminStack.noticeCompose),
      toReports: (view) =>
        router.push(view ? { pathname: adminStack.reports, params: { view } } : adminStack.reports),
      toActivity: () => router.push(adminStack.activity),
      toStaffRoster: () => router.push(adminStack.staffRoster),
      toVacancy: () => router.push(adminStack.vacancy),
      toRoomDetail: (id) => router.push({ pathname: adminStack.room, params: { id } }),
      // Web has no admin parent-chat inbox and B8 never adds admins as
      // participants (messages are participant-only under RLS), so the admin
      // shell has no Messages screen; the registry hides the row for admins.
      toMessages: () => undefined,
      toConversation: () => undefined,
      toFinance: (view) =>
        router.push(
          view === "revenue" ? adminStack.financeRevenue : view === "dues" ? adminStack.financeDues : adminStack.financeDepositLedger,
        ),
      toInvoiceDetail: (id) => router.push({ pathname: adminStack.financeInvoiceDetail, params: { id } }),
      toPropertyOverview: () => router.push(adminStack.propertyOverview),
      toProperties: () => router.push(adminStack.properties),
      toSupport: (ticketId) =>
        router.push(ticketId ? { pathname: adminStack.supportTicket, params: { id: ticketId } } : adminStack.support),
      toStudentDetail: (params) => router.push({ pathname: adminStack.studentDetail, params }),
      toStudentEdit: (params) => router.push({ pathname: adminStack.studentEdit, params }),
      studentsHref: adminTab.students,
    };
  }, [router, openTab, hub, isAdmin]);
}
