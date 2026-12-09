/**
 * Staff Complaints reads (web src/lib/property-complaints.ts, src/lib/complaint.ts
 * and the staff photo gallery). Plain RLS reads with the staff member's own
 * session, exactly as web does them client-side:
 * - `v_complaints_feed` (security_invoker; masks an anonymous complaint's
 *   student) for the list and one complaint, filtered / searched / paged in
 *   the database (`range`), 20 rows a page;
 * - `fn_complaint_tab_counts` (SECURITY INVOKER, RLS applies) for the KPI
 *   tiles and the status chip counts, one call per filter set;
 * - `v_complaint_comments_feed` for the conversation (anonymous student
 *   authors are nulled by the view), polled while the detail is on screen
 *   (`complaint_comments` is not in the realtime publication);
 * - `documents` (owner_type COMPLAINT, "documents warden read" / "documents
 *   admin all") for photo metadata; signed URLs via the shared student hooks
 *   ("complaint-media staff read" storage policy);
 * - `can_override_reopen_complaint` for the admin reopen override button.
 *
 * Every key is `staffKey(tenantId, propertyId, "complaints", …)`, so the
 * shell's realtime channel (complaints table) and `invalidateStaffDomains`
 * refresh them all.
 */
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient, type InfiniteData } from "@tanstack/react-query";

import type { ComplaintAttachment, ComplaintComment } from "@/features/complaints/model";
import { fetchResolvedBySupport } from "@/features/complaints/queries";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { fetchPropertyStaffDirectory, NotDeployedError } from "@/lib/db.pending";
import { supabase } from "@/lib/supabase";

import { staffKey } from "../keys";
import {
  ALL,
  DEFAULT_FILTERS,
  NO_BLOCK,
  OPEN_COMPLAINT_STATUSES,
  PRIORITY_ORDER,
  QUEUE_PRIORITIES,
  STAFF_COMPLAINT_COLUMNS,
  STATUS_GROUPS,
  isUuid,
  sanitizeSearch,
  toStaffComplaint,
  type AssignableWarden,
  type ComplaintFilters,
  type CountFilters,
  type StaffComplaint,
  type StaffComplaintFeedRow,
  type StaffComplaintRow,
  type TabCounts,
} from "./model";

export interface ComplaintsScope {
  tenantId: string | null;
  propertyId: string | null;
}

export const COMPLAINT_PAGE_SIZE = 20;
/** Web COMMENTS_POLL_MS. */
const COMMENTS_POLL_MS = 30_000;

/** A read failed; the screens show a translated message, never the raw error. */
export class ComplaintsReadError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "ComplaintsReadError";
    this.key = key;
  }
}

const loadError = (cause?: string) => new ComplaintsReadError("staffComplaints.errors.loadList", cause);

// ─── List ───────────────────────────────────────────────────────────────────

interface ListArgs {
  propertyId: string;
  filters: ComplaintFilters;
  q: string;
  /** "Mine & unassigned": the caller's user id, only when that filter is on. */
  mineFor: string | null;
}

