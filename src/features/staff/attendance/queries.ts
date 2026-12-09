/**
 * Staff attendance reads (web attendance-day.functions.ts: getAttendanceScope,
 * dayStatuses' inputs). Web aggregates these in a server function that reads
 * with the caller's own RLS client; the app makes the same reads with the
 * same JWT and aggregates on the device (model.ts buildDayRows):
 *
 * - scope: is_hostel_admin + can_{view,create,edit,delete}_attendance per
 *   block (SECURITY DEFINER checkers, granted to authenticated; the same
 *   calls web makes). Any failed check throws, so the screen shows an error
 *   with retry instead of an empty roster.
 * - residents: ACTIVE, non-deleted students with their bed-holding stays,
 *   read in 1000-row pages (one property: hundreds of rows at most, the same
 *   population web reads for every roster page).
 * - marks: the day's attendance rows (all sessions; one per student kept).
 * - on leave: APPROVED leave covering the day.
 * - out on a pass: fn_students_on_out_pass, refreshed every 60 s like web
 *   (and by the gate realtime events).
 *
 * Keys: staffKey(tenant, property, domain, …), so a mark / clear / leave
 * decision refreshes every module showing the same domain.
 */
import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

import { staffKey } from "../keys";
import { readAll, TooManyRowsError } from "../shared/read-all";
import { BED_HOLDING } from "../students/model";
import {
  ALL_RIGHTS,
  NO_RIGHTS,
  type AttendanceScope,
  type BlockRights,
  type MarkRow,
  type OutPassInfo,
  type Resident,
  trendPoints,
  type TrendMark,
  type TrendPoint,
} from "./model";

/**
 * Most residents the phone roster loads (it filters, counts and searches the
 * day on the device). Above this the screen hands off to web, which pages
 * the roster server-side; a server-side roster RPC is deferred (MEMORY).
 */
export const ROSTER_DEVICE_LIMIT = 2000;

async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error("Not signed in");
  return id;
}

// ─── Scope ──────────────────────────────────────────────────────────────────

type CheckFn = "can_view_attendance" | "can_create_attendance" | "can_edit_attendance" | "can_delete_attendance";
type CheckArgs = { _user_id: string; _tenant_id: string; _property_id: string; _block_id: string | null };
/**
 * The generated Args type the block as `string`, but the checkers take NULL
 * ("no block": a property-wide grant / a room without a block), as web sends.
 */
type BlockCheckRpc = (
  fn: CheckFn,
  args: CheckArgs,
) => PromiseLike<{ data: boolean | null; error: { message: string } | null }>;

const VERBS = ["view", "create", "edit", "delete"] as const;

export function useAttendanceScope(tenantId: string | null, propertyId: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "attendance", "scope"),
    enabled: !!tenantId && !!propertyId,
    staleTime: 60_000,
    queryFn: async (): Promise<AttendanceScope> => {
      if (!tenantId || !propertyId) throw new Error("scope is required");
      const userId = await currentUserId();
      const base = { _user_id: userId, _tenant_id: tenantId, _property_id: propertyId };
      const admin = await supabase.rpc("is_hostel_admin", base);
      if (admin.error) throw new Error(admin.error.message);
      if (admin.data === true) return { isAdmin: true, unassigned: ALL_RIGHTS, blocks: [] };

      const { data: blockRows, error: blocksError } = await supabase
        .from("blocks")
        .select("id")
        .eq("property_id", propertyId)
        .is("deleted_at", null);
      if (blocksError) throw new Error(blocksError.message);
      const check = supabase.rpc.bind(supabase) as unknown as BlockCheckRpc;
      const rightsFor = async (block: string | null): Promise<BlockRights> => {
        const res = await Promise.all(VERBS.map((v) => check(`can_${v}_attendance`, { ...base, _block_id: block })));
        const failed = res.find((r) => r.error);
        if (failed?.error) throw new Error(failed.error.message);
        return {
          view: res[0]?.data === true,
          create: res[1]?.data === true,
          edit: res[2]?.data === true,
          delete: res[3]?.data === true,
        };
      };
      const ids = (blockRows ?? []).map((b) => b.id);
      const [unassigned, ...perBlock] = await Promise.all([rightsFor(null), ...ids.map((id) => rightsFor(id))]);
      return {
        isAdmin: false,
        unassigned: unassigned ?? NO_RIGHTS,
        blocks: ids.map((id, i) => ({ id, rights: perBlock[i] ?? NO_RIGHTS })),
      };
    },
  });
}

// ─── Residents ──────────────────────────────────────────────────────────────

interface ResidentRecord {
  id: string;
  full_name: string;
  admission_number: string;
  photo_path: string | null;
  allocations: Array<{
    status: string;
    deleted_at: string | null;
    room_id: string | null;
    block_id: string | null;
    floor_id: string | null;
    rooms: { room_number: string } | null;
    beds: { code: string } | null;
    blocks: { name: string } | null;
    floors: { name: string } | null;
  }> | null;
}

/** The current stay: the ACTIVE allocation, else any other bed-holding one (web stayOf). */
function toResident(r: ResidentRecord): Resident {
  const live = (r.allocations ?? []).filter((a) => !a.deleted_at && BED_HOLDING.includes(a.status));
  const stay = live.find((a) => a.status === "ACTIVE") ?? live[0] ?? null;
  return {
    id: r.id,
    fullName: r.full_name,
    admissionNumber: r.admission_number,
    photoPath: r.photo_path,
    stay: stay
      ? {
          roomId: stay.room_id,
          floorId: stay.floor_id,
          blockId: stay.block_id,
          room: stay.rooms?.room_number ?? null,
          bed: stay.beds?.code ?? null,
          block: stay.blocks?.name ?? null,
          floor: stay.floors?.name ?? null,
        }
      : null,
  };
}

