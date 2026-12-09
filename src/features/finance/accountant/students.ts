/**
 * The Accountant's finance-only view of students (V2-PLAN §7 Phase 4 item 7,
 * "Students (finance-focused fields)").
 *
 * S3 / B25 (migration 20261208092200): a finance-only Accountant reads NO
 * `students`, `guardians` or `student_guardians` rows any more. This module
 * reads the accountant-safe finance identity instead, the same RPCs web uses
 * (src/lib/student-finance-directory.ts):
 *
 * - list: `fn_student_finance_directory` (paged in the database, name A-Z,
 *   search on name / admission number only, "Owes dues" filtered in the
 *   database on owed invoices the caller can read);
 * - chip counts: `fn_student_finance_counts`;
 * - one student: `fn_student_finance_labels`.
 *
 * Each returns id, full name, admission number, status, archived flag and the
 * stay's finance terms (status, dates, fee plan id, rent / deposit snapshots,
 * room / bed label). Never phone, email, date of birth, photo, academic data,
 * guardians or KYC. Invoices and fee plan names keep their own finance RLS
 * (can_view_invoices, can_view_fee_plans) and are read only when the bag allows.
 *
 * Before B25 is deployed the RPCs are missing (`NotDeployedError`) and the old
 * direct read below runs instead: `students` id / name / admission number /
 * status plus the allocation finance columns, narrowed to the property (room /
 * bed only with rooms_beds_view, exactly as on web).
 *
 * Keys: `staffKey(t, p, "finance", …)` so the invoices realtime channel and
 * every finance refresh keep balances current.
 */
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { CircleCheck, DoorOpen, IndianRupee, Bell, Users, type LucideIcon } from "lucide-react-native";

import { staffKey } from "@/features/staff/keys";
import {
  BED_HOLDING,
  BILLED_INVOICE_STATUSES,
  OWED_INVOICE_STATUSES,
  duesState,
  type DuesState,
} from "@/features/staff/students/model";
import {
  fetchStudentFinanceCounts,
  fetchStudentFinanceDirectory,
  fetchStudentFinanceLabels,
  isNotDeployedError,
  type StudentFinanceLabel,
} from "@/lib/db.pending";
import { supabase } from "@/lib/supabase";

import type { FinanceScope } from "../access";
import { fetchFeePlanNames } from "../fee-plans";
import { cleanSearch, FINANCE_PAGE_SIZE } from "../model";

export const ACCOUNTANT_STUDENT_FILTERS = ["ALL", "DUES", "ACTIVE", "NOTICE_GIVEN", "MOVED_OUT"] as const;
export type AccountantStudentFilter = (typeof ACCOUNTANT_STUDENT_FILTERS)[number];

export const ACCOUNTANT_STUDENT_FILTER_ICON: Readonly<Record<AccountantStudentFilter, LucideIcon>> = {
  ALL: Users,
  DUES: IndianRupee,
  ACTIVE: CircleCheck,
  NOTICE_GIVEN: Bell,
  MOVED_OUT: DoorOpen,
};

export function parseAccountantStudentFilter(value: string | string[] | undefined): AccountantStudentFilter {
  const raw = Array.isArray(value) ? value[0] : value;
  return ACCOUNTANT_STUDENT_FILTERS.find((f) => f === raw) ?? "ALL";
}

/** The bed-holding stay's finance terms (room / bed are null without rooms_beds_view). */
export interface FinanceStay {
  allocationId: string;
  status: string;
  startDate: string | null;
  endDate: string | null;
  room: string | null;
  bed: string | null;
  feePlanId: string | null;
  rentPaise: number | null;
  depositPaise: number | null;
}

export interface AccountantStudentRow {
  id: string;
  fullName: string;
  admissionNumber: string;
  status: string;
  stay: FinanceStay | null;
  /** Null when fee plans are not readable or the stay has none. */
  feePlanName: string | null;
  /** Null when the caller can't read invoices (the dues pill is hidden then). */
  dues: DuesState | null;
}