/** Web feedQuery: one filtered read of the property's complaints (count exact). */
function feedQuery({ propertyId, filters: f, q, mineFor }: ListArgs, head = false) {
  let query = supabase
    .from("v_complaints_feed")
    .select(STAFF_COMPLAINT_COLUMNS, { count: "exact", head })
    .eq("property_id", propertyId);
  if (f.status !== "ALL") query = query.in("status", [...STATUS_GROUPS[f.status]]);
  if (f.scope === "URGENT") {
    query = query.in("status", [...OPEN_COMPLAINT_STATUSES]).in("priority", [...QUEUE_PRIORITIES]);
  }
  if (f.scope === "UNRESOLVED") query = query.in("status", [...OPEN_COMPLAINT_STATUSES]);
  if (f.priority !== ALL) query = query.eq("priority", f.priority);
  if (f.categoryId !== ALL) query = query.eq("category_id", f.categoryId);
  if (f.blockId === NO_BLOCK) query = query.is("block_id", null);
  else if (f.blockId !== ALL) query = query.eq("block_id", f.blockId);
  if (f.triage !== "NONE") query = query.in("status", [...OPEN_COMPLAINT_STATUSES]);
  if (f.triage === "UNASSIGNED") query = query.is("assigned_to", null);
  const term = sanitizeSearch(q);
  // Each entry is one OR-group; all groups must hold.
  const groups: string[] = [];
  if (term) {
    groups.push(
      [
        `complaint_number.ilike.%${term}%`,
        `title.ilike.%${term}%`,
        `student_full_name.ilike.%${term}%`,
        `room_number.ilike.%${term}%`,
      ].join(","),
    );
  }
  // Only a uuid is ever put into the filter string.
  const mine = isUuid(mineFor) ? mineFor : null;
  if (mine) groups.push(`assigned_to.is.null,assigned_to.eq.${mine}`);
  // SLA overdue = fn_complaint_tab_counts sla_breached_count: flagged, or due already passed.
  if (f.triage === "OVERDUE") groups.push(`sla_breached_at.not.is.null,sla_due_at.lt."${new Date().toISOString()}"`);
  // One or() tree, so the groups never depend on how repeated or= params combine.
  if (groups.length === 1 && groups[0]) query = query.or(groups[0]);
  else if (groups.length > 1) query = query.or(`and(${groups.map((g) => `or(${g})`).join(",")})`);
  return query;
}

function toRows(data: readonly StaffComplaintFeedRow[] | null): StaffComplaint[] {
  return (data ?? []).map(toStaffComplaint).filter((c): c is StaffComplaint => c !== null);
}

/**
 * Rows `from`..`from + size - 1` in the chosen order (web fetchComplaintsRange).
 * Priority is stored as text, so "urgent first" is read bucket by bucket
 * (counted first) to keep paging in the database.
 */
async function fetchComplaintsRange(args: ListArgs, from: number, size: number) {
  const sort = args.filters.sort;
  if (sort !== "priority-desc") {
    let query = feedQuery(args);
    if (sort === "sla-asc") {
      query = query.order("sla_due_at", { ascending: true, nullsFirst: false }).order("created_at", { ascending: false });
    } else {
      query = query.order("created_at", { ascending: sort === "raised-asc" });
    }
    const { data, error, count } = await query.order("id").range(from, from + size - 1);
    if (error) throw loadError(error.message);
    return { rows: toRows(data), total: count ?? 0 };
  }

  const counts = await Promise.all(PRIORITY_ORDER.map((p) => feedQuery(args, true).eq("priority", p)));
  const failed = counts.find((c) => c.error);
  if (failed?.error) throw loadError(failed.error.message);
  const sizes = counts.map((c) => c.count ?? 0);
  const total = sizes.reduce((a, b) => a + b, 0);
  const rows: StaffComplaint[] = [];
  let skip = from;
  let need = size;
  for (let i = 0; i < PRIORITY_ORDER.length && need > 0; i += 1) {
    const bucket = sizes[i] ?? 0;
    if (skip >= bucket) {
      skip -= bucket;
      continue;
    }
    const take = Math.min(need, bucket - skip);
    const { data, error } = await feedQuery(args)
      .eq("priority", PRIORITY_ORDER[i] ?? "LOW")
      .order("sla_due_at", { ascending: true })
      .order("created_at", { ascending: false })
      .order("id")
      .range(skip, skip + take - 1);
    if (error) throw loadError(error.message);
    rows.push(...toRows(data));
    need -= take;
    skip = 0;
  }
  return { rows, total };
}

/** Web EXPORT cap (fetchAllComplaints: 20 pages of 1000). */
export const COMPLAINT_EXPORT_LIMIT = 20_000;

/**
 * Every complaint matching the current filters, search and sort (web
 * fetchAllComplaints for the CSV export), read 1000 at a time up to
 * COMPLAINT_EXPORT_LIMIT. Runs only when staff tap Export.
 */
