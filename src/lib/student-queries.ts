/**
 * Shared TanStack Query hooks for the Student portal.
 * Mirrors the patterns from the web's src/lib/complaint.ts and src/lib/kyc.ts.
 * All reads go through the RLS-authed client — no service-role key.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

const OPEN_ALLOCATION_STATUSES = [
  "PENDING_AGREEMENT",
  "PENDING_PAYMENT",
  "ACTIVE",
  "NOTICE_GIVEN",
  "MOVE_OUT_INSPECTION",
] as const;

/** Student row enriched with current allocation and bed path. */
export interface StudentSelf {
  id: string;
  tenant_id: string;
  property_id: string;
  full_name: string;
  phone: string | null;
  email: string | null;
  admission_number: string;
  status: string;
  is_minor: boolean;
  gender: string | null;
  date_of_birth: string | null;
  academic_institute: string | null;
  course_name: string | null;
  academic_year: string | null;
  photo_path: string | null;
  property_name: string | null;
  allocation: {
    id: string;
    bed_id: string | null;
    room_id: string | null;
    block_id: string | null;
    status: string;
    beds: {
      code: string;
      rooms: { room_number: string } | null;
      floors: { name: string; floor_number: number } | null;
      blocks: { name: string } | null;
    } | null;
  } | null;
}

/**
 * Fetches the current user's student record + active allocation.
 * Query key is ["student-self"] — same as the web's useStudentSelf in complaint.ts.
 */
export function useStudentSelf() {
  return useQuery<StudentSelf | null>({
    queryKey: ["student-self"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return null;
      const { data: s } = await supabase
        .from("students")
        .select(
          "id, tenant_id, property_id, full_name, phone, email, admission_number, status, is_minor, gender, date_of_birth, academic_institute, course_name, academic_year, photo_path, properties(name)",
        )
        .eq("profile_id", u.user.id)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!s) return null;

      const { data: alloc } = await supabase
        .from("allocations")
        .select(
          "id, bed_id, room_id, block_id, status, beds(code, rooms(room_number), floors(name, floor_number), blocks(name))",
        )
        .eq("student_id", s.id)
        .is("deleted_at", null)
        .in("status", OPEN_ALLOCATION_STATUSES)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const row = s as typeof s & {
        properties?: { name?: string } | null;
        photo_path?: string | null;
      };
      const { properties: _properties, ...studentFields } = row;

      let photoPath = row.photo_path ?? null;
      if (!photoPath) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("avatar_path")
          .eq("id", u.user.id)
          .maybeSingle();
        photoPath = profile?.avatar_path ?? null;
      }

      return {
        ...(studentFields as unknown as Omit<StudentSelf, "allocation" | "property_name" | "photo_path">),
        photo_path: photoPath,
        property_name: row.properties?.name ?? null,
        allocation: (alloc as StudentSelf["allocation"]) ?? null,
      };
    },
  });
}

/**
 * Returns whether the student has uploaded at least one document.
 * Mirrors the web's useKycComplete in src/lib/kyc.ts.
 */
export function useKycComplete(studentId: string | null | undefined) {
  const q = useQuery({
    queryKey: ["kyc-complete", studentId],
    enabled: !!studentId,
    staleTime: 2 * 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("documents")
        .select("id")
        .eq("owner_type", "STUDENT")
        .eq("owner_id", studentId!)
        .is("deleted_at", null)
        .limit(1);
      return (data ?? []).length > 0;
    },
  });
  return { complete: q.data ?? false, isLoading: q.isLoading };
}

/**
 * Today's PUBLISHED mess menus for a property.
 * Shared key used by both home-screen summary and the full Mess tab.
 */
export function useMessMenusToday(propertyId: string | null | undefined) {
  const today = new Date().toISOString().slice(0, 10);
  return useQuery({
    queryKey: ["student-mess-menus", propertyId, today],
    enabled: !!propertyId,
    queryFn: async () => {
      const { data } = await supabase
        .from("mess_menus")
        .select("id, meal, title, status, mess_menu_items(item_name, display_order)")
        .eq("property_id", propertyId!)
        .eq("menu_date", today)
        .eq("status", "PUBLISHED")
        .order("meal");
      return data ?? [];
    },
  });
}

/** Latest 20 gate passes for a student. Shared by home summary and Gate Pass tab. */
export function useMyPasses(studentId: string | null | undefined) {
  return useQuery({
    queryKey: ["my-passes", studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data } = await supabase
        .from("gate_passes")
        .select(
          "id, pass_number, status, reason, destination, out_at, expected_in_at, created_at, qr_token_hash",
        )
        .eq("student_id", studentId!)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(20);
      return data ?? [];
    },
  });
}

