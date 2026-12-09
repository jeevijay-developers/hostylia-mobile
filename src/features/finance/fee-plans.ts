/**
 * Fee templates, read-only (web FeePlansPanel without the form; V2-PLAN §4
 * Accountant "Fee plans (read)", §9: creating and editing stay on the web).
 *
 * One bounded read per property, like web (`fee_plans` + its components,
 * newest first). RLS `fee_plans_staff_select` / `fpc_staff_select` →
 * can_view_fee_plans (an Accountant's `fee_plans_view`, on by default) is the
 * boundary; nothing here writes.
 */
import { useQuery } from "@tanstack/react-query";
import {
  Archive,
  CircleCheck,
  CirclePause,
  PencilLine,
  type LucideIcon,
} from "lucide-react-native";

import { staffKey } from "@/features/staff/keys";
import { supabase } from "@/lib/supabase";
import type { StatusTone } from "@/theme/status";

import type { FinanceScope } from "./access";

/** A property rarely has more than a few dozen templates; web loads them all. */
export const FEE_PLAN_LIMIT = 200;

export const FEE_PLAN_STATUS_FILTERS = ["ALL", "ACTIVE", "DRAFT", "INACTIVE", "ARCHIVED"] as const;
export type FeePlanStatusFilter = (typeof FEE_PLAN_STATUS_FILTERS)[number];

/** Web phone sort choices; "newest" keeps the query order. */
export const FEE_PLAN_SORTS = ["newest", "name", "total_desc", "total_asc"] as const;
export type FeePlanSort = (typeof FEE_PLAN_SORTS)[number];

/** Stored enum values (web schemas/finance.ts); anything else falls back to a humanised label. */
export const BILLING_FREQUENCIES = ["MONTHLY", "QUARTERLY", "HALF_YEARLY", "YEARLY", "ONE_TIME", "CUSTOM"] as const;
export const COMPONENT_TYPES = ["RENT", "MESS", "DEPOSIT", "MAINTENANCE", "ONE_TIME", "LATE_FEE", "OTHER"] as const;

export interface FeePlanComponent {
  id: string;
  name: string;
  component_type: string;
  amount_paise: number;
  is_refundable: boolean;
  is_taxable: boolean;
  tax_rate_basis_points: number;
  is_active: boolean | null;
  display_order: number | null;
}

export interface FeePlanRow {
  id: string;
  name: string;
  code: string;
  billing_frequency: string;
  due_day: number;
  grace_period_days: number;
  late_fee_type: string;
  late_fee_value: number;
  effective_from: string;
  effective_until: string | null;
  status: string;
  fee_plan_components: FeePlanComponent[] | null;
}

/** Web activeComponents: inactive lines are hidden, the rest in display order. */
export function activeComponents(plan: Pick<FeePlanRow, "fee_plan_components">): FeePlanComponent[] {
  return (plan.fee_plan_components ?? [])
    .filter((c) => c.is_active !== false)
    .sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0));
}

/** Web planTotal: the sum of the active components (integer paise). */
export function planTotal(plan: Pick<FeePlanRow, "fee_plan_components">): number {
  return activeComponents(plan).reduce((sum, c) => sum + c.amount_paise, 0);
}

/** Web FeePlansPanel filter + sort (case-insensitive name / code search). */
export function filterFeePlans(
  rows: readonly FeePlanRow[],
  opts: { search: string; status: FeePlanStatusFilter; sort: FeePlanSort },
): FeePlanRow[] {
  const needle = opts.search.trim().toLowerCase();
  const matching = rows.filter(
    (p) =>
      (opts.status === "ALL" || p.status === opts.status) &&
      (!needle || p.name.toLowerCase().includes(needle) || p.code.toLowerCase().includes(needle)),
  );
  if (opts.sort === "newest") return matching;
  return [...matching].sort((a, b) =>
    opts.sort === "name"
      ? a.name.localeCompare(b.name, "en-IN")
      : opts.sort === "total_desc"
        ? planTotal(b) - planTotal(a)
        : planTotal(a) - planTotal(b),
  );
}

const STATUS_VISUAL: Readonly<Record<string, { tone: StatusTone; icon: LucideIcon }>> = {
  ACTIVE: { tone: "success", icon: CircleCheck },
  DRAFT: { tone: "info", icon: PencilLine },
  INACTIVE: { tone: "warning", icon: CirclePause },
  ARCHIVED: { tone: "neutral", icon: Archive },
};

/** Status = colour + icon + text (never colour alone). */
export function feePlanStatusVisual(status: string): { tone: StatusTone; icon: LucideIcon } {
  return STATUS_VISUAL[status] ?? { tone: "neutral", icon: CirclePause };
}

/** "SOME_VALUE" → "Some value" for enum values the app has no label for. */
export function humaniseEnum(value: string): string {
  const s = value.replace(/_/g, " ").toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const COLUMNS =
  "id, name, code, billing_frequency, due_day, grace_period_days, late_fee_type, late_fee_value, effective_from, effective_until, status, fee_plan_components(id, name, component_type, amount_paise, is_refundable, is_taxable, tax_rate_basis_points, is_active, display_order)";

/** The property's fee templates, newest first (web FeePlansPanel query). */
export function useFeePlans({ tenantId, propertyId }: FinanceScope, enabled = true) {
  return useQuery({
    queryKey: staffKey(tenantId, propertyId, "finance", "fee-plans"),
    enabled: enabled && !!propertyId,
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<FeePlanRow[]> => {
      if (!propertyId) return [];
      const { data, error } = await supabase
        .from("fee_plans")
        .select(COLUMNS)
        .eq("property_id", propertyId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(FEE_PLAN_LIMIT);
      if (error) throw new Error(error.message);
      return (data ?? []) as FeePlanRow[];
    },
  });
}

/** Names of the given fee templates (RLS: only when the caller can view fee plans). */
export async function fetchFeePlanNames(ids: readonly string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += 200) {
    const { data, error } = await supabase.from("fee_plans").select("id, name").in("id", unique.slice(i, i + 200));
    if (error) throw new Error(error.message);
    for (const r of data ?? []) out.set(r.id, r.name);
  }
  return out;
}