export async function fetchAllStaffComplaints(
  propertyId: string,
  filters: ComplaintFilters,
  q: string,
  mineFor: string | null,
): Promise<StaffComplaint[]> {
  const out: StaffComplaint[] = [];
  const args = { propertyId, filters, q: sanitizeSearch(q), mineFor };
  for (let from = 0; from < COMPLAINT_EXPORT_LIMIT; from += 1000) {
    const { rows, total } = await fetchComplaintsRange(args, from, 1000);
    out.push(...rows);
    if (rows.length < 1000 || out.length >= total) break;
  }
  return out;
}

/** Bed codes for one page in one lookup; a bed the caller can't read just shows no bed. */
async function withBedCodes(rows: StaffComplaint[]): Promise<StaffComplaintRow[]> {
  const ids = [...new Set(rows.map((r) => r.bed_id).filter((id): id is string => !!id))];
  if (ids.length === 0) return rows.map((r) => ({ ...r, bed_code: null }));
  const { data } = await supabase.from("beds").select("id, code").in("id", ids);
  const codes = new Map((data ?? []).map((b) => [b.id, b.code]));
  return rows.map((r) => ({ ...r, bed_code: r.bed_id ? (codes.get(r.bed_id) ?? null) : null }));
}

export interface ComplaintsPage {
  rows: StaffComplaintRow[];
  total: number;
  nextOffset: number | null;
}

const listKey = (scope: ComplaintsScope) => staffKey(scope.tenantId, scope.propertyId, "complaints", "list");

/** The filtered list, paged as it scrolls (web usePropertyComplaintsPage, as an infinite list). */
export function useStaffComplaintsList(
  scope: ComplaintsScope,
  filters: ComplaintFilters,
  q: string,
  mineFor: string | null,
) {
  const term = sanitizeSearch(q);
  return useInfiniteQuery({
    queryKey: [...listKey(scope), filters, term, mineFor],
    enabled: !!scope.propertyId,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    getNextPageParam: (last: ComplaintsPage) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<ComplaintsPage> => {
      if (!scope.propertyId) throw loadError();
      const res = await fetchComplaintsRange(
        { propertyId: scope.propertyId, filters, q: term, mineFor },
        pageParam,
        COMPLAINT_PAGE_SIZE,
      );
      const next = pageParam + res.rows.length;
      return {
        rows: await withBedCodes(res.rows),
        total: res.total,
        nextOffset: res.rows.length === COMPLAINT_PAGE_SIZE && next < res.total ? next : null,
      };
    },
  });
}

// ─── Counts ─────────────────────────────────────────────────────────────────

/**
 * KPI tiles + status chip counts (web useTabCounts: fn_complaint_tab_counts,
 * RLS applies). The status chip itself never filters the counts.
 */
export function useComplaintTabCounts(scope: ComplaintsScope, c: CountFilters, resolvedSince: string, enabled = true) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "complaints", "counts", c, resolvedSince),
    enabled: enabled && !!scope.propertyId,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    queryFn: async (): Promise<TabCounts> => {
      if (!scope.propertyId) throw new ComplaintsReadError("staffComplaints.errors.loadCounts");
      const { data, error } = await supabase.rpc("fn_complaint_tab_counts", {
        p_property_id: scope.propertyId,
        p_resolved_since: resolvedSince,
        p_category_id: c.categoryId ?? undefined,
        p_block_id: c.blockId ?? undefined,
        p_priority: c.priority ?? undefined,
        p_q: c.q || undefined,
        p_urgent_only: c.urgentOnly,
        p_unresolved_only: c.unresolvedOnly,
        p_mine_for: c.mineFor ?? undefined,
      });
      const row = data?.[0];
      if (error || !row) throw new ComplaintsReadError("staffComplaints.errors.loadCounts", error?.message);
      return {
        all: row.all_count,
        unresolved: row.unresolved_count,
        inProgress: row.in_progress_count,
        resolvedThisWeek: row.resolved_since_count,
        slaBreached: row.sla_breached_count,
        groups: {
          OPEN: row.open_count,
          ASSIGNED: row.assigned_count,
          IN_PROGRESS: row.in_progress_count,
          RESOLVED: row.resolved_count,
          CLOSED: row.closed_count,
          CANCELLED: row.cancelled_count,
        },
      };
    },
  });
}

