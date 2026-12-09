/**
 * PORT of web src/lib/warden-permissions.ts (hostylia-residence-hub) — keep the two files identical
 * in behaviour. The Warden effective-permission resolver used for UI gating, a thin layer over the
 * staff permission catalog (./staff-catalog.ts, a port of web src/schemas/staff-permissions.ts), which
 * mirrors the database rule private.staff_permission_allowed()
 * (20261209090100_staff_permission_catalog.sql). RLS remains the real enforcement.
 *
 * Rules (for a WARDEN row; HOSTEL_ADMIN is unconditional and never customised):
 *  1. Only keys in the Warden catalog count; any other key is false. The only finance keys a Warden
 *     can hold are the optional Cash collection pair — "View dues" (invoices_view) and "Collect"
 *     (payments_create, which requires invoices_view) — both off by default (owner decision
 *     2026-12-09). The synthetic "cash_collection" key below is true only with both.
 *  2. An explicit `true` / `false` in role_assignments.permissions wins.
 *  3. An absent key is the Warden default (Students view / add / edit, Attendance, Complaints, Gate
 *     passes, Gate log, Visitors, read-only Allocations and Rooms & beds; everything else off).
 *  4. UI only: the Allocations and Rooms & beds pages (Vacancy here, V13) stay hidden unless the read
 *     key is stored explicitly (the backend keeps the read on by default for the student-detail room /
 *     bed lookup). A customised bag is always stored complete (PRM1), so they open once the Admin
 *     customises the Warden with View on; the web editor says so in the catalog descriptions.
 */

import { resolveStaffPermission } from "./staff-catalog";

export type WardenPermissionBag = Partial<Record<string, boolean>> | null | undefined;

// Backend-on read-only keys whose Warden *pages* are hidden by default (UI gating only).
const UI_HIDDEN_BACKEND_READS = new Set(["allocations_view", "rooms_beds_view"]);

/**
 * Effective Warden permission for `key`. `forUi` additionally hides the Allocations /
 * Rooms-Beds pages unless granted explicitly (the backend still allows their read-only data).
 */
export function resolveWardenPermission(
  bag: WardenPermissionBag,
  key: string,
  opts?: { forUi?: boolean },
): boolean {
  if (opts?.forUi && UI_HIDDEN_BACKEND_READS.has(key) && typeof bag?.[key] !== "boolean") {
    return false;
  }
  return resolveStaffPermission("WARDEN", bag, key);
}

/**
 * Narrows a `role_assignments.permissions` jsonb value to a permission bag,
 * keeping only boolean entries (mobile-only helper; web casts).
 */
export function toPermissionBag(value: unknown): Record<string, boolean> {
  const out: Record<string, boolean> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const [k, v] of Object.entries(value)) if (typeof v === "boolean") out[k] = v;
  return out;
}

/**
 * The Warden `can(key)` used for UI gating — same as web useWardenPermissions:
 * the synthetic `gate_any` key (Gate page hosts Gate Pass and Visitors), the
 * synthetic `cash_collection` key (Collect + View dues, both needed to record a
 * payment) and `forUi` resolution.
 */
export function wardenCan(bag: WardenPermissionBag, key: string): boolean {
  if (key === "gate_any") {
    return wardenCan(bag, "gate_passes_view") || wardenCan(bag, "visitors_view");
  }
  if (key === "cash_collection") {
    return wardenCan(bag, "payments_create") && wardenCan(bag, "invoices_view");
  }
  return resolveWardenPermission(bag, key, { forUi: true });
}
