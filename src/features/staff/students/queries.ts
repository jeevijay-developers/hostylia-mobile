/**
 * Reads of the staff Students module (web src/lib/property-students.ts and
 * src/lib/student-detail.ts). Plain RLS reads, each bounded: lists are paged in
 * the database (`range`), dues are fetched only for the rows on screen, and a
 * section whose data the caller can't read is never queried (permissions).
 *
 * Keys: `staffKey(tenantId, propertyId, <domain>, …)` so a mutation can
 * refresh every module that shows the same domain (`invalidateStaffDomains`).
 */
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import { isUuid } from "@/lib/uuid";

import { staffKey } from "../keys";
import {
  ATTENDANCE_WINDOW_DAYS,
  BED_HOLDING,
  BILLED_INVOICE_STATUSES,
  OWED_INVOICE_STATUSES,
  PAYABLE_INVOICE_STATUSES,
  addIsoDays,
  duesState,
  financialYearStart,
  sanitizeSearch,
  summarizeAttendance,
  type AttendanceFilter,
  type DuesState,
  type StayBed,
  type StudentCounts,
  type StudentFilter,
} from "./model";

export interface StudentsScope {
  tenantId: string | null;
  propertyId: string | null;
}

export const DIRECTORY_PAGE_SIZE = 20;
export const MOVE_OUT_PAGE_SIZE = 20;

// ─── Counts ─────────────────────────────────────────────────────────────────

/** Head counts per status for the filter chips (web useStudentCounts). */
export function useStudentCounts({ tenantId, propertyId }: StudentsScope, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "students", "counts"),
    enabled: enabled && !!propertyId,
    staleTime: 30_000,
    queryFn: async (): Promise<StudentCounts> => {
      if (!propertyId) throw new Error("propertyId is required");
      const count = (opts: { status?: string; archived?: boolean } = {}) => {
        let q = supabase
          .from("students")
          .select("id", { count: "exact", head: true })
          .eq("property_id", propertyId);
        q = opts.archived ? q.not("deleted_at", "is", null) : q.is("deleted_at", null);
        if (opts.status) q = q.eq("status", opts.status);
        return q;
      };
      const res = await Promise.all([
        count(),
        count({ status: "APPLICANT" }),
        count({ status: "VERIFIED" }),
        count({ status: "ACTIVE" }),
        count({ status: "NOTICE_GIVEN" }),
        count({ status: "MOVED_OUT" }),
        count({ status: "REJECTED" }),
        count({ archived: true }),
      ]);
      const failed = res.find((r) => r.error);
      if (failed?.error) throw new Error(failed.error.message);
      const [total, applicant, verified, active, noticeGiven, movedOut, rejected, archived] = res.map(
        (r) => r.count ?? 0,
      );
      return { total, applicant, verified, active, noticeGiven, movedOut, rejected, archived };
    },
  });
}

// ─── Directory ──────────────────────────────────────────────────────────────

export interface DirectoryRow {
  id: string;
  fullName: string;
  admissionNumber: string;
  phone: string | null;
  status: string;
  isArchived: boolean;
  isLinked: boolean;
  /** The bed-holding stay, if any. */
  stay: { allocationStatus: string; room: string | null; bed: string | null } | null;
  /** Null when the caller can't read invoices (the column is hidden then). */
  dues: DuesState | null;
}

export interface DirectoryPage {
  rows: DirectoryRow[];
  total: number;
  nextOffset: number | null;
}

interface DirectoryStudent {
  id: string;
  full_name: string;
  admission_number: string;
  phone: string | null;
  status: string;
  profile_id: string | null;
  deleted_at: string | null;
  allocations: Array<{
    status: string;
    deleted_at: string | null;
    rooms: { room_number: string } | null;
    beds: { code: string } | null;
  }> | null;
}

/** Ids for a Brief attendance deep link: who to include (ABSENT) or exclude (PRESENT). */
export interface AttendanceIds {
  filter: AttendanceFilter;
  /** ABSENT: today's absent students. PRESENT: today's ABSENT / LATE / ON_LEAVE students. */
  ids: readonly string[];
}