/**
 * Status chip counts while a triage view is on (fn_complaint_tab_counts has
 * no assignee / SLA-overdue filter): one exact head count per open group on
 * the same feed query as the list. Triage views are open complaints only, so
 * the resolved / closed / cancelled chips are 0 without a read.
 */
export function useComplaintGroupHeadCounts(
  scope: ComplaintsScope,
  filters: ComplaintFilters,
  q: string,
  enabled: boolean,
) {
  const term = sanitizeSearch(q);
  const countable: ComplaintFilters = { ...filters, status: "ALL", sort: "raised-desc" };
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "complaints", "group-head-counts", countable, term),
    enabled: enabled && !!scope.propertyId,
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    queryFn: async (): Promise<TabCounts> => {
      const propertyId = scope.propertyId;
      if (!propertyId) throw new ComplaintsReadError("staffComplaints.errors.loadCounts");
      const args = { propertyId, filters: countable, q: term, mineFor: null };
      const OPEN_GROUPS = ["OPEN", "ASSIGNED", "IN_PROGRESS"] as const;
      const [all, ...groups] = await Promise.all([
        feedQuery(args, true),
        ...OPEN_GROUPS.map((g) => feedQuery(args, true).in("status", [...STATUS_GROUPS[g]])),
      ]);
      const failed = [all, ...groups].find((r) => r.error);
      if (failed?.error) throw new ComplaintsReadError("staffComplaints.errors.loadCounts", failed.error.message);
      const n = (i: number) => groups[i]?.count ?? 0;
      const allCount = all.count ?? 0;
      return {
        all: allCount,
        unresolved: allCount,
        inProgress: n(2),
        resolvedThisWeek: 0,
        slaBreached: 0,
        groups: { OPEN: n(0), ASSIGNED: n(1), IN_PROGRESS: n(2), RESOLVED: 0, CLOSED: 0, CANCELLED: 0 },
      };
    },
  });
}

export interface TriageCounts {
  unassigned: number;
  overdue: number;
  urgent: number;
}

/**
 * The admin triage card: open + unassigned, open + SLA overdue, open urgent &
 * high, for the whole property (no other filter). Three exact head counts.
 */
export function useComplaintTriageCounts(scope: ComplaintsScope, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "complaints", "triage-counts"),
    enabled: enabled && !!scope.propertyId,
    staleTime: 30_000,
    queryFn: async (): Promise<TriageCounts> => {
      const propertyId = scope.propertyId;
      if (!propertyId) throw new ComplaintsReadError("staffComplaints.errors.loadCounts");
      const base = { propertyId, q: "", mineFor: null };
      const [unassigned, overdue, urgent] = await Promise.all([
        feedQuery({ ...base, filters: { ...DEFAULT_FILTERS, triage: "UNASSIGNED" } }, true),
        feedQuery({ ...base, filters: { ...DEFAULT_FILTERS, triage: "OVERDUE" } }, true),
        feedQuery({ ...base, filters: { ...DEFAULT_FILTERS, scope: "URGENT" } }, true),
      ]);
      const failed = [unassigned, overdue, urgent].find((r) => r.error);
      if (failed?.error) throw new ComplaintsReadError("staffComplaints.errors.loadCounts", failed.error.message);
      return { unassigned: unassigned.count ?? 0, overdue: overdue.count ?? 0, urgent: urgent.count ?? 0 };
    },
  });
}

// ─── Wardens (admin assign) ─────────────────────────────────────────────────

function permissionsTakeComplaints(permissions: unknown): boolean {
  if (!permissions || typeof permissions !== "object" || Array.isArray(permissions)) return true;
  return (permissions as Record<string, unknown>).complaints !== false;
}

async function blockNamesFor(blockIds: readonly string[]): Promise<Map<string, string>> {
  if (blockIds.length === 0) return new Map();
  const { data, error } = await supabase.from("blocks").select("id, name").in("id", [...blockIds]);
  return new Map(error ? [] : (data ?? []).map((b) => [b.id, b.name]));
}

