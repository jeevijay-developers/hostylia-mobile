/**
 * The tenant's properties with per-property beds, residents and occupancy
 * (port of web src/lib/admin-properties.ts `usePropertiesOverview`, the
 * /admin/properties page), read with the admin's own session (RLS):
 *
 * - properties: name, slug, place, status (upper-cased: older rows may be
 *   lower-case), not deleted, by name.
 * - beds: `v_occupancy_summary` (security_invoker, one row per property +
 *   block, aggregated in Postgres) summed per property, never the bed rows.
 * - residents: a head count of ACTIVE, not deleted students per property.
 * - blocks: not deleted blocks per property.
 * - occupancy = occupied / (occupied + vacant), rounded (web `pct`, same rule
 *   as the dashboard and v_occupancy_summary).
 *
 * A tenant has a handful of properties (web loads them all too), so this is
 * one bounded read per property, not a paged list. Tenant-level key
 * (`staffKey(t, null, "dashboard", "properties-overview")`).
 */
import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import { staffKey } from "@/features/staff/keys";

export interface PropertySummary {
  id: string;
  slug: string;
  name: string;
  city: string | null;
  state: string | null;
  status: string;
  totalBeds: number;
  occupiedBeds: number;
  vacantBeds: number;
  maintenanceBeds: number;
  blockedBeds: number;
  occupancyPct: number;
  residents: number;
  blocks: number;
}

export interface PropertiesOverview {
  properties: PropertySummary[];
  totals: { properties: number; beds: number; residents: number; occupancyPct: number };
}

export const PROPERTY_STATUS_FILTERS = ["ALL", "ACTIVE", "DRAFT", "INACTIVE", "SUSPENDED"] as const;
export type PropertyStatusFilter = (typeof PROPERTY_STATUS_FILTERS)[number];

export const PROPERTY_SORTS = ["occupancy-desc", "occupancy-asc", "name", "beds"] as const;
export type PropertySort = (typeof PROPERTY_SORTS)[number];

export function parsePropertyStatusFilter(raw: unknown): PropertyStatusFilter {
  return PROPERTY_STATUS_FILTERS.find((s) => s === raw) ?? "ALL";
}

export function parsePropertySort(raw: unknown): PropertySort {
  return PROPERTY_SORTS.find((s) => s === raw) ?? "occupancy-desc";
}

/** Web `pct`: occupied / (occupied + vacant), rounded; 0 with no countable bed. */
export function occupancyPct(occupied: number, vacant: number): number {
  return occupied + vacant > 0 ? Math.round((occupied / (occupied + vacant)) * 100) : 0;
}

/** Web sortProperties: ties broken by name. */
export function sortProperties(list: readonly PropertySummary[], sort: PropertySort): PropertySummary[] {
  const out = [...list];
  const byName = (a: PropertySummary, b: PropertySummary) => a.name.localeCompare(b.name);
  if (sort === "name") return out.sort(byName);
  if (sort === "beds") return out.sort((a, b) => b.totalBeds - a.totalBeds || byName(a, b));
  if (sort === "occupancy-asc") return out.sort((a, b) => a.occupancyPct - b.occupancyPct || byName(a, b));
  return out.sort((a, b) => b.occupancyPct - a.occupancyPct || byName(a, b));
}

/** Count per status filter (web `counts`; ALL = every property). */
export function statusCounts(list: readonly PropertySummary[]): Record<PropertyStatusFilter, number> {
  const c: Record<PropertyStatusFilter, number> = { ALL: list.length, ACTIVE: 0, DRAFT: 0, INACTIVE: 0, SUSPENDED: 0 };
  for (const p of list) {
    const key = PROPERTY_STATUS_FILTERS.find((s) => s !== "ALL" && s === p.status);
    if (key) c[key] += 1;
  }
  return c;
}

export function usePropertiesOverview(tenantId: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, null, "dashboard", "properties-overview"),
    enabled: !!tenantId,
    staleTime: 60_000,
    queryFn: async (): Promise<PropertiesOverview> => {
      if (!tenantId) throw new Error("No tenant");
      const { data: props, error } = await supabase
        .from("properties")
        .select("id, slug, name, city, state, status")
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .order("name");
      if (error) throw new Error(error.message);
      const list = props ?? [];
      if (list.length === 0) return { properties: [], totals: { properties: 0, beds: 0, residents: 0, occupancyPct: 0 } };
      const ids = list.map((p) => p.id);

      const [occRes, blocksRes, ...residentRes] = await Promise.all([
        supabase
          .from("v_occupancy_summary")
          .select("property_id, total_beds, occupied_beds, vacant_beds, maintenance_beds, blocked_beds")
          .in("property_id", ids),
        supabase.from("blocks").select("id, property_id").in("property_id", ids).is("deleted_at", null),
        ...ids.map((id) =>
          supabase
            .from("students")
            .select("id", { count: "exact", head: true })
            .eq("property_id", id)
            .is("deleted_at", null)
            .eq("status", "ACTIVE"),
        ),
      ]);
      if (occRes.error) throw new Error(occRes.error.message);
      if (blocksRes.error) throw new Error(blocksRes.error.message);
      for (const r of residentRes) if (r.error) throw new Error(r.error.message);

      type Beds = { total: number; occupied: number; vacant: number; maintenance: number; blocked: number };
      const beds = new Map<string, Beds>();
      for (const r of occRes.data ?? []) {
        if (!r.property_id) continue;
        const b = beds.get(r.property_id) ?? { total: 0, occupied: 0, vacant: 0, maintenance: 0, blocked: 0 };
        b.total += r.total_beds ?? 0;
        b.occupied += r.occupied_beds ?? 0;
        b.vacant += r.vacant_beds ?? 0;
        b.maintenance += r.maintenance_beds ?? 0;
        b.blocked += r.blocked_beds ?? 0;
        beds.set(r.property_id, b);
      }
      const blocks = new Map<string, number>();
      for (const b of blocksRes.data ?? []) blocks.set(b.property_id, (blocks.get(b.property_id) ?? 0) + 1);

      const properties: PropertySummary[] = list.map((p, i) => {
        const b = beds.get(p.id) ?? { total: 0, occupied: 0, vacant: 0, maintenance: 0, blocked: 0 };
        return {
          id: p.id,
          slug: String(p.slug),
          name: p.name,
          city: p.city,
          state: p.state,
          status: (p.status ?? "").toUpperCase(),
          totalBeds: b.total,
          occupiedBeds: b.occupied,
          vacantBeds: b.vacant,
          maintenanceBeds: b.maintenance,
          blockedBeds: b.blocked,
          occupancyPct: occupancyPct(b.occupied, b.vacant),
          residents: residentRes[i]?.count ?? 0,
          blocks: blocks.get(p.id) ?? 0,
        };
      });
      const sum = (f: (p: PropertySummary) => number) => properties.reduce((acc, p) => acc + f(p), 0);
      return {
        properties,
        totals: {
          properties: properties.length,
          beds: sum((p) => p.totalBeds),
          residents: sum((p) => p.residents),
          occupancyPct: occupancyPct(sum((p) => p.occupiedBeds), sum((p) => p.vacantBeds)),
        },
      };
    },
  });
}
