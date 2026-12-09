/**
 * Staff Reports reads: the same views / RPCs web's report server functions
 * read with the caller's JWT (src/lib/reports.functions.ts), so RLS and the
 * property permissions apply exactly as on web. Every key is
 * `staffKey(t, p, "reports", …)`; the occupancy read is shared with the
 * Vacancy module.
 */
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

import { staffKey } from "../keys";
import {
  AGING_PAGE_SIZE,
  type AgingInvoice,
  type AttendanceSummaryRow,
  type CollectionReport,
  type DateRange,
  type OccupancyRow,
  type SlaRow,
} from "./model";

export interface ReportScope {
  tenantId: string | null;
  propertyId: string | null;
}

export class ReportReadError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "ReportReadError";
    this.key = key;
  }
}

const num = (v: number | null | undefined) => (typeof v === "number" && Number.isFinite(v) ? v : Number(v ?? 0) || 0);

/** id → name for `ids`, read in chunks (an `in` list stays well under URL limits). */
async function namesById(
  table: "blocks" | "complaint_categories",
  ids: readonly string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const { data } = await supabase.from(table).select("id, name").in("id", chunk);
    for (const r of data ?? []) out.set(r.id, r.name);
  }
  return out;
}

/** Occupancy per block (v_occupancy_summary, security_invoker: beds RLS applies) + block names. */
export function useOccupancyReport(scope: ReportScope, enabled = true) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "reports", "occupancy"),
    enabled: enabled && !!scope.propertyId,
    staleTime: 60_000,
    queryFn: async (): Promise<OccupancyRow[]> => {
      if (!scope.propertyId) return [];
      const { data, error } = await supabase.from("v_occupancy_summary").select("*").eq("property_id", scope.propertyId);
      if (error) throw new ReportReadError("staffReports.errors.occupancy", error.message);
      const rows = data ?? [];
      const blockIds = [...new Set(rows.map((r) => r.block_id).filter((v): v is string => !!v))];
      const names = blockIds.length > 0 ? await namesById("blocks", blockIds) : new Map<string, string>();
      return rows
        .map((r) => ({
          block_id: r.block_id,
          block_name: r.block_id ? (names.get(r.block_id) ?? null) : null,
          total_beds: num(r.total_beds),
          occupied_beds: num(r.occupied_beds),
          vacant_beds: num(r.vacant_beds),
          maintenance_beds: num(r.maintenance_beds),
          blocked_beds: num(r.blocked_beds),
          occupancy_pct: num(r.occupancy_pct),
        }))
        .sort((a, b) => (a.block_name ?? "￿").localeCompare(b.block_name ?? "￿"));
    },
  });
}

/** Complaint SLA compliance by category and assignee (v_complaint_sla_summary). */
export function useSlaReport(scope: ReportScope, enabled = true) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "reports", "sla"),
    enabled: enabled && !!scope.propertyId,
    staleTime: 60_000,
    queryFn: async (): Promise<SlaRow[]> => {
      if (!scope.propertyId) return [];
      const { data, error } = await supabase.from("v_complaint_sla_summary").select("*").eq("property_id", scope.propertyId);
      if (error) throw new ReportReadError("staffReports.errors.sla", error.message);
      const rows = data ?? [];
      const catIds = [...new Set(rows.map((r) => r.category_id).filter((v): v is string => !!v))];
      const names = catIds.length > 0 ? await namesById("complaint_categories", catIds) : new Map<string, string>();
      return rows.map((r, i) => ({
        key: `${r.category_id ?? "none"}|${r.assigned_to ?? "none"}|${i}`,
        category_id: r.category_id,
        category_name: r.category_id ? (names.get(r.category_id) ?? null) : null,
        assigned_to: r.assigned_to,
        total_complaints: num(r.total_complaints),
        resolved_within_sla: num(r.resolved_within_sla),
        breached: num(r.breached),
        resolved_total: num(r.resolved_total),
        sla_compliance_pct: r.sla_compliance_pct === null ? null : num(r.sla_compliance_pct),
      }));
    },
  });
}