/**
 * B24: the property's staff from `fn_property_staff_directory` (web reads the same RPC), so a
 * warden sees who a complaint is assigned to as well. Wardens first (assign options; a warden
 * with complaints switched off stays a name, not an option), then Hostel Admins / accountants
 * as names only (an admin may hold a complaint). Null before B24.
 */
async function wardensFromDirectory(propertyId: string): Promise<AssignableWarden[] | null> {
  let rows;
  try {
    rows = await fetchPropertyStaffDirectory(propertyId);
  } catch (e) {
    if (e instanceof NotDeployedError) return null;
    throw new ComplaintsReadError("staffComplaints.errors.loadWardens", e instanceof Error ? e.message : undefined);
  }
  const current = rows.filter((r) => r.isCurrent);
  const blocks = await blockNamesFor([...new Set(current.map((r) => r.blockId).filter((id): id is string => !!id))]);
  const ordered = [...current.filter((r) => r.role === "WARDEN"), ...current.filter((r) => r.role !== "WARDEN")];
  return ordered.map((r) => ({
    userId: r.userId,
    name: r.fullName,
    designation: null,
    employeeId: r.employeeId,
    blockId: r.blockId,
    blockName: r.blockId ? (blocks.get(r.blockId) ?? null) : null,
    takesComplaints: r.role === "WARDEN" && r.handlesComplaints,
    grantedAt: "",
  }));
}

/**
 * The property's wardens for the admin assign sheet and assignee names (web
 * usePropertyWardens). With B24: `fn_property_staff_directory` for every staff
 * member (so `enabled` is ignored and wardens get names too). Before B24 only a
 * Hostel Admin can read them (`enabled` = can assign): active WARDEN grants on
 * this property ("tenant admin manage role_assignments") and the roster names
 * linked by user_id ("property_staff_admin_select"). Profiles stay self-only.
 * A roster read failure only costs the names, never the list.
 */
export function useAssignableWardens(scope: ComplaintsScope, enabled: boolean) {
  const directoryLive = useBackendCapability("B24").status === "available";
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "complaints", "wardens", directoryLive),
    enabled: (enabled || directoryLive) && !!scope.tenantId && !!scope.propertyId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<AssignableWarden[]> => {
      const { tenantId, propertyId } = scope;
      if (!tenantId || !propertyId) return [];
      if (directoryLive) {
        const fromDirectory = await wardensFromDirectory(propertyId);
        if (fromDirectory) return fromDirectory;
        if (!enabled) return [];
      }
      const { data: grants, error } = await supabase
        .from("role_assignments")
        .select("user_id, block_id, permissions, employee_id, granted_at")
        .eq("tenant_id", tenantId)
        .eq("property_id", propertyId)
        .eq("role", "WARDEN")
        .eq("is_active", true)
        .is("revoked_at", null)
        .order("granted_at", { ascending: true })
        .limit(200);
      if (error) throw new ComplaintsReadError("staffComplaints.errors.loadWardens", error.message);
      const rows = grants ?? [];
      const userIds = [...new Set(rows.map((r) => r.user_id))];
      const blockIds = [...new Set(rows.map((r) => r.block_id).filter((id): id is string => !!id))];
      const [staff, blocks] = await Promise.all([
        userIds.length > 0
          ? supabase
              .from("property_staff")
              .select("user_id, full_name, designation")
              .eq("tenant_id", tenantId)
              .eq("property_id", propertyId)
              .is("deleted_at", null)
              .in("user_id", userIds)
          : null,
        blockIds.length > 0 ? supabase.from("blocks").select("id, name").in("id", blockIds) : null,
      ]);
      const names = new Map<string, { name: string; designation: string | null }>();
      for (const r of staff && !staff.error ? (staff.data ?? []) : []) {
        if (r.user_id && r.full_name.trim() && !names.has(r.user_id)) {
          names.set(r.user_id, { name: r.full_name.trim(), designation: r.designation || null });
        }
      }
      const blockNames = new Map((blocks && !blocks.error ? (blocks.data ?? []) : []).map((b) => [b.id, b.name]));
      return rows.map((r) => ({
        userId: r.user_id,
        name: names.get(r.user_id)?.name ?? null,
        designation: names.get(r.user_id)?.designation ?? null,
        employeeId: r.employee_id,
        blockId: r.block_id,
        blockName: r.block_id ? (blockNames.get(r.block_id) ?? null) : null,
        takesComplaints: permissionsTakeComplaints(r.permissions),
        grantedAt: r.granted_at,
      }));
    },
  });
}