export interface AccountantStudentPage {
  rows: AccountantStudentRow[];
  total: number;
  nextOffset: number | null;
}

interface RawAllocation {
  id: string;
  status: string;
  deleted_at: string | null;
  start_date: string | null;
  expected_end_date: string | null;
  actual_end_date: string | null;
  fee_plan_id: string | null;
  rent_snapshot_paise: number | null;
  deposit_snapshot_paise: number | null;
  created_at: string;
  rooms: { room_number: string } | null;
  beds: { code: string } | null;
}

interface RawStudent {
  id: string;
  full_name: string;
  admission_number: string;
  status: string;
  allocations: RawAllocation[] | null;
}

/** Pre-B25 fallback: the only student + allocation columns this portal reads. */
const ALLOCATION_COLUMNS =
  "id, status, deleted_at, start_date, expected_end_date, actual_end_date, fee_plan_id, rent_snapshot_paise, deposit_snapshot_paise, created_at, rooms(room_number), beds(code)";
const STUDENT_COLUMNS = `id, full_name, admission_number, status, allocations(${ALLOCATION_COLUMNS})`;

/** The bed-holding stay, else the most recent one (a moved-out student's last stay). */
export function financeStay(allocations: readonly RawAllocation[] | null | undefined): FinanceStay | null {
  const live = (allocations ?? []).filter((a) => !a.deleted_at);
  const holding = live.find((a) => BED_HOLDING.includes(a.status));
  const pick =
    holding ??
    [...live].sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0))[0] ??
    null;
  if (!pick) return null;
  return {
    allocationId: pick.id,
    status: pick.status,
    startDate: pick.start_date,
    endDate: pick.actual_end_date ?? pick.expected_end_date,
    room: pick.rooms?.room_number ?? null,
    bed: pick.beds?.code ?? null,
    feePlanId: pick.fee_plan_id,
    rentPaise: pick.rent_snapshot_paise,
    depositPaise: pick.deposit_snapshot_paise,
  };
}

/** The stay from a B25 finance label (the RPC already picks bed-holding, else the latest stay). */
export function financeStayFromLabel(l: StudentFinanceLabel): FinanceStay | null {
  if (!l.allocationId || !l.allocationStatus) return null;
  return {
    allocationId: l.allocationId,
    status: l.allocationStatus,
    startDate: l.startDate,
    endDate: l.endDate,
    room: l.roomNumber,
    bed: l.bedCode,
    feePlanId: l.feePlanId,
    rentPaise: l.rentSnapshotPaise,
    depositPaise: l.depositSnapshotPaise,
  };
}

async function feePlanNamesSafe(ids: readonly string[]): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();
  try {
    return await fetchFeePlanNames(ids);
  } catch {
    // A missing plan name never blocks the list.
    return new Map();
  }
}

export interface AccountantStudentListOptions {
  q: string;
  filter: AccountantStudentFilter;
  withDues: boolean;
  withFeePlans: boolean;
}

interface StudentBase {
  id: string;
  fullName: string;
  admissionNumber: string;
  status: string;
  stay: FinanceStay | null;
}

