/**
 * Parent domain — linked children, permission flags, shared context, utilities.
 * Mirrors web's src/lib/parent.ts but adapted for React Native / Expo Router.
 * No service-role key here — all queries use the authenticated user's JWT.
 */
import { createContext, useContext } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ParentChild {
  guardian_id: string;
  student_id: string;
  student_name: string;
  property_id: string;
  property_name: string;
  status: string;
  can_view_attendance: boolean;
  can_view_complaints: boolean;
  can_view_gate_events: boolean;
  can_approve_gate_pass: boolean;
  can_pay_fees: boolean;
  is_primary: boolean;
  bed_code: string | null;
  allocation_status: string | null;
}

// ─── Data fetching ─────────────────────────────────────────────────────────────

const ACTIVE_ALLOC_STATUSES = [
  "ACTIVE",
  "PENDING_AGREEMENT",
  "PENDING_PAYMENT",
  "NOTICE_GIVEN",
];

async function fetchLinkedChildren(userId: string): Promise<ParentChild[]> {
  const { data: guardians } = await supabase
    .from("guardians")
    .select("id")
    .eq("profile_id", userId)
    .is("deleted_at", null);

  const guardianIds = (guardians ?? []).map((g) => g.id);
  if (guardianIds.length === 0) return [];

  const { data: links, error } = await supabase
    .from("student_guardians")
    .select(
      `id, guardian_id, is_primary,
       can_view_attendance, can_view_complaints, can_view_gate_events, can_approve_gate_pass, can_pay_fees,
       students!inner(id, full_name, property_id, status,
         properties!inner(name),
         allocations(status, deleted_at, beds(code))
       )`,
    )
    .in("guardian_id", guardianIds)
    .is("unlinked_at", null);

  if (error) throw new Error(error.message);

  return (links ?? []).map((row) => {
    const s = (row.students as unknown) as {
      id: string;
      full_name: string;
      property_id: string;
      status: string;
      properties: { name: string } | null;
      allocations: Array<{
        status: string;
        deleted_at: string | null;
        beds: { code: string } | null;
      }>;
    };

    const alloc = (s.allocations ?? []).find(
      (a) =>
        a.deleted_at === null && ACTIVE_ALLOC_STATUSES.includes(a.status),
    );

    return {
      guardian_id: row.guardian_id,
      student_id: s.id,
      student_name: s.full_name,
      property_id: s.property_id,
      property_name: s.properties?.name ?? "",
      status: s.status,
      can_view_attendance: row.can_view_attendance,
      can_view_complaints: row.can_view_complaints,
      can_view_gate_events: row.can_view_gate_events,
      can_approve_gate_pass: row.can_approve_gate_pass,
      can_pay_fees: row.can_pay_fees,
      is_primary: row.is_primary,
      bed_code: alloc?.beds?.code ?? null,
      allocation_status: alloc?.status ?? null,
    };
  });
}

export function useLinkedChildren(userId: string | null) {
  return useQuery({
    queryKey: ["parent-children", userId],
    enabled: !!userId,
    queryFn: () => fetchLinkedChildren(userId!),
    staleTime: 60_000,
  });
}

// ─── Child selector context (passed via React Context to all parent screens) ──

export interface ParentChildCtx {
  child: ParentChild;
  children: ParentChild[];
  userId: string;
  setChildId: (id: string) => void;
}

export const ParentChildContext = createContext<ParentChildCtx | null>(null);

export function useParentChild() {
  const ctx = useContext(ParentChildContext);
  if (!ctx) throw new Error("useParentChild must be used within a ParentFrame");
  return ctx;
}

// ─── Finance helpers ──────────────────────────────────────────────────────────

/**
 * Format integer paise → "₹1,234.56" (INR, two decimal places).
 * Never use floating point for storage; convert only at display boundary.
 */
export function formatInr(paise: number): string {
  const rupees = paise / 100;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(rupees);
}

/**
 * Format a date string as readable local datetime.
 * Uses 12h time for Indian locales.
 */
export function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