// ─── One complaint ──────────────────────────────────────────────────────────

/**
 * One complaint of this property (detail, `?complaintId=` deep links), or
 * null when it is not in this property or not visible to the caller. Shows
 * the list's copy while the fresh row loads.
 */
export function useStaffComplaint(scope: ComplaintsScope, complaintId: string | null | undefined) {
  const qc = useQueryClient();
  const isValid = isUuid(complaintId);
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "complaints", "one", isValid ? complaintId : ""),
    enabled: !!scope.propertyId && isValid,
    placeholderData: () => {
      if (!isValid) return undefined;
      for (const [, data] of qc.getQueriesData<InfiniteData<ComplaintsPage>>({ queryKey: listKey(scope) })) {
        for (const page of data?.pages ?? []) {
          const hit = page.rows.find((r) => r.id === complaintId);
          if (hit) return hit;
        }
      }
      return undefined;
    },
    queryFn: async (): Promise<StaffComplaint | null> => {
      if (!scope.propertyId || !isUuid(complaintId)) return null;
      const { data, error } = await supabase
        .from("v_complaints_feed")
        .select(STAFF_COMPLAINT_COLUMNS)
        .eq("property_id", scope.propertyId)
        .eq("id", complaintId)
        .maybeSingle();
      if (error) throw new ComplaintsReadError("staffComplaints.errors.loadOne", error.message);
      return data ? toStaffComplaint(data) : null;
    },
  });
}

/** `reopened_at` is on the table, not the view (web reads it from `complaints`). */
export function useComplaintReopenedAt(scope: ComplaintsScope, complaintId: string | null) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "complaints", "reopened-at", complaintId ?? ""),
    enabled: isUuid(complaintId),
    queryFn: async (): Promise<string | null> => {
      if (!isUuid(complaintId)) return null;
      const { data, error } = await supabase.from("complaints").select("reopened_at").eq("id", complaintId).maybeSingle();
      if (error) throw new ComplaintsReadError("staffComplaints.errors.loadOne", error.message);
      return data?.reopened_at ?? null;
    },
  });
}

/** Bed code of the complaint's bed (null when unreadable). */
export function useComplaintBedCode(scope: ComplaintsScope, bedId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "complaints", "bed", bedId ?? ""),
    enabled: enabled && !!bedId,
    staleTime: 10 * 60_000,
    queryFn: async (): Promise<string | null> => {
      if (!bedId) return null;
      const { data, error } = await supabase.from("beds").select("code").eq("id", bedId).maybeSingle();
      if (error) return null;
      return data?.code?.trim() || null;
    },
  });
}

/**
 * Who resolved it (web useResolvedByLabel): Hostylia support for a super
 * admin, else the profile name when RLS allows (profiles are self-only, so
 * usually only "you"), else null.
 */
export function useResolvedByLabel(scope: ComplaintsScope, complaintId: string | null, resolvedBy: string | null) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "complaints", "resolved-by", resolvedBy ?? ""),
    enabled: !!resolvedBy && !!complaintId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<{ kind: "support" } | { kind: "name"; name: string } | null> => {
      if (!resolvedBy || !complaintId) return null;
      if (await fetchResolvedBySupport(complaintId, resolvedBy)) return { kind: "support" };
      const { data } = await supabase.from("profiles").select("full_name").eq("id", resolvedBy).maybeSingle();
      const name = data?.full_name?.trim();
      return name ? { kind: "name", name } : null;
    },
  });
}

/**
 * Whether the signed-in admin holds the reopen override for this property
 * (web useCanOverrideReopen). Asked only for RESOLVED / CLOSED complaints;
 * fn_admin_reopen_complaint enforces it again.
 */