/**
 * The property's students, newest first, paged in the database
 * (web useStudentsDirectory with infinite paging). Search covers name,
 * admission ID, email and (3+ digits) phone. Dues come from one bounded
 * invoice read for the page's students, only when `withDues`.
 */
export function useStudentsDirectory(
  { tenantId, propertyId }: StudentsScope,
  opts: { q: string; filter: StudentFilter; attendance: AttendanceIds | null; withDues: boolean; enabled: boolean },
) {
  const attendanceKey = opts.attendance ? `${opts.attendance.filter}:${opts.attendance.ids.join(",")}` : "";
  return useInfiniteQuery({
    queryKey: staffKey(tenantId, propertyId, "students", "directory", opts.q, opts.filter, attendanceKey, opts.withDues),
    enabled: opts.enabled && !!propertyId,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    getNextPageParam: (last: DirectoryPage) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<DirectoryPage> => {
      if (!propertyId) throw new Error("propertyId is required");
      const from = pageParam;
      const term = sanitizeSearch(opts.q);
      let query = supabase
        .from("students")
        .select(
          "id, full_name, admission_number, phone, status, profile_id, deleted_at, allocations(status, deleted_at, rooms(room_number), beds(code))",
          { count: "exact" },
        )
        .eq("property_id", propertyId)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, from + DIRECTORY_PAGE_SIZE - 1);
      if (opts.filter === "ARCHIVED") {
        query = query.not("deleted_at", "is", null);
      } else {
        query = query.is("deleted_at", null);
        if (opts.filter !== "ALL") query = query.eq("status", opts.filter);
      }
      if (opts.attendance) {
        // Brief deep link: today's active roster, unmarked = present (web Brief).
        query = query.eq("status", "ACTIVE");
        const ids = opts.attendance.ids;
        if (opts.attendance.filter === "ABSENT") {
          if (ids.length === 0) return { rows: [], total: 0, nextOffset: null };
          query = query.in("id", [...ids]);
        } else if (ids.length > 0) {
          query = query.not("id", "in", `(${ids.join(",")})`);
        }
      }
      if (term) {
        const digits = term.replace(/\D/g, "");
        query = query.or(
          [
            `full_name.ilike.%${term}%`,
            `admission_number.ilike.%${term}%`,
            `email.ilike.%${term}%`,
            ...(digits.length >= 3 ? [`phone.ilike.%${digits}%`] : []),
          ].join(","),
        );
      }
      const { data, error, count } = await query;
      if (error) throw new Error(error.message);
      const students = (data ?? []) as unknown as DirectoryStudent[];
      const ids = students.map((s) => s.id);

      const invoicesByStudent = new Map<string, Array<{ status: string; balance_paise: number }>>();
      let duesFailed = false;
      if (opts.withDues && ids.length > 0) {
        const res = await supabase
          .from("invoices")
          .select("student_id, status, balance_paise")
          .in("student_id", ids)
          .is("deleted_at", null)
          .in("status", [...BILLED_INVOICE_STATUSES])
          .limit(2000);
        if (res.error) duesFailed = true;
        for (const inv of res.data ?? []) {
          const list = invoicesByStudent.get(inv.student_id) ?? [];
          list.push({ status: inv.status, balance_paise: inv.balance_paise });
          invoicesByStudent.set(inv.student_id, list);
        }
      }

      const rows = students.map((s): DirectoryRow => {
        const open = (s.allocations ?? []).find((a) => !a.deleted_at && BED_HOLDING.includes(a.status));
        return {
          id: s.id,
          fullName: s.full_name,
          admissionNumber: s.admission_number,
          phone: s.phone,
          status: s.status,
          isArchived: s.deleted_at !== null,
          isLinked: !!s.profile_id,
          stay: open
            ? { allocationStatus: open.status, room: open.rooms?.room_number ?? null, bed: open.beds?.code ?? null }
            : null,
          dues: !opts.withDues
            ? null
            : duesFailed
              ? { kind: "NOT_BILLED" }
              : duesState(invoicesByStudent.get(s.id) ?? [], s.status),
        };
      });
      const total = count ?? 0;
      const next = from + rows.length;
      return { rows, total, nextOffset: rows.length === DIRECTORY_PAGE_SIZE && next < total ? next : null };
    },
  });
}

