/**
 * Parent domain — linked children and their permission flags. The selected
 * child, the parent scope and child-switch cache rules live in
 * src/features/parent/scope.tsx (`useParentScope`, `ParentScopeGate`).
 * Mirrors web's src/lib/parent.ts but adapted for React Native / Expo Router.
 * No service-role key here — all queries use the authenticated user's JWT.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

// ─── Types ────────────────────────────────────────────────────────────────────

/** One linked child + the link's permission flags. Mirrors web src/lib/parent.ts. */
export interface ParentChild {
  guardian_id: string;
  student_id: string;
  student_name: string;
  tenant_id: string;
  property_id: string;
  property_name: string;
  /** Empty when the hostel turned "view child profile" off for this link. */
  status: string;
  can_view_attendance: boolean;
  can_view_complaints: boolean;
  can_view_gate_events: boolean;
  /** Legacy flag: parent gate-pass approval was removed on 2026-11-27 (kept for parity only). */
  can_approve_gate_pass: boolean;
  can_pay_fees: boolean;
  can_view_child_profile: boolean;
  can_view_finance: boolean;
  can_view_notices: boolean;
  can_view_room_allocation: boolean;
  can_view_documents: boolean;
  can_create_complaints: boolean;
  can_edit_own_complaints: boolean;
  is_primary: boolean;
  bed_code: string | null;
  floor_name: string | null;
  block_name: string | null;
  allocation_status: string | null;
  admission_number: string;
  /** students.photo_path in the private `avatars` bucket — sign with useAvatarUrl. */
  photo_path: string | null;
  /** Non-null only when can_view_room_allocation is on (rooms parent read RLS). */
  room_number: string | null;
}

// ─── Data fetching ─────────────────────────────────────────────────────────────

const OPEN_ALLOCATION_STATUSES = [
  "ACTIVE",
  "PENDING_AGREEMENT",
  "PENDING_PAYMENT",
  "NOTICE_GIVEN",
];

/**
 * The caller's linked children, in three RLS-respecting steps (same as web):
 * 1. `fn_parent_linked_children()` (SECURITY DEFINER) lists the caller's own
 *    active links where the link and the guardian both have portal access on
 *    (`portal_access_enabled`, `unlinked_at is null`) — independent of
 *    "view child profile", so such a child still appears.
 * 2. The `student_guardians` rows (permission flags).
 * 3. Student details under `students parent read` (requires the profile flag,
 *    so they stay empty for a child whose profile view is off).
 * Errors are thrown, so the frame shows "Couldn't load" rather than "no children".
 */
async function fetchLinkedChildren(): Promise<ParentChild[]> {
  const { data: rows, error: listError } = await supabase.rpc("fn_parent_linked_children");
  if (listError) throw new Error(listError.message);
  if (!rows || rows.length === 0) return [];

  const { data: links, error: linksError } = await supabase
    .from("student_guardians")
    .select(
      `id, is_primary,
       can_view_attendance, can_view_complaints, can_view_gate_events, can_approve_gate_pass, can_pay_fees,
       can_view_child_profile, can_view_finance, can_view_notices, can_view_room_allocation,
       can_view_documents, can_create_complaints, can_edit_own_complaints`,
    )
    .in(
      "id",
      rows.map((r) => r.link_id),
    );
  if (linksError) throw new Error(linksError.message);
  const linkById = new Map((links ?? []).map((l) => [l.id, l]));

  const { data: students, error: studentsError } = await supabase
    .from("students")
    .select(
      `id, status, admission_number, photo_path,
       allocations(status, deleted_at, beds(code, floors(name), blocks(name), rooms(room_number)))`,
    )
    .in("id", [...new Set(rows.map((r) => r.student_id))]);
  if (studentsError) throw new Error(studentsError.message);
  const studentById = new Map((students ?? []).map((st) => [st.id, st]));

  return rows.flatMap((row): ParentChild[] => {
    const link = linkById.get(row.link_id);
    if (!link) return [];
    const student = studentById.get(row.student_id);
    const alloc = (student?.allocations ?? []).find(
      (a) => a.deleted_at === null && OPEN_ALLOCATION_STATUSES.includes(a.status),
    );
    return [
      {
        guardian_id: row.guardian_id,
        student_id: row.student_id,
        student_name: row.student_name,
        tenant_id: row.tenant_id,
        property_id: row.property_id,
        property_name: row.property_name ?? "",
        status: student?.status ?? "",
        can_view_attendance: link.can_view_attendance,
        can_view_complaints: link.can_view_complaints,
        can_view_gate_events: link.can_view_gate_events,
        can_approve_gate_pass: link.can_approve_gate_pass,
        can_pay_fees: link.can_pay_fees,
        can_view_child_profile: link.can_view_child_profile,
        can_view_finance: link.can_view_finance,
        can_view_notices: link.can_view_notices,
        can_view_room_allocation: link.can_view_room_allocation,
        can_view_documents: link.can_view_documents,
        can_create_complaints: link.can_create_complaints,
        can_edit_own_complaints: link.can_edit_own_complaints,
        is_primary: link.is_primary,
        bed_code: alloc?.beds?.code ?? null,
        floor_name: alloc?.beds?.floors?.name ?? null,
        block_name: alloc?.beds?.blocks?.name ?? null,
        allocation_status: alloc?.status ?? null,
        admission_number: student?.admission_number ?? "",
        photo_path: student?.photo_path ?? null,
        room_number: alloc?.beds?.rooms?.room_number ?? null,
      },
    ];
  });
}

export function useLinkedChildren(userId: string | null) {
  return useQuery({
    queryKey: ["parent-children", userId],
    enabled: !!userId,
    queryFn: fetchLinkedChildren,
    staleTime: 60_000,
  });
}
