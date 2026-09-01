/**
 * Mobile data hooks for operations: attendance, gate passes, gate events,
 * visitors, mess menus, and students. Mirrors web src/lib/ops.ts — no server
 * functions; direct RLS-gated supabase queries that Warden policy allows.
 */
import { useEffect, useId } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

// --- Types (inferred from select shapes) ---

export interface AttendanceRow {
  id: string;
  student_id: string;
  property_id: string;
  attendance_date: string;
  session: string;
  status: string;
  notes: string | null;
  marked_at: string;
  marked_by: string | null;
}

export interface StudentInProperty {
  id: string;
  full_name: string;
  admission_number: string;
  photo_path: string | null;
  status: string;
  academic_institute: string | null;
  course_name: string | null;
  academic_year: string | null;
  allocations: Array<{
    status: string;
    room_id: string | null;
    block_id: string | null;
    beds: { code: string } | null;
    rooms: { room_number: string } | null;
    blocks: { name: string } | null;
  }>;
}

export interface GatePassRow {
  id: string;
  pass_number: string;
  student_id: string;
  property_id: string;
  tenant_id: string;
  reason: string;
  destination: string | null;
  out_at: string;
  expected_in_at: string;
  actual_out_at: string | null;
  actual_in_at: string | null;
  status: string;
  requires_parent_approval: boolean;
  parent_approved_at: string | null;
  parent_approved_by: string | null;
  warden_approved_at: string | null;
  warden_approved_by: string | null;
  qr_token_hash: string | null;
  qr_expires_at: string | null;
  block_id: string | null;
  decision_reason: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface GatePassWithStudent extends GatePassRow {
  students?: { full_name?: string; allocations?: Array<{ status: string; rooms?: { room_number: string } | null }> } | null;
}

export interface GateEventRow {
  id: string;
  property_id: string;
  student_id: string | null;
  visitor_id: string | null;
  gate_pass_id: string | null;
  direction: string;
  method: string;
  event_at: string;
  is_late: boolean | null;
  students?: { full_name?: string; allocations?: Array<{ status: string; rooms?: { room_number: string } | null }> } | null;
  visitors?: {
    name?: string;
    phone?: string;
    students?: { full_name?: string; allocations?: Array<{ status: string; rooms?: { room_number: string } | null }> } | null;
  } | null;
}

export interface VisitorRow {
  id: string;
  tenant_id: string;
  property_id: string;
  host_student_id: string | null;
  name: string;
  phone: string;
  purpose: string;
  status: string;
  expected_at: string | null;
  checked_in_at: string | null;
  checked_out_at: string | null;
  created_at: string;
  deleted_at: string | null;
  students?: { full_name?: string; allocations?: Array<{ status: string; rooms?: { room_number: string } | null }> } | null;
}

export interface MessMenuRow {
  id: string;
  tenant_id: string;
  property_id: string;
  menu_date: string;
  meal: string;
  title: string | null;
  serve_time: string | null;
  status: string;
  published_at: string | null;
  mess_menu_items: MessMenuItemRow[];
  mess_headcounts: MessHeadcountRow[];
}

export interface MessMenuItemRow {
  id: string;
  item_name: string;
  display_order: number;
}

export interface MessHeadcountRow {
  id: string;
  expected_count: number;
  actual_count: number | null;
  recorded_at: string | null;
}

// --- Hooks ---

export function useAttendance(propertyId: string | null, date: string) {
  return useQuery({
    queryKey: ["attendance", propertyId, date],
    enabled: !!propertyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("attendance")
        .select("id, student_id, property_id, attendance_date, session, status, notes, marked_at, marked_by")
        .eq("property_id", propertyId!)
        .eq("attendance_date", date);
      if (error) throw error;
      return (data ?? []) as AttendanceRow[];
    },
  });
}

export function useStudentsInProperty(propertyId: string | null) {
  return useQuery({
    queryKey: ["students-in-property", propertyId],
    enabled: !!propertyId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("students")
        .select(
          "id, full_name, admission_number, photo_path, status, academic_institute, course_name, academic_year, allocations(status, room_id, block_id, beds(code), rooms(room_number), blocks(name))",
        )
        .eq("property_id", propertyId!)
        .eq("status", "ACTIVE")
        .is("deleted_at", null)
        .order("full_name");
      if (error) throw error;
      return (data ?? []) as unknown as StudentInProperty[];
    },
  });
}

export function useGatePasses(propertyId: string | null, statuses?: string[]) {
  const qc = useQueryClient();
  const instanceId = useId();
  const q = useQuery({
    queryKey: ["gate-passes", propertyId, statuses?.join(",") ?? ""],
    enabled: !!propertyId,
    queryFn: async () => {
      let query = supabase
        .from("gate_passes")
        .select("*, students(full_name, allocations(status, rooms(room_number)))")
        .eq("property_id", propertyId!)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(100);
      if (statuses?.length) query = query.in("status", statuses);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as unknown as GatePassWithStudent[];
    },
  });

  useEffect(() => {
    if (!propertyId) return;
    const ch = supabase
      .channel(`gp-${propertyId}-${instanceId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "gate_passes", filter: `property_id=eq.${propertyId}` },
        () => qc.invalidateQueries({ queryKey: ["gate-passes"] }),
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [propertyId, qc, instanceId]);

  return q;
}

export function useGateEventsFeed(propertyId: string | null) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["gate-events", propertyId],
    enabled: !!propertyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gate_events")
        .select("*, students(full_name, allocations(status, rooms(room_number))), visitors(name, phone, students(full_name, allocations(status, rooms(room_number))))")
        .eq("property_id", propertyId!)
        .order("event_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as unknown as GateEventRow[];
    },
  });

  useEffect(() => {
    if (!propertyId) return;
    const ch = supabase
      .channel(`ge-${propertyId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "gate_events", filter: `property_id=eq.${propertyId}` },
        () => qc.invalidateQueries({ queryKey: ["gate-events"] }),
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [propertyId, qc]);

  return q;
}

export function useVisitors(propertyId: string | null) {
  return useQuery({
    queryKey: ["visitors", propertyId],
    enabled: !!propertyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("visitors")
        .select("*, students(full_name, allocations(status, rooms(room_number)))")
        .eq("property_id", propertyId!)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return (data ?? []) as unknown as VisitorRow[];
    },
  });
}

export function useMessMenusForDate(propertyId: string | null, date: string) {
  return useQuery({
    queryKey: ["mess-menus", propertyId, date],
    enabled: !!propertyId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("mess_menus")
        .select(
          "id, tenant_id, property_id, menu_date, meal, title, serve_time, status, published_at, mess_menu_items(id, item_name, display_order), mess_headcounts(id, expected_count, actual_count, recorded_at)",
        )
        .eq("property_id", propertyId!)
        .eq("menu_date", date)
        .order("meal");
      if (error) throw error;
      return (data ?? []) as unknown as MessMenuRow[];
    },
  });
}