type AttendanceRpcRow = {
  student_id: string | null;
  present_days: number | null;
  absent_days: number | null;
  late_days: number | null;
  leave_days: number | null;
  out_pass_days: number | null;
  marked_days: number | null;
  attendance_pct: number | null;
};

/**
 * Monthly attendance per student (web getAttendanceReport): fn_attendance_monthly_report
 * (adds Out-Pass days), falling back to v_attendance_monthly_summary when the function
 * fails; then names / admission numbers in chunks. `month` = "YYYY-MM".
 */
export function useAttendanceReport(scope: ReportScope, month: string, enabled = true) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "reports", "attendance", month),
    enabled: enabled && !!scope.propertyId,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<AttendanceSummaryRow[]> => {
      const propertyId = scope.propertyId;
      if (!propertyId) return [];
      const first = `${month}-01`;
      let rows: AttendanceRpcRow[];
      const rpc = await supabase.rpc("fn_attendance_monthly_report", { p_property_id: propertyId, p_month: first });
      if (rpc.error) {
        const view = await supabase
          .from("v_attendance_monthly_summary")
          .select("student_id, present_days, absent_days, late_days, leave_days, out_pass_days, marked_days, attendance_pct")
          .eq("property_id", propertyId)
          .eq("month", first);
        if (view.error) throw new ReportReadError("staffReports.errors.attendance", view.error.message);
        rows = view.data ?? [];
      } else {
        rows = rpc.data ?? [];
      }
      const ids = [...new Set(rows.map((r) => r.student_id).filter((v): v is string => !!v))];
      const info = new Map<string, { full_name: string; admission_number: string | null }>();
      for (let i = 0; i < ids.length; i += 200) {
        const { data } = await supabase.from("students").select("id, full_name, admission_number").in("id", ids.slice(i, i + 200));
        for (const s of data ?? []) info.set(s.id, { full_name: s.full_name, admission_number: s.admission_number });
      }
      return rows
        .filter((r): r is AttendanceRpcRow & { student_id: string } => !!r.student_id)
        .map((r) => ({
          student_id: r.student_id,
          full_name: info.get(r.student_id)?.full_name ?? null,
          admission_number: info.get(r.student_id)?.admission_number ?? null,
          present_days: num(r.present_days),
          absent_days: num(r.absent_days),
          late_days: num(r.late_days),
          leave_days: num(r.leave_days),
          out_pass_days: num(r.out_pass_days),
          marked_days: num(r.marked_days),
          attendance_pct: r.attendance_pct === null ? null : num(r.attendance_pct),
        }));
    },
  });
}

/**
 * Collections for invoices issued in `range` (fn_collection_report, SECURITY
 * INVOKER, so RLS decides: admin, or an accountant / warden who may view
 * invoices). `range: null` = every live invoice of the property (web
 * accountant dashboard "all-time" cohort: p_from / p_to left null).
 */
export function useCollectionReport(scope: ReportScope, range: DateRange | null, enabled = true) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "reports", "collections", range?.from ?? "all", range?.to ?? "all"),
    enabled: enabled && !!scope.propertyId,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<CollectionReport | null> => {
      if (!scope.propertyId) return null;
      const { data, error } = await supabase.rpc(
        "fn_collection_report",
        range ? { p_property_id: scope.propertyId, p_from: range.from, p_to: range.to } : { p_property_id: scope.propertyId },
      );
      if (error) throw new ReportReadError("staffReports.errors.collections", error.message);
      const r = data?.[0];
      if (!r) return null;
      return {
        as_of: r.as_of,
        eligible_invoice_count: num(r.eligible_invoice_count),
        billed_paise: num(r.billed_paise),
        received_paise: num(r.received_paise),
        refunded_paise: num(r.refunded_paise),
        collected_paise: num(r.collected_paise),
        collection_rate_pct: num(r.collection_rate_pct),
        pending_paise: num(r.pending_paise),
        due_unpaid_count: num(r.due_unpaid_count),
        overdue_count: num(r.overdue_count),
        overdue_balance_paise: num(r.overdue_balance_paise),
        overdue_pct: num(r.overdue_pct),
      };
    },
  });
}