export function useCanOverrideReopen(
  scope: ComplaintsScope,
  complaint: Pick<StaffComplaint, "tenant_id" | "property_id" | "status"> | null,
  enabled: boolean,
) {
  const isEligible = !!complaint && (complaint.status === "RESOLVED" || complaint.status === "CLOSED");
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "complaints", "reopen-override"),
    enabled: enabled && isEligible,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<boolean> => {
      if (!complaint) return false;
      const { data, error } = await supabase.rpc("can_override_reopen_complaint", {
        _tenant_id: complaint.tenant_id,
        _property_id: complaint.property_id,
      });
      if (error) throw new ComplaintsReadError("staffComplaints.errors.loadOne", error.message);
      return data === true;
    },
  });
}

// ─── Lookups ────────────────────────────────────────────────────────────────

export interface CategoryOption {
  id: string;
  name: string;
}

export function useStaffComplaintCategories(scope: ComplaintsScope, enabled = true) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "complaints", "categories"),
    enabled: enabled && !!scope.propertyId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<CategoryOption[]> => {
      if (!scope.propertyId) return [];
      const { data, error } = await supabase
        .from("complaint_categories")
        .select("id, name")
        .eq("property_id", scope.propertyId)
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("display_order");
      if (error) throw new ComplaintsReadError("staffComplaints.errors.loadCategories", error.message);
      return data ?? [];
    },
  });
}

export function useComplaintBlocks(scope: ComplaintsScope) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "complaints", "blocks"),
    enabled: !!scope.propertyId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<CategoryOption[]> => {
      if (!scope.propertyId) return [];
      const { data, error } = await supabase
        .from("blocks")
        .select("id, name")
        .eq("property_id", scope.propertyId)
        .is("deleted_at", null)
        .order("display_order")
        .order("name");
      if (error) throw new ComplaintsReadError("staffComplaints.errors.loadBlocks", error.message);
      return data ?? [];
    },
  });
}

// ─── Conversation and photos ────────────────────────────────────────────────

export function useStaffComplaintComments(scope: ComplaintsScope, complaintId: string | null, isPolling: boolean) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "complaints", "comments", complaintId ?? ""),
    enabled: isUuid(complaintId),
    refetchInterval: isPolling ? COMMENTS_POLL_MS : false,
    refetchIntervalInBackground: false,
    queryFn: async (): Promise<ComplaintComment[]> => {
      if (!isUuid(complaintId)) return [];
      const { data, error } = await supabase
        .from("v_complaint_comments_feed")
        .select("id, author_user_id, author_role, author_full_name, is_anonymous_author, body, created_at")
        .eq("complaint_id", complaintId)
        .order("created_at", { ascending: true });
      if (error) throw new ComplaintsReadError("staffComplaints.errors.loadComments", error.message);
      const out: ComplaintComment[] = [];
      for (const r of data ?? []) {
        if (!r.id || !r.created_at) continue;
        out.push({
          id: r.id,
          author_user_id: r.author_user_id,
          author_role: r.author_role,
          author_full_name: r.author_full_name,
          is_anonymous_author: r.is_anonymous_author === true,
          body: r.body ?? "",
          created_at: r.created_at,
        });
      }
      return out;
    },
  });
}

/** Photo metadata (web ComplaintPhotoGallery). Storage paths never leave the signing helper. */
export function useStaffComplaintAttachments(scope: ComplaintsScope, complaintId: string | null) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "complaints", "attachments", complaintId ?? ""),
    enabled: isUuid(complaintId),
    queryFn: async (): Promise<ComplaintAttachment[]> => {
      if (!isUuid(complaintId)) return [];
      const { data, error } = await supabase
        .from("documents")
        .select("id, original_filename, mime_type, size_bytes, created_at")
        .eq("owner_type", "COMPLAINT")
        .eq("owner_id", complaintId)
        .is("deleted_at", null)
        .order("created_at", { ascending: true });
      if (error) throw new ComplaintsReadError("staffComplaints.errors.loadPhotos", error.message);
      return data ?? [];
    },
  });
}