// ─── Move-out notices ───────────────────────────────────────────────────────

export interface MoveOutNoticeRow {
  allocationId: string;
  studentId: string;
  name: string;
  admissionNumber: string;
  room: string | null;
  bed: string | null;
  requestedDate: string | null;
  noticeGivenAt: string | null;
  status: string;
}

interface MoveOutPage {
  rows: MoveOutNoticeRow[];
  total: number;
  nextOffset: number | null;
}

/** Stays on notice or under move-out inspection, soonest move-out first (web usePropertyMoveOutNotices). */
export function useMoveOutNotices({ tenantId, propertyId }: StudentsScope, enabled: boolean) {
  return useInfiniteQuery({
    queryKey: staffKey(tenantId, propertyId, "move-out", "notices"),
    enabled: enabled && !!tenantId && !!propertyId,
    initialPageParam: 0,
    getNextPageParam: (last: MoveOutPage) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<MoveOutPage> => {
      if (!tenantId || !propertyId) throw new Error("scope is required");
      const from = pageParam;
      const { data, error, count } = await supabase
        .from("allocations")
        .select(
          "id, status, requested_move_out_date, notice_given_at, students(id, full_name, admission_number), rooms(room_number), beds(code)",
          { count: "exact" },
        )
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .is("deleted_at", null)
        .in("status", ["NOTICE_GIVEN", "MOVE_OUT_INSPECTION"])
        .order("requested_move_out_date", { ascending: true, nullsFirst: false })
        .order("id")
        .range(from, from + MOVE_OUT_PAGE_SIZE - 1);
      if (error) throw new Error(error.message);
      const raw = data ?? [];
      const rows = raw.flatMap((a): MoveOutNoticeRow[] =>
        a.students
          ? [
              {
                allocationId: a.id,
                studentId: a.students.id,
                name: a.students.full_name,
                admissionNumber: a.students.admission_number,
                room: a.rooms?.room_number ?? null,
                bed: a.beds?.code ?? null,
                requestedDate: a.requested_move_out_date,
                noticeGivenAt: a.notice_given_at,
                status: a.status,
              },
            ]
          : [],
      );
      const total = count ?? 0;
      const next = from + raw.length;
      return { rows, total, nextOffset: raw.length === MOVE_OUT_PAGE_SIZE && next < total ? next : null };
    },
  });
}

/** Head count of the notice queue, for the Students view switcher. */
export function useMoveOutCount({ tenantId, propertyId }: StudentsScope, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "move-out", "count"),
    enabled: enabled && !!tenantId && !!propertyId,
    staleTime: 30_000,
    queryFn: async (): Promise<number> => {
      if (!tenantId || !propertyId) return 0;
      const { count, error } = await supabase
        .from("allocations")
        .select("id", { count: "exact", head: true })
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .is("deleted_at", null)
        .in("status", ["NOTICE_GIVEN", "MOVE_OUT_INSPECTION"]);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
  });
}

// ─── Student detail ─────────────────────────────────────────────────────────

export interface StudentDetail {
  id: string;
  tenant_id: string;
  property_id: string;
  profile_id: string | null;
  full_name: string;
  admission_number: string;
  phone: string | null;
  email: string | null;
  date_of_birth: string | null;
  gender: string | null;
  is_minor: boolean;
  academic_institute: string | null;
  course_name: string | null;
  academic_year: string | null;
  status: string;
  joined_at: string | null;
  moved_out_at: string | null;
  created_at: string;
  deleted_at: string | null;
}

