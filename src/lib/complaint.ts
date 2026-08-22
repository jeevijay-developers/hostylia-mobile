/**
 * Mobile complaint hooks. Mirrors web src/lib/complaint.ts.
 * Direct RLS-gated supabase queries — Warden policy allows full property access.
 */
import { useEffect, useId } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

export interface ComplaintRow {
  id: string;
  tenant_id: string;
  property_id: string;
  block_id: string | null;
  room_id: string | null;
  bed_id: string | null;
  student_id: string | null;
  category_id: string | null;
  complaint_number: string;
  title: string;
  description: string;
  priority: string;
  status: string;
  assigned_to: string | null;
  assigned_at: string | null;
  sla_due_at: string;
  sla_breached_at: string | null;
  resolved_at: string | null;
  resolved_by: string | null;
  closed_at: string | null;
  resolution_summary: string | null;
  rating: number | null;
  rating_comment: string | null;
  reopen_until: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}

export interface ComplaintWithRelations extends ComplaintRow {
  students: {
    full_name: string;
    admission_number: string;
    profile_id: string;
    profiles: { avatar_path: string | null } | null;
  } | null;
  rooms: { room_number: string } | null;
  blocks: { name: string } | null;
  complaint_categories: { name: string } | null;
}

export interface ComplaintCommentRow {
  id: string;
  tenant_id: string;
  property_id: string;
  complaint_id: string;
  author_user_id: string;
  body: string;
  created_at: string;
}

export type ComplaintCommentWithAuthor = ComplaintCommentRow & {
  profiles: { full_name: string } | null;
};

export interface CategoryRow {
  id: string;
  name: string;
  property_id: string;
  is_active: boolean;
  display_order: number | null;
}

interface ListOptions {
  propertyId?: string | null;
  studentId?: string | null;
  assignedTo?: string | null;
}

export function useComplaints(opts: ListOptions) {
  const qc = useQueryClient();
  const instanceId = useId();
  const key = ["complaints", opts];

  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      let q = supabase
        .from("complaints")
        .select(
          "id, tenant_id, property_id, block_id, room_id, bed_id, student_id, category_id, complaint_number, title, description, priority, status, assigned_to, assigned_at, sla_due_at, sla_breached_at, resolved_at, resolved_by, closed_at, resolution_summary, rating, rating_comment, reopen_until, created_at, updated_at, students(full_name, admission_number, profile_id, profiles(avatar_path)), rooms(room_number), blocks(name), complaint_categories(name)",
        )
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (opts.studentId) q = q.eq("student_id", opts.studentId);
      if (opts.propertyId) q = q.eq("property_id", opts.propertyId);
      if (opts.assignedTo) q = q.eq("assigned_to", opts.assignedTo);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as ComplaintWithRelations[];
    },
  });

  useEffect(() => {
    const filter = opts.propertyId ? `property_id=eq.${opts.propertyId}` : undefined;
    const channel = supabase
      .channel(`complaints-${opts.propertyId ?? "all"}-${instanceId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "complaints", filter }, () =>
        qc.invalidateQueries({ queryKey: ["complaints"] }),
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [opts.propertyId, qc, instanceId]);

  return query;
}

export function useComplaintCategories(propertyId: string | null | undefined) {
  return useQuery({
    queryKey: ["complaint-categories", propertyId],
    enabled: !!propertyId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("complaint_categories")
        .select("id, name, property_id, is_active, display_order")
        .eq("property_id", propertyId!)
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("display_order");
      if (error) throw error;
      return (data ?? []) as CategoryRow[];
    },
  });
}

export function useComplaintComments(complaintId: string | null) {
  return useQuery({
    queryKey: ["complaint-comments", complaintId],
    enabled: !!complaintId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("complaint_comments")
        .select("id, tenant_id, property_id, complaint_id, author_user_id, body, created_at")
        .eq("complaint_id", complaintId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      const comments = data ?? [];
      const authorIds = Array.from(new Set(comments.map((c) => c.author_user_id)));
      const authorNames = new Map<string, string>();
      if (authorIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", authorIds);
        for (const p of profiles ?? []) authorNames.set(p.id, p.full_name);
      }
      return comments.map((c) => ({
        ...c,
        profiles: authorNames.has(c.author_user_id)
          ? { full_name: authorNames.get(c.author_user_id)! }
          : null,
      })) as ComplaintCommentWithAuthor[];
    },
  });
}

/** SLA display metadata. Never returns brand colors — status tokens only. */
export function slaMeta(c: ComplaintRow): { label: string; tone: "ok" | "warn" | "breach" | "done" } {
  if (["RESOLVED", "CLOSED", "CANCELLED"].includes(c.status)) return { label: "Closed", tone: "done" };
  const dueMs = new Date(c.sla_due_at).getTime() - Date.now();
  if (c.sla_breached_at || dueMs < 0) {
    const mins = Math.round(-dueMs / 60000);
    return { label: `SLA breached ${formatMinutes(mins)} ago`, tone: "breach" };
  }
  const mins = Math.round(dueMs / 60000);
  return { label: `SLA in ${formatMinutes(mins)}`, tone: mins < 60 ? "warn" : "ok" };
}

function formatMinutes(m: number): string {
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h < 24) return rem ? `${h}h ${rem}m` : `${h}h`;
  const d = Math.floor(h / 24);
  const hrem = h % 24;
  return hrem ? `${d}d ${hrem}h` : `${d}d`;
}

export const PENDING_COMPLAINT_STATUSES = ["OPEN", "ASSIGNED", "IN_PROGRESS", "WAITING_FOR_STUDENT", "REOPENED"];

export const WARDEN_STATUS_OPTIONS = [
  "OPEN",
  "ASSIGNED",
  "IN_PROGRESS",
  "WAITING_FOR_STUDENT",
  "RESOLVED",
  "CLOSED",
];