/** Adds dues (readable invoices) and fee plan names to one page of students. */
async function decoratePage(
  propertyId: string,
  students: readonly StudentBase[],
  opts: AccountantStudentListOptions,
): Promise<AccountantStudentRow[]> {
  const ids = students.map((s) => s.id);
  const invoicesByStudent = new Map<string, Array<{ status: string; balance_paise: number }>>();
  let duesFailed = false;
  if (opts.withDues && ids.length > 0) {
    const res = await supabase
      .from("invoices")
      .select("student_id, status, balance_paise")
      .in("student_id", ids)
      .eq("property_id", propertyId)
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

  const planIds = opts.withFeePlans ? students.map((s) => s.stay?.feePlanId).filter((v): v is string => !!v) : [];
  const planNames = await feePlanNamesSafe(planIds);

  return students.map(
    (s): AccountantStudentRow => ({
      ...s,
      feePlanName: s.stay?.feePlanId ? (planNames.get(s.stay.feePlanId) ?? null) : null,
      dues: !opts.withDues ? null : duesFailed ? null : duesState(invoicesByStudent.get(s.id) ?? [], s.status),
    }),
  );
}

/** B25: one page from `fn_student_finance_directory`. */
async function directoryPage(
  propertyId: string,
  q: string,
  opts: AccountantStudentListOptions,
  offset: number,
): Promise<{ students: StudentBase[]; total: number }> {
  const page = await fetchStudentFinanceDirectory({
    propertyId,
    search: q,
    filter: opts.filter,
    sort: "NAME",
    offset,
    limit: FINANCE_PAGE_SIZE,
  });
  return {
    total: page.total,
    students: page.rows.map((l) => ({
      id: l.studentId,
      fullName: l.fullName,
      admissionNumber: l.admissionNumber,
      status: l.status,
      stay: financeStayFromLabel(l),
    })),
  };
}

/** Pre-B25 fallback: the old direct read of `students` (finance columns only). */
async function legacyPage(
  propertyId: string,
  q: string,
  opts: AccountantStudentListOptions,
  offset: number,
): Promise<{ students: StudentBase[]; total: number }> {
  const isDues = opts.filter === "DUES";
  // "Owes dues": students with at least one readable owed invoice (inner join, filtered in the database).
  const columns: string = isDues ? `${STUDENT_COLUMNS}, owed:invoices!inner(id)` : STUDENT_COLUMNS;
  let query = supabase.from("students").select(columns, { count: "exact" }).eq("property_id", propertyId).is("deleted_at", null);
  if (isDues) {
    query = query
      .in("owed.status", [...OWED_INVOICE_STATUSES])
      .gt("owed.balance_paise", 0)
      .is("owed.deleted_at", null);
  } else if (opts.filter !== "ALL") {
    query = query.eq("status", opts.filter);
  }
  if (q) query = query.or(`full_name.ilike.%${q}%,admission_number.ilike.%${q}%`);
  const { data, error, count } = await query
    .order("full_name", { ascending: true })
    .order("id", { ascending: true })
    .range(offset, offset + FINANCE_PAGE_SIZE - 1);
  if (error) throw new Error(error.message);
  const raw = (data ?? []) as unknown as RawStudent[];
  return {
    total: count ?? 0,
    students: raw.map((s) => ({
      id: s.id,
      fullName: s.full_name,
      admissionNumber: s.admission_number,
      status: s.status,
      stay: financeStay(s.allocations),
    })),
  };
}

/** One page of the property's students for the finance list. */
export function useAccountantStudents({ tenantId, propertyId }: FinanceScope, opts: AccountantStudentListOptions) {
  const q = cleanSearch(opts.q);
  return useInfiniteQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "student-list", q, opts.filter, opts.withDues, opts.withFeePlans),
    enabled: !!propertyId && (opts.filter !== "DUES" || opts.withDues),
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    getNextPageParam: (last: AccountantStudentPage) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<AccountantStudentPage> => {
      if (!propertyId) return { rows: [], total: 0, nextOffset: null };
      let page: { students: StudentBase[]; total: number };
      try {
        page = await directoryPage(propertyId, q, opts, pageParam);
      } catch (e) {
        if (!isNotDeployedError(e)) throw e;
        page = await legacyPage(propertyId, q, opts, pageParam);
      }
      const rows = await decoratePage(propertyId, page.students, opts);
      const next = pageParam + rows.length;
      return { rows, total: page.total, nextOffset: rows.length === FINANCE_PAGE_SIZE && next < page.total ? next : null };
    },
  });
}