const STUDENT_COLUMNS =
  "id, tenant_id, property_id, profile_id, full_name, admission_number, phone, email, date_of_birth, gender, is_minor, academic_institute, course_name, academic_year, status, joined_at, moved_out_at, created_at, deleted_at";

/**
 * One student of the ACTIVE property: null when missing, outside the caller's
 * RLS scope, or at another property (a tenant-wide admin/warden must not see
 * property B's student inside property A's workspace). Callers gate every
 * per-student sub-query on this row having loaded (StudentDetailScreen).
 */
export function useStudentDetail({ tenantId, propertyId }: StudentsScope, studentId: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "students", "detail", studentId),
    enabled: !!propertyId && isUuid(studentId),
    queryFn: async (): Promise<StudentDetail | null> => {
      if (!propertyId || !isUuid(studentId)) return null;
      const { data, error } = await supabase
        .from("students")
        .select(STUDENT_COLUMNS)
        .eq("id", studentId)
        .eq("property_id", propertyId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data as StudentDetail | null;
    },
  });
}

export interface StudentAllocation {
  id: string;
  status: string;
  start_date: string;
  expected_end_date: string | null;
  actual_end_date: string | null;
  activated_at: string | null;
  notice_given_at: string | null;
  requested_move_out_date: string | null;
  closed_at: string | null;
  created_at: string;
  bed: StayBed | null;
}

export function useStudentAllocations({ tenantId, propertyId }: StudentsScope, studentId: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "students", "allocations", studentId),
    enabled: !!studentId,
    queryFn: async (): Promise<StudentAllocation[]> => {
      if (!studentId) return [];
      const { data, error } = await supabase
        .from("allocations")
        .select(
          "id, status, start_date, expected_end_date, actual_end_date, activated_at, notice_given_at, requested_move_out_date, closed_at, created_at, bed:beds(code, room:rooms(room_number), floor:floors(name, floor_number), block:blocks(name))",
        )
        .eq("student_id", studentId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw new Error(error.message);
      return (data ?? []) as unknown as StudentAllocation[];
    },
  });
}

export function currentStay(allocations: readonly StudentAllocation[] | undefined): StudentAllocation | null {
  return allocations?.find((a) => BED_HOLDING.includes(a.status)) ?? null;
}

export interface StudentKycDoc {
  id: string;
  document_type: string;
  verification_status: string;
  rejection_reason: string | null;
  original_filename: string | null;
  mime_type: string | null;
  created_at: string;
  verified_at: string | null;
}

export function useStudentKycDocs({ tenantId, propertyId }: StudentsScope, studentId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "kyc", "student", studentId),
    enabled: enabled && !!studentId,
    queryFn: async (): Promise<StudentKycDoc[]> => {
      if (!studentId) return [];
      const { data, error } = await supabase
        .from("documents")
        .select("id, document_type, verification_status, rejection_reason, original_filename, mime_type, created_at, verified_at")
        .eq("owner_type", "STUDENT")
        .eq("owner_id", studentId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

export interface StudentGuardianLink {
  linkId: string;
  relationship: string;
  isPrimary: boolean;
  isEmergencyContact: boolean;
  portalAccessEnabled: boolean;
  guardian: {
    id: string;
    full_name: string;
    phone: string;
    email: string | null;
    occupation: string | null;
    address: unknown;
    profile_id: string | null;
  } | null;
}

/** Live guardian links, primary first. */
export function useStudentGuardians({ tenantId, propertyId }: StudentsScope, studentId: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "students", "guardians", studentId),
    enabled: !!studentId,
    queryFn: async (): Promise<StudentGuardianLink[]> => {
      if (!studentId) return [];
      const { data, error } = await supabase
        .from("student_guardians")
        .select(
          "id, relationship, is_primary, is_emergency_contact, portal_access_enabled, guardian:guardians(id, full_name, phone, email, occupation, address, profile_id)",
        )
        .eq("student_id", studentId)
        .is("unlinked_at", null)
        .order("is_primary", { ascending: false })
        .limit(10);
      if (error) throw new Error(error.message);
      return (data ?? []).map((g) => ({
        linkId: g.id,
        relationship: g.relationship,
        isPrimary: g.is_primary,
        isEmergencyContact: g.is_emergency_contact,
        portalAccessEnabled: g.portal_access_enabled,
        guardian: g.guardian,
      }));
    },
  });
}

