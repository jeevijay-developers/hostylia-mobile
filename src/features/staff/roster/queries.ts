/**
 * Staff roster reads (web src/lib/property-staff.ts), plain RLS reads with
 * the staff member's session: a warden of the property reads
 * `property_staff` (live rows) and `property_staff_attendance`
 * (warden_can_read_property); a Hostel Admin reads both (is_hostel_admin).
 *
 * - summary: every live roster row (≤ 1000) + today's marks → KPIs, role
 *   counts, today's leave ids (the status filter needs them);
 * - directory: filtered (designation, status incl. today's leave), searched
 *   (name, email, phone digits) and sorted by name in the database, paged;
 * - blocks (names for "Block / work area");
 * - one person's marks for a month (chunked by 1000, as web) and the
 *   property's current and upcoming leave.
 *
 * Keys: `staffKey(t, p, "staff-roster", …)`. property_staff is not in the
 * realtime publication: reads refresh on focus, pull and when stale.
 */
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

import { staffKey } from "../keys";
import {
  asAttendanceStatus,
  asDesignation,
  asStaffStatus,
  mergeLeaveRanges,
  rosterSearchTerm,
  STAFF_PAGE_SIZE,
  type RosterStaff,
  type StaffAttendanceStatus,
  type StaffDesignationFilter,
  type StaffLeaveRange,
  type StaffStatusFilter,
  type StaffSummary,
} from "./model";

export interface RosterScope {
  tenantId: string | null;
  propertyId: string | null;
}

export class RosterReadError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "RosterReadError";
    this.key = key;
  }
}

export function rosterErrorKey(error: unknown, fallback: string): string {
  return error instanceof RosterReadError ? error.key : fallback;
}

const ROSTER_COLUMNS =
  "id, user_id, full_name, phone, email, designation, block_id, work_area, shift_name, shift_start, shift_end, status, joined_on, notes";

/** PostgREST's default max_rows: larger attendance reads page in chunks of this size. */
const ATTENDANCE_CHUNK = 1000;

type RosterRow = {
  id: string;
  user_id: string | null;
  full_name: string;
  phone: string | null;
  email: string | null;
  designation: string;
  block_id: string | null;
  work_area: string | null;
  shift_name: string | null;
  shift_start: string | null;
  shift_end: string | null;
  status: string;
  joined_on: string | null;
  notes: string | null;
};

function toRoster(r: RosterRow): RosterStaff {
  return { ...r, designation: asDesignation(r.designation), status: asStaffStatus(r.status) };
}

export function useStaffSummary(scope: RosterScope, today: string, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "staff-roster", "summary", today),
    enabled: enabled && !!scope.propertyId,
    staleTime: 60_000,
    queryFn: async (): Promise<StaffSummary> => {
      const propertyId = scope.propertyId;
      if (!propertyId) throw new RosterReadError("staffRoster.errors.summary");
      const [staffRes, attRes] = await Promise.all([
        supabase
          .from("property_staff")
          .select(ROSTER_COLUMNS)
          .eq("property_id", propertyId)
          .is("deleted_at", null)
          .order("full_name", { ascending: true })
          .limit(1000),
        supabase
          .from("property_staff_attendance")
          .select("staff_id, status")
          .eq("property_id", propertyId)
          .eq("attendance_date", today)
          .limit(1000),
      ]);
      if (staffRes.error || attRes.error) {
        throw new RosterReadError("staffRoster.errors.summary", (staffRes.error ?? attRes.error)?.message);
      }
      const staff = (staffRes.data ?? []).map(toRoster);
      const live = new Set(staff.map((s) => s.id));
      const marks = new Map<string, StaffAttendanceStatus>();
      for (const a of attRes.data ?? []) {
        const status = asAttendanceStatus(a.status);
        if (status && live.has(a.staff_id)) marks.set(a.staff_id, status);
      }
      return { staff, today: marks };
    },
  });
}

export interface RosterFilters {
  designation: StaffDesignationFilter;
  status: StaffStatusFilter;
}

interface DirectoryPage {
  rows: RosterStaff[];
  total: number;
  nextOffset: number | undefined;
}

/**
 * One page of the directory (web useStaffDirectory, sorted by name). `leaveToday`
 * = ids with an On leave mark today so Active / On leave match
 * effectiveStaffStatus; `null` while still unknown (the query waits).
 */