export type AccountantStudentCounts = Record<AccountantStudentFilter, number | null>;

/** Head counts for the filter chips; "Owes dues" only with invoices_view. */
export function useAccountantStudentCounts({ tenantId, propertyId }: FinanceScope, withDues: boolean) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "student-counts", withDues),
    enabled: !!propertyId,
    staleTime: 60_000,
    queryFn: async (): Promise<AccountantStudentCounts> => {
      if (!propertyId) return { ALL: null, DUES: null, ACTIVE: null, NOTICE_GIVEN: null, MOVED_OUT: null };
      try {
        const c = await fetchStudentFinanceCounts(propertyId);
        return {
          ALL: c.total,
          ACTIVE: c.active,
          NOTICE_GIVEN: c.noticeGiven,
          MOVED_OUT: c.movedOut,
          // Null without invoices_view: the chip then shows no number.
          DUES: withDues ? c.owesDues : null,
        };
      } catch (e) {
        if (!isNotDeployedError(e)) throw e;
      }
      // Pre-B25 fallback: head counts straight from `students`.
      const base = () =>
        supabase.from("students").select("id", { count: "exact", head: true }).eq("property_id", propertyId).is("deleted_at", null);
      const owed = () =>
        supabase
          .from("students")
          .select("id, owed:invoices!inner(id)", { count: "exact", head: true })
          .eq("property_id", propertyId)
          .is("deleted_at", null)
          .in("owed.status", [...OWED_INVOICE_STATUSES])
          .gt("owed.balance_paise", 0)
          .is("owed.deleted_at", null);
      const [all, active, notice, movedOut, dues] = await Promise.all([
        base(),
        base().eq("status", "ACTIVE"),
        base().eq("status", "NOTICE_GIVEN"),
        base().eq("status", "MOVED_OUT"),
        withDues ? owed() : Promise.resolve(null),
      ]);
      const failed = [all, active, notice, movedOut].find((r) => r.error);
      if (failed?.error) throw new Error(failed.error.message);
      return {
        ALL: all.count ?? 0,
        ACTIVE: active.count ?? 0,
        NOTICE_GIVEN: notice.count ?? 0,
        MOVED_OUT: movedOut.count ?? 0,
        // A failed dues count shows the chip without a number.
        DUES: dues && !dues.error ? (dues.count ?? 0) : null,
      };
    },
  });
}

export interface AccountantStudentSummary {
  id: string;
  fullName: string;
  admissionNumber: string;
  status: string;
  isArchived: boolean;
  stay: FinanceStay | null;
}

/** One student of the accountant's property (null = not at this property / not readable). */
export function useAccountantStudent({ tenantId, propertyId }: FinanceScope, studentId: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "student", studentId),
    enabled: !!propertyId && !!studentId,
    queryFn: async (): Promise<AccountantStudentSummary | null> => {
      if (!propertyId || !studentId) return null;
      try {
        const [label] = await fetchStudentFinanceLabels([studentId]);
        if (!label || label.propertyId !== propertyId) return null;
        return {
          id: label.studentId,
          fullName: label.fullName,
          admissionNumber: label.admissionNumber,
          status: label.status,
          isArchived: label.isArchived,
          stay: financeStayFromLabel(label),
        };
      } catch (e) {
        if (!isNotDeployedError(e)) throw e;
      }
      // Pre-B25 fallback: the old direct read.
      const { data, error } = await supabase
        .from("students")
        .select(`${STUDENT_COLUMNS}, deleted_at`)
        .eq("id", studentId)
        .eq("property_id", propertyId)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;
      const row = data as unknown as RawStudent & { deleted_at: string | null };
      return {
        id: row.id,
        fullName: row.full_name,
        admissionNumber: row.admission_number,
        status: row.status,
        isArchived: row.deleted_at !== null,
        stay: financeStay(row.allocations),
      };
    },
  });
}