export interface StudentInvoice {
  id: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  status: string;
  total_paise: number;
  paid_paise: number;
  balance_paise: number;
  notes: string | null;
  fee_plan_id: string | null;
}

export const INVOICE_LIST_LIMIT = 50;

/** Invoices newest first (bounded), plus the dues across ALL owed invoices (web useStudentInvoices). */
export function useStudentInvoices({ tenantId, propertyId }: StudentsScope, studentId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "invoices", studentId),
    enabled: enabled && !!studentId,
    queryFn: async () => {
      if (!studentId) throw new Error("studentId is required");
      const [listRes, owedRes] = await Promise.all([
        supabase
          .from("invoices")
          .select(
            "id, invoice_number, issue_date, due_date, status, total_paise, paid_paise, balance_paise, notes, fee_plan_id",
            { count: "exact" },
          )
          .eq("student_id", studentId)
          .is("deleted_at", null)
          .neq("status", "DRAFT")
          .order("issue_date", { ascending: false })
          .order("created_at", { ascending: false })
          .limit(INVOICE_LIST_LIMIT),
        supabase
          .from("invoices")
          .select("id, invoice_number, due_date, status, total_paise, balance_paise, notes, fee_plan_id")
          .eq("student_id", studentId)
          .is("deleted_at", null)
          .in("status", [...OWED_INVOICE_STATUSES])
          .gt("balance_paise", 0)
          .order("created_at", { ascending: false })
          .limit(20),
      ]);
      if (listRes.error) throw new Error(listRes.error.message);
      if (owedRes.error) throw new Error(owedRes.error.message);
      const owed = owedRes.data ?? [];
      return {
        rows: (listRes.data ?? []) as StudentInvoice[],
        total: listRes.count ?? 0,
        duesPaise: owed.reduce((sum, i) => sum + i.balance_paise, 0),
        /** Owed invoices record_manual_payment accepts (web getStudentForEdit `is_payable`). */
        payable: owed
          .filter((i) => PAYABLE_INVOICE_STATUSES.includes(i.status))
          .map((i) => ({ ...i, isOneOff: i.fee_plan_id === null })),
        /** Owed on partially refunded invoices: settled from Finance on web. */
        unpayablePaise: owed
          .filter((i) => !PAYABLE_INVOICE_STATUSES.includes(i.status))
          .reduce((sum, i) => sum + i.balance_paise, 0),
      };
    },
  });
}

export interface StudentPayment {
  id: string;
  payment_number: string;
  amount_paise: number;
  mode: string;
  status: string;
  paid_at: string | null;
  created_at: string;
  offline_reference: string | null;
}

/** Payments newest first (bounded) plus captured totals (web useStudentPayments). */
export function useStudentPayments(
  { tenantId, propertyId }: StudentsScope,
  studentId: string | null,
  today: string,
  enabled: boolean,
) {
  const fyStart = financialYearStart(today);
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "payments", studentId, fyStart),
    enabled: enabled && !!studentId,
    queryFn: async () => {
      if (!studentId) throw new Error("studentId is required");
      const [listRes, capturedRes] = await Promise.all([
        supabase
          .from("payments")
          .select("id, payment_number, amount_paise, mode, status, paid_at, created_at, offline_reference", {
            count: "exact",
          })
          .eq("student_id", studentId)
          .order("created_at", { ascending: false })
          .limit(50),
        supabase
          .from("payments")
          .select("amount_paise, paid_at, created_at")
          .eq("student_id", studentId)
          .eq("status", "CAPTURED")
          .limit(5000),
      ]);
      if (listRes.error) throw new Error(listRes.error.message);
      if (capturedRes.error) throw new Error(capturedRes.error.message);
      // Money dates are IST on web (financial year boundary).
      const fyStartMs = new Date(`${fyStart}T00:00:00+05:30`).getTime();
      let totalPaise = 0;
      let thisYearPaise = 0;
      for (const p of capturedRes.data ?? []) {
        totalPaise += p.amount_paise;
        if (new Date(p.paid_at ?? p.created_at).getTime() >= fyStartMs) thisYearPaise += p.amount_paise;
      }
      return { rows: (listRes.data ?? []) as StudentPayment[], total: listRes.count ?? 0, totalPaise, thisYearPaise };
    },
  });
}