export function useAttendanceResidents(tenantId: string | null, propertyId: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "students", "attendance-roster"),
    enabled: !!propertyId,
    staleTime: 60_000,
    // A roster above the device limit will not shrink on retry.
    retry: (failures, error) => !(error instanceof TooManyRowsError) && failures < 1,
    queryFn: async (): Promise<Resident[]> => {
      if (!propertyId) return [];
      const rows = await readAll((from, to, withCount) =>
        supabase
          .from("students")
          .select(
            "id, full_name, admission_number, photo_path, allocations(status, deleted_at, room_id, block_id, floor_id, rooms(room_number), beds(code), blocks(name), floors(name))",
            withCount ? { count: "exact" } : undefined,
          )
          .eq("property_id", propertyId)
          .eq("status", "ACTIVE")
          .is("deleted_at", null)
          .in("allocations.status", [...BED_HOLDING])
          .is("allocations.deleted_at", null)
          .order("full_name")
          .order("id")
          .range(from, to),
        { limit: ROSTER_DEVICE_LIMIT },
      );
      return (rows as unknown as ResidentRecord[]).map(toResident);
    },
  });
}

// ─── Marks ──────────────────────────────────────────────────────────────────

export function useAttendanceMarks(tenantId: string | null, propertyId: string | null, date: string, enabled = true) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "attendance", "marks", date),
    enabled: enabled && !!propertyId,
    staleTime: 15_000,
    queryFn: async (): Promise<MarkRow[]> => {
      if (!propertyId) return [];
      const rows = await readAll((from, to, withCount) =>
        supabase
          .from("attendance")
          .select("id, block_id, student_id, session, status, marked_at, notes", withCount ? { count: "exact" } : undefined)
          .eq("property_id", propertyId)
          .eq("attendance_date", date)
          .order("id")
          .range(from, to),
      );
      return rows as unknown as MarkRow[];
    },
  });
}

// ─── Leave and out-pass locks ───────────────────────────────────────────────

/**
 * Students with APPROVED leave covering `date` (RLS: can_view_attendance).
 * Throws on error: the roster then locks every row instead of risking a mark
 * over leave (the DB guard would reject the whole batch).
 */
export function useStudentsOnLeave(tenantId: string | null, propertyId: string | null, date: string, enabled = true) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "leave", "on-leave", date),
    enabled: enabled && !!propertyId,
    staleTime: 30_000,
    queryFn: async (): Promise<Set<string>> => {
      if (!propertyId) return new Set();
      const { data, error } = await supabase
        .from("leave_requests")
        .select("student_id")
        .eq("property_id", propertyId)
        .eq("status", "APPROVED")
        .lte("start_date", date)
        .gte("end_date", date);
      if (error) throw new Error(error.message);
      return new Set((data ?? []).map((r) => r.student_id));
    },
  });
}

/** Students out on a gate pass on `date`, with when they left and are due back. Throws on error (rows lock). */
export function useStudentsOnOutPass(tenantId: string | null, propertyId: string | null, date: string, enabled = true) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "out-pass", date),
    enabled: enabled && !!propertyId,
    staleTime: 30_000,
    // Departures and returns happen at the gate while the roster is open (web: 60 s).
    refetchInterval: 60_000,
    queryFn: async (): Promise<Map<string, OutPassInfo>> => {
      if (!propertyId) return new Map();
      const { data, error } = await supabase.rpc("fn_students_on_out_pass", { p_property_id: propertyId, p_date: date });
      if (error) throw new Error(error.message);
      return new Map(
        (data ?? []).map((r) => [
          r.student_id,
          { outAt: r.out_at, expectedInAt: r.expected_in_at, isOverdue: r.is_overdue, passNumber: r.pass_number, tz: r.tz },
        ]),
      );
    },
  });
}

// ─── Trend ──────────────────────────────────────────────────────────────────

/**
 * A window's marks per day (web getAttendanceWindow: the same RLS read of
 * `attendance` with the caller's JWT, aggregated on the device). Only the
 * columns the tally needs; refuses above TREND_ROW_LIMIT rows (a very large
 * property opens the trend on web).
 */
export const TREND_ROW_LIMIT = 40_000;

export function useAttendanceTrend(
  tenantId: string | null,
  propertyId: string | null,
  from: string,
  to: string,
  enabled = true,
) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "attendance", "trend", from, to),
    enabled: enabled && !!propertyId && from <= to,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    queryFn: async (): Promise<TrendPoint[]> => {
      if (!propertyId) return [];
      const rows = await readAll(
        (start, end, withCount) =>
          supabase
            .from("attendance")
            .select("student_id, attendance_date, session, status, marked_at", withCount ? { count: "exact" } : undefined)
            .eq("property_id", propertyId)
            .gte("attendance_date", from)
            .lte("attendance_date", to)
            .order("id")
            .range(start, end),
        { limit: TREND_ROW_LIMIT },
      );
      return trendPoints(rows as unknown as TrendMark[], from, to);
    },
  });
}