/** Complaint categories for a property — used by ComplaintForm. */
export function useComplaintCategories(propertyId: string | null | undefined) {
  return useQuery({
    queryKey: ["complaint-categories", propertyId],
    enabled: !!propertyId,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("complaint_categories")
        .select("id, name, display_order")
        .eq("property_id", propertyId!)
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("display_order");
      return data ?? [];
    },
  });
}

/** Student's own complaints. */
export function useMyComplaints(studentId: string | null | undefined, propertyId: string | null | undefined) {
  return useQuery({
    queryKey: ["complaints", { studentId, propertyId }],
    enabled: !!studentId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("complaints")
        .select(
          "id, complaint_number, title, description, status, priority, created_at, updated_at, complaint_categories(name)",
        )
        .eq("student_id", studentId!)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Comments on a single complaint. */
export function useComplaintComments(complaintId: string | null | undefined) {
  return useQuery({
    queryKey: ["complaint-comments", complaintId],
    enabled: !!complaintId,
    queryFn: async () => {
      const { data: comments, error } = await supabase
        .from("complaint_comments")
        .select("id, body, author_user_id, created_at")
        .eq("complaint_id", complaintId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      const rows = comments ?? [];

      const authorIds = [...new Set(rows.map((c) => c.author_user_id))];
      const nameMap = new Map<string, string>();
      if (authorIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, full_name")
          .in("id", authorIds);
        for (const p of profiles ?? []) nameMap.set(p.id, p.full_name);
      }

      return rows.map((c) => ({
        ...c,
        authorName: nameMap.get(c.author_user_id) ?? "—",
      }));
    },
  });
}

/** Invoices for a student. Shared by home summary and Fees tab. */
export function useStudentInvoices(studentId: string | null | undefined) {
  return useQuery({
    queryKey: ["student-invoices", studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoices")
        .select(
          "id, invoice_number, issue_date, due_date, status, total_paise, paid_paise, balance_paise, currency",
        )
        .eq("student_id", studentId!)
        .is("deleted_at", null)
        .order("issue_date", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Mess feedback submitted by this student (to disable duplicate submissions). */
export function useMyMessFeedback(studentId: string | null | undefined) {
  return useQuery({
    queryKey: ["my-mess-feedback", studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data } = await supabase
        .from("mess_feedback")
        .select("mess_menu_id, rating")
        .eq("student_id", studentId!);
      return new Map((data ?? []).map((f) => [f.mess_menu_id, f.rating]));
    },
  });
}

/** Notices for a property, newest first. Home uses a small limit; list uses more. */
export function usePropertyNotices(
  propertyId: string | null | undefined,
  options?: { limit?: number },
) {
  const limit = options?.limit ?? 5;
  return useQuery({
    queryKey: ["property-notices", propertyId, limit],
    enabled: !!propertyId,
    queryFn: async () => {
      let q = supabase
        .from("notices")
        .select("id, title, body, created_at")
        .eq("property_id", propertyId!)
        .eq("status", "PUBLISHED")
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (limit > 0) {
        q = q.limit(limit);
      }
      const { data } = await q;
      return data ?? [];
    },
  });
}

/** Single published notice by id (detail screen). */
export function usePropertyNotice(noticeId: string | null | undefined) {
  return useQuery({
    queryKey: ["property-notice", noticeId],
    enabled: !!noticeId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notices")
        .select("id, title, body, created_at")
        .eq("id", noticeId!)
        .eq("status", "PUBLISHED")
        .is("deleted_at", null)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

// ---------------------------------------------------------------------------
// Finance helpers (mirrors web's src/lib/finance.ts)
// ---------------------------------------------------------------------------

/** Formats paise integer to a human-readable INR string using en-IN locale. */
export function formatInr(paise: number | null | undefined): string {
  const n = typeof paise === "number" ? paise : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(n / 100);
}

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------

export function getGreeting(hour: number): string {
  if (hour >= 5 && hour < 12) return "Good Morning";
  if (hour >= 12 && hour < 17) return "Good Afternoon";
  if (hour >= 17 && hour < 21) return "Good Evening";
  return "Good Night";
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const INVOICE_STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  ISSUED: "Issued",
  PARTIALLY_PAID: "Part Paid",
  PAID: "Paid",
  OVERDUE: "Overdue",
  VOID: "Void",
  PARTIALLY_REFUNDED: "Part Refunded",
  REFUNDED: "Refunded",
};