/** Last 30 property-local days of attendance (web useStudentAttendance). */
export function useStudentAttendance(
  { tenantId, propertyId }: StudentsScope,
  studentId: string | null,
  today: string,
  enabled: boolean,
) {
  const from = addIsoDays(today, -(ATTENDANCE_WINDOW_DAYS - 1));
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "attendance", "student", studentId, from, today),
    enabled: enabled && !!studentId,
    queryFn: async () => {
      if (!studentId) throw new Error("studentId is required");
      const { data, error } = await supabase
        .from("attendance")
        .select("attendance_date, session, status, marked_at, notes")
        .eq("student_id", studentId)
        .gte("attendance_date", from)
        .lte("attendance_date", today)
        .order("attendance_date", { ascending: false })
        .limit(500);
      if (error) throw new Error(error.message);
      return summarizeAttendance(data ?? []);
    },
  });
}

export interface StudentComplaint {
  id: string;
  complaintNumber: string;
  title: string;
  status: string;
  priority: string;
  createdAt: string;
  resolvedAt: string | null;
}

/** Non-anonymous complaints from v_complaints_feed (web useStudentComplaints). */
export function useStudentComplaints({ tenantId, propertyId }: StudentsScope, studentId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "complaints", "student", studentId),
    enabled: enabled && !!studentId,
    queryFn: async (): Promise<StudentComplaint[]> => {
      if (!studentId) return [];
      const { data, error } = await supabase
        .from("v_complaints_feed")
        .select("id, complaint_number, title, status, priority, created_at, resolved_at")
        .eq("student_id", studentId)
        .eq("is_anonymous", false)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw new Error(error.message);
      return (data ?? []).flatMap((c): StudentComplaint[] =>
        c.id && c.created_at
          ? [
              {
                id: c.id,
                complaintNumber: c.complaint_number ?? "—",
                title: c.title ?? "—",
                status: c.status ?? "OPEN",
                priority: c.priority ?? "MEDIUM",
                createdAt: c.created_at,
                resolvedAt: c.resolved_at ?? null,
              },
            ]
          : [],
      );
    },
  });
}

export interface StudentGatePass {
  id: string;
  pass_number: string;
  destination: string | null;
  status: string;
  out_at: string;
  expected_in_at: string;
  created_at: string;
}

/** The student's latest gate passes (gate_passes_view). */
export function useStudentGatePasses({ tenantId, propertyId }: StudentsScope, studentId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "gate-passes", "student", studentId),
    enabled: enabled && !!studentId,
    queryFn: async (): Promise<StudentGatePass[]> => {
      if (!studentId) return [];
      const { data, error } = await supabase
        .from("gate_passes")
        .select("id, pass_number, destination, status, out_at, expected_in_at, created_at")
        .eq("student_id", studentId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
}

/** Notice terms of one stay (web StaffGiveNoticeDialog). */
export function useNoticeTerms({ tenantId, propertyId }: StudentsScope, allocationId: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "move-out", "terms", allocationId),
    enabled: !!allocationId,
    staleTime: 0,
    queryFn: async () => {
      if (!allocationId) throw new Error("allocationId is required");
      const { data, error } = await supabase
        .from("allocations")
        .select("id, status, notice_period_days, lock_in_until")
        .eq("id", allocationId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) throw new Error("not-found");
      return data;
    },
  });
}

