/**
 * PORT of web src/schemas/staff-permissions.ts (hostylia-residence-hub) — the staff permission
 * catalog (decisions PRM1 + WFP1). Only the rules half is ported (keys, role defaults, resolver); the labels
 * and the Admin permission editor stay on web, mobile has no staff-permission editing.
 *
 * The database is authoritative: private.staff_permission_catalog() in web
 * supabase/migrations/20261212090000_warden_finance_permissions.sql (43 WARDEN keys, 14 ACCOUNTANT
 * keys). Keep the three in step, in the same order.
 *
 * Rules (the same in RLS, on web and here):
 *  - Hostel Admin always has everything (handled by the caller).
 *  - A Warden / Accountant holds only keys in their own role's catalog; any other key is false.
 *  - An explicit `true` / `false` in role_assignments.permissions wins; an absent key is the role
 *    default. Stored bags are `{}` (role defaults) or complete.
 *  - Accountant = finance only. Warden = operations, plus the optional Finance section (WFP1,
 *    2026-12-12): fee templates, invoices, payments and refund requests, every key off by default.
 *    A write key needs its View key and `refunds` (raise a REQUEST; approving and paying out are
 *    never a Warden's) needs payments_view; the database enforces that (22023, hint
 *    STAFF_PERMISSION_REQUIRES_KEY). Mobile has no editor, so it only mirrors the keys / defaults:
 *    the Finance workspace itself is a "Continue on web" row (wardenCan "finance_any"), and
 *    recording a payment needs both keys (wardenCan "cash_collection").
 */

export type StaffCatalogRole = "WARDEN" | "ACCOUNTANT";

/** Every key the role can hold, with the role default. */
export const STAFF_PERMISSION_DEFAULTS: Readonly<Record<StaffCatalogRole, Readonly<Record<string, boolean>>>> = {
  WARDEN: {
    students_view: true,
    students_create: true,
    students_edit: true,
    students_delete: false,
    allocations_view: true,
    allocations_create: false,
    allocations_edit: false,
    rooms_beds_view: true,
    rooms_beds_create: false,
    rooms_beds_edit: false,
    rooms_beds_delete: false,
    attendance_view: true,
    attendance_create: true,
    attendance_edit: true,
    attendance_delete: true,
    complaints: true,
    gate_passes_view: true,
    gate_passes_create: true,
    gate_passes_edit: true,
    gate_passes_delete: true,
    gate_events: true,
    visitors_view: true,
    visitors_create: true,
    visitors_edit: true,
    visitors_delete: true,
    notices: false,
    mess_menus: false,
    feedback: false,
    refund_verification: false,
    // Finance (optional, off by default); a write key requires its View key, refunds requires payments_view.
    fee_plans_view: false,
    fee_plans_create: false,
    fee_plans_edit: false,
    fee_plans_delete: false,
    invoices_view: false,
    invoices_create: false,
    invoices_edit: false,
    invoices_delete: false,
    payments_view: false,
    payments_edit: false,
    payments_delete: false,
    payments_create: false,
    refunds: false,
    reports_view: false,
  },
  ACCOUNTANT: {
    fee_plans_view: true,
    fee_plans_create: true,
    fee_plans_edit: true,
    fee_plans_delete: false,
    invoices_view: true,
    invoices_create: true,
    invoices_edit: true,
    invoices_delete: false,
    payments_view: true,
    payments_create: true,
    payments_edit: false,
    payments_delete: false,
    refunds: true,
    reports_view: false,
  },
};

/** The role default for `key`, or `undefined` when the role can never hold it. */
export function staffPermissionDefault(role: StaffCatalogRole, key: string): boolean | undefined {
  const defaults = STAFF_PERMISSION_DEFAULTS[role];
  return Object.prototype.hasOwnProperty.call(defaults, key) ? defaults[key] : undefined;
}

/**
 * Effective value of `key` for a Warden / Accountant with this stored bag — the same answer as
 * private.staff_permission_allowed(): explicit boolean wins, absent = role default, a key outside the
 * role's catalog is false.
 */
export function resolveStaffPermission(
  role: StaffCatalogRole,
  bag: Partial<Record<string, boolean>> | null | undefined,
  key: string,
): boolean {
  const fallback = staffPermissionDefault(role, key);
  if (fallback === undefined) return false;
  const explicit = bag?.[key];
  return typeof explicit === "boolean" ? explicit : fallback;
}