/** Every unpaid balance by days overdue (fn_aging_buckets), all time. Admin only. */
export function useAgingBuckets(scope: ReportScope, enabled = true) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "reports", "aging-buckets"),
    enabled: enabled && !!scope.propertyId,
    staleTime: 60_000,
    queryFn: async (): Promise<Record<string, { paise: number; count: number }>> => {
      if (!scope.propertyId) return {};
      const { data, error } = await supabase.rpc("fn_aging_buckets", { p_property_id: scope.propertyId });
      if (error) throw new ReportReadError("staffReports.errors.aging", error.message);
      const out: Record<string, { paise: number; count: number }> = {};
      for (const r of data ?? []) out[r.aging_bucket] = { paise: num(r.balance_paise), count: num(r.invoice_count) };
      return out;
    },
  });
}

interface AgingPage {
  rows: AgingInvoice[];
  total: number;
  nextOffset: number | undefined;
}

/** Unpaid invoices, most days overdue first, paged in the database (fn_aging_invoices). Admin only. */
export function useAgingInvoices(scope: ReportScope, enabled = true) {
  return useInfiniteQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "reports", "aging-invoices"),
    enabled: enabled && !!scope.propertyId,
    initialPageParam: 0,
    getNextPageParam: (last: AgingPage) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<AgingPage> => {
      if (!scope.propertyId) return { rows: [], total: 0, nextOffset: undefined };
      const { data, error } = await supabase.rpc("fn_aging_invoices", {
        p_property_id: scope.propertyId,
        p_limit: AGING_PAGE_SIZE,
        p_offset: pageParam,
      });
      if (error) throw new ReportReadError("staffReports.errors.aging", error.message);
      const rows = (data ?? []).map((r) => ({
        id: r.id,
        invoice_number: r.invoice_number,
        student_name: r.student_name,
        due_date: r.due_date,
        days_overdue: num(r.days_overdue),
        aging_bucket: r.aging_bucket,
        balance_paise: num(r.balance_paise),
        status: r.status,
      }));
      const total = data?.[0] ? num(data[0].total_count) : 0;
      const next = pageParam + rows.length;
      return { rows, total, nextOffset: rows.length === AGING_PAGE_SIZE && next < total ? next : undefined };
    },
  });
}

/** Page size of the full aging read for the CSV export (PostgREST max_rows, web exportAgingInvoices). */
const AGING_EXPORT_PAGE = 1000;

/**
 * Every unpaid invoice of the property for the CSV export (web
 * exportAgingInvoices): fn_aging_invoices page by page with the admin's JWT
 * until the reported total, never truncated.
 */
export async function fetchAllAgingInvoices(propertyId: string): Promise<AgingInvoice[]> {
  const all: AgingInvoice[] = [];
  for (let offset = 0; ; offset += AGING_EXPORT_PAGE) {
    const { data, error } = await supabase.rpc("fn_aging_invoices", {
      p_property_id: propertyId,
      p_limit: AGING_EXPORT_PAGE,
      p_offset: offset,
    });
    if (error) throw new ReportReadError("staffReports.errors.aging", error.message);
    const rows = data ?? [];
    for (const r of rows) {
      all.push({
        id: r.id,
        invoice_number: r.invoice_number,
        student_name: r.student_name,
        due_date: r.due_date,
        days_overdue: num(r.days_overdue),
        aging_bucket: r.aging_bucket,
        balance_paise: num(r.balance_paise),
        status: r.status,
      });
    }
    const total = rows[0] ? num(rows[0].total_count) : 0;
    if (rows.length === 0 || all.length >= total) return all;
  }
}

export function reportErrorKey(error: unknown, fallback: string): string {
  return error instanceof ReportReadError ? error.key : fallback;
}