// ─── Overview extras (web StudentsWorkspace) ────────────────────────────────

export type StudentEventKind = "ADDED" | "ALLOTTED" | "KYC" | "NOTICE" | "MOVED_OUT";

export interface StudentEvent {
  key: string;
  at: string;
  kind: StudentEventKind;
  studentId: string | null;
  name: string;
  admissionNumber: string | null;
  /** Room / bed for stay events; null otherwise. */
  room: string | null;
  bed: string | null;
}

type StayEventRow = {
  id: string;
  student_id: string;
  activated_at: string | null;
  notice_given_at: string | null;
  closed_at: string | null;
  students: { full_name: string; admission_number: string | null } | null;
  rooms: { room_number: string } | null;
  beds: { code: string } | null;
};

/**
 * The latest student events at the property (web useStudentActivity),
 * rebuilt from the students' own records (audit logs are not readable by
 * staff): added, bed allotted (stay activated), KYC verified (one per
 * student), move-out notice, moved out. Each source is bounded by `limit`.
 */
export function useStudentActivityStrip({ tenantId, propertyId }: StudentsScope, limit: number, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "students", "activity", limit),
    enabled: enabled && !!propertyId,
    staleTime: 30_000,
    queryFn: async (): Promise<StudentEvent[]> => {
      if (!propertyId) return [];
      const stay =
        "id, student_id, activated_at, notice_given_at, closed_at, students(full_name, admission_number), rooms(room_number), beds(code)";
      const stays = () =>
        supabase.from("allocations").select(stay).eq("property_id", propertyId).is("deleted_at", null);
      const [added, allotted, notices, closed, kyc] = await Promise.all([
        supabase
          .from("students")
          .select("id, full_name, admission_number, created_at")
          .eq("property_id", propertyId)
          .is("deleted_at", null)
          .order("created_at", { ascending: false })
          .limit(limit),
        stays()
          .not("activated_at", "is", null)
          .order("activated_at", { ascending: false })
          .limit(limit)
          .overrideTypes<StayEventRow[], { merge: false }>(),
        stays()
          .not("notice_given_at", "is", null)
          .order("notice_given_at", { ascending: false })
          .limit(limit)
          .overrideTypes<StayEventRow[], { merge: false }>(),
        stays()
          .eq("status", "CLOSED")
          .not("closed_at", "is", null)
          .order("closed_at", { ascending: false })
          .limit(limit)
          .overrideTypes<StayEventRow[], { merge: false }>(),
        supabase
          .from("documents")
          .select("id, owner_id, verified_at")
          .eq("property_id", propertyId)
          .eq("owner_type", "STUDENT")
          .eq("verification_status", "VERIFIED")
          .is("deleted_at", null)
          .not("verified_at", "is", null)
          .order("verified_at", { ascending: false })
          // Several documents per student and one event per student: over-fetch (bounded).
          .limit(Math.max(limit * 10, 50)),
      ]);
      const failed = [added, allotted, notices, closed].find((r) => r.error);
      if (failed?.error) throw new Error(failed.error.message);

      const events: StudentEvent[] = [];
      for (const s of added.data ?? []) {
        events.push({
          key: `add-${s.id}`,
          at: s.created_at,
          kind: "ADDED",
          studentId: s.id,
          name: s.full_name,
          admissionNumber: s.admission_number,
          room: null,
          bed: null,
        });
      }
      const pushStays = (rows: StayEventRow[] | null, kind: StudentEventKind, prefix: string, at: (a: StayEventRow) => string | null) => {
        for (const a of rows ?? []) {
          const when = at(a);
          if (!when || !a.students) continue;
          events.push({
            key: `${prefix}-${a.id}`,
            at: when,
            kind,
            studentId: a.student_id,
            name: a.students.full_name,
            admissionNumber: a.students.admission_number,
            room: a.rooms?.room_number ?? null,
            bed: a.beds?.code ?? null,
          });
        }
      };
      pushStays(allotted.data, "ALLOTTED", "in", (a) => a.activated_at);
      pushStays(notices.data, "NOTICE", "notice", (a) => a.notice_given_at);
      pushStays(closed.data, "MOVED_OUT", "out", (a) => a.closed_at);

      // KYC: documents are polymorphic; a failure just leaves KYC events out (web).
      const docs = kyc.error ? [] : (kyc.data ?? []);
      if (docs.length > 0) {
        const ownerIds = [...new Set(docs.map((d) => d.owner_id))];
        const { data: owners } = await supabase
          .from("students")
          .select("id, full_name, admission_number")
          .in("id", ownerIds);
        const byId = new Map((owners ?? []).map((o) => [o.id, o]));
        const seen = new Set<string>();
        for (const d of docs) {
          if (seen.size >= limit) break;
          const o = byId.get(d.owner_id);
          if (!o || !d.verified_at || seen.has(o.id)) continue;
          seen.add(o.id);
          events.push({
            key: `kyc-${d.id}`,
            at: d.verified_at,
            kind: "KYC",
            studentId: o.id,
            name: o.full_name,
            admissionNumber: o.admission_number,
            room: null,
            bed: null,
          });
        }
      }
      return events
        .filter((e) => !Number.isNaN(new Date(e.at).getTime()))
        .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime())
        .slice(0, limit);
    },
  });
}