export function useStaffDirectory(
  scope: RosterScope,
  filters: RosterFilters,
  search: string,
  leaveToday: readonly string[] | null,
) {
  const term = rosterSearchTerm(search);
  const leaveIds = leaveToday ?? [];
  const leaveKey = filters.status === "ACTIVE" || filters.status === "ON_LEAVE" ? leaveIds.join(",") : "";
  return useInfiniteQuery({
    queryKey: [...staffKey(scope.tenantId, scope.propertyId, "staff-roster", "directory"), filters, term, leaveKey],
    enabled: !!scope.propertyId && leaveToday !== null,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    getNextPageParam: (last: DirectoryPage) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<DirectoryPage> => {
      const propertyId = scope.propertyId;
      if (!propertyId) throw new RosterReadError("staffRoster.errors.directory");
      let query = supabase
        .from("property_staff")
        .select(ROSTER_COLUMNS, { count: "exact" })
        .eq("property_id", propertyId)
        .is("deleted_at", null)
        .order("full_name", { ascending: true })
        .order("id")
        .range(pageParam, pageParam + STAFF_PAGE_SIZE - 1);
      if (filters.designation !== "ALL") query = query.eq("designation", filters.designation);
      const onLeaveIds = `(${leaveIds.join(",")})`;
      if (filters.status === "INACTIVE") {
        query = query.eq("status", "INACTIVE");
      } else if (filters.status === "ACTIVE") {
        query = query.eq("status", "ACTIVE");
        if (leaveIds.length > 0) query = query.not("id", "in", onLeaveIds);
      } else if (filters.status === "ON_LEAVE") {
        query =
          leaveIds.length > 0
            ? query.or(`status.eq.ON_LEAVE,and(status.eq.ACTIVE,id.in.${onLeaveIds})`)
            : query.eq("status", "ON_LEAVE");
      }
      if (term) {
        const digits = term.replace(/\D/g, "");
        query = query.or(
          [`full_name.ilike.%${term}%`, `email.ilike.%${term}%`, ...(digits.length >= 3 ? [`phone.ilike.%${digits}%`] : [])].join(","),
        );
      }
      const { data, error, count } = await query;
      if (error) throw new RosterReadError("staffRoster.errors.directory", error.message);
      const rows = (data ?? []).map(toRoster);
      const total = count ?? rows.length;
      const next = pageParam + rows.length;
      return { rows, total, nextOffset: rows.length === STAFF_PAGE_SIZE && next < total ? next : undefined };
    },
  });
}

export function useStaffBlocks(scope: RosterScope) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "staff-roster", "blocks"),
    enabled: !!scope.propertyId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<Map<string, string>> => {
      if (!scope.propertyId) return new Map();
      const { data, error } = await supabase
        .from("blocks")
        .select("id, name")
        .eq("property_id", scope.propertyId)
        .is("deleted_at", null)
        .order("name");
      if (error) throw new RosterReadError("staffRoster.errors.blocks", error.message);
      return new Map((data ?? []).map((b) => [b.id, b.name]));
    },
  });
}

export interface StaffDayMark {
  date: string;
  status: StaffAttendanceStatus;
  note: string | null;
}

/** One person's marks between two dates (web useStaffMemberAttendance), paged by 1000. */
export function useStaffMemberAttendance(scope: RosterScope, staffId: string | null, from: string, to: string) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "staff-roster", "member-attendance", staffId, from, to),
    enabled: !!staffId && !!scope.propertyId && from <= to,
    queryFn: async (): Promise<StaffDayMark[]> => {
      const propertyId = scope.propertyId;
      if (!propertyId || !staffId) return [];
      const out: StaffDayMark[] = [];
      for (let offset = 0; ; offset += ATTENDANCE_CHUNK) {
        const { data, error } = await supabase
          .from("property_staff_attendance")
          .select("attendance_date, status, note")
          .eq("property_id", propertyId)
          .eq("staff_id", staffId)
          .gte("attendance_date", from)
          .lte("attendance_date", to)
          .order("attendance_date", { ascending: true })
          .order("id", { ascending: true })
          .range(offset, offset + ATTENDANCE_CHUNK - 1);
        if (error) throw new RosterReadError("staffRoster.errors.attendance", error.message);
        const rows = data ?? [];
        for (const r of rows) {
          const status = asAttendanceStatus(r.status);
          if (status) out.push({ date: r.attendance_date, status, note: r.note });
        }
        if (rows.length < ATTENDANCE_CHUNK) break;
      }
      return out;
    },
  });
}

/** Current and upcoming leave of the property (web useStaffLeaves): ON_LEAVE marks from today on, merged. */
export function useStaffLeaves(scope: RosterScope, today: string, enabled: boolean) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "staff-roster", "leaves", today),
    enabled: enabled && !!scope.propertyId,
    queryFn: async (): Promise<StaffLeaveRange[]> => {
      if (!scope.propertyId) return [];
      const { data, error } = await supabase
        .from("property_staff_attendance")
        .select("staff_id, attendance_date, note")
        .eq("property_id", scope.propertyId)
        .eq("status", "ON_LEAVE")
        .gte("attendance_date", today)
        .order("staff_id")
        .order("attendance_date")
        .limit(1000);
      if (error) throw new RosterReadError("staffRoster.errors.leave", error.message);
      return mergeLeaveRanges(data ?? []);
    },
  });
}