export interface PropertyAdmissionLink {
  slug: string;
  name: string;
  /** Web StudentsWorkspace `isPropertyActive`: the public form only works while ACTIVE. */
  isActive: boolean;
}

/** The property's public admission form slug (web StudentsWorkspace `shareAdmissionLink`). */
export function usePropertyAdmissionLink({ tenantId, propertyId }: StudentsScope, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "students", "admission-link"),
    enabled: enabled && !!propertyId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<PropertyAdmissionLink | null> => {
      if (!propertyId) return null;
      const { data, error } = await supabase
        .from("properties")
        .select("slug, name, status")
        .eq("id", propertyId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data?.slug) return null;
      return { slug: data.slug, name: data.name, isActive: String(data.status).toUpperCase() === "ACTIVE" };
    },
  });
}

// ─── Student detail extras ──────────────────────────────────────────────────

export interface StudentAgreement {
  id: string;
  status: string;
  signed_at: string | null;
  template_version: string;
}

/** The student's latest agreement (web AgreementViewer, read-only for staff). */
export function useStudentAgreement({ tenantId, propertyId }: StudentsScope, studentId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "students", "agreement", studentId),
    enabled: enabled && !!studentId,
    queryFn: async (): Promise<StudentAgreement | null> => {
      if (!studentId) return null;
      const { data, error } = await supabase
        .from("agreements")
        .select("id, status, signed_at, template_version")
        .eq("student_id", studentId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

export interface DepositEntry {
  id: string;
  entry_type: string;
  direction: string;
  amount_paise: number;
  description: string | null;
  created_at: string;
}

/** Deposit ledger, newest first, with the running balance (web useStudentDepositLedger; payments_view RLS). */
export function useStudentDepositLedger({ tenantId, propertyId }: StudentsScope, studentId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "deposit", studentId),
    enabled: enabled && !!studentId,
    queryFn: async () => {
      if (!studentId) throw new Error("studentId is required");
      const { data, error } = await supabase
        .from("deposit_ledger_entries")
        .select("id, entry_type, direction, amount_paise, description, created_at")
        .eq("student_id", studentId)
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw new Error(error.message);
      const rows: DepositEntry[] = data ?? [];
      const balancePaise = rows.reduce((sum, e) => sum + (e.direction === "CREDIT" ? e.amount_paise : -e.amount_paise), 0);
      return { rows, balancePaise };
    },
  });
}
