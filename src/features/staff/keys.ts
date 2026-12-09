/**
 * Query keys of the staff modules (V2-PLAN §3: `[tenantId, propertyId, domain, …]`).
 *
 * Every staff module (Brief, Students, Attendance, Complaints, Gate, Mess,
 * Notices, …) keys its reads as `[tenantId, propertyId, <domain>, …rest]`, so
 * - a workspace switch (`queryClient.clear()`) and an admin property switch
 *   (`removeQueries` of unobserved keys) never show another scope's rows;
 * - a mutation in one module refreshes every module that shows the same
 *   domain with `invalidateStaffDomains(qc, [domain])`, without knowing the
 *   other modules' keys.
 *
 * Import-free on purpose (like features/attendance/keys.ts), so notification
 * handlers and legacy mutation sites can invalidate without pulling in the
 * query modules.
 */
import type { QueryClient } from "@tanstack/react-query";

type Id = string | null | undefined;

/** The domains staff modules read. Index 2 of every staff key. */
export type StaffDomain =
  | "students"
  | "attendance"
  | "complaints"
  | "gate-passes"
  | "gate-events"
  | "visitors"
  | "mess-menus"
  /** Pending / decided KYC documents (queue, student detail KYC tab, Brief). */
  | "kyc"
  /** Stays on notice / under move-out inspection. */
  | "move-out"
  /** A student's invoices, payments and deposit ledger (read-only staff views). */
  | "finance"
  /** The property's refunds (approval queue, history, one refund, pending count). */
  | "refunds"
  /** Leave requests (review lists, pending count, the approved-leave lock on the roster). */
  | "leave"
  /** Students out on a gate pass (fn_students_on_out_pass: OUT scan, no IN scan yet). */
  | "out-pass"
  /** The property's notices (list, counts, one notice, recipient counts). */
  | "notices"
  /** Parent ↔ warden conversations (inbox, unread counts, one thread). */
  | "messages"
  /** The property's staff roster (property_staff) and staff attendance marks. */
  | "staff-roster"
  /** Report views / RPCs (occupancy, complaint SLA, monthly attendance, collections). */
  | "reports"
  /** Rooms, beds and their status (vacancy view). */
  | "vacancy"
  /** The signed-in staff member's own profile row and role assignments. */
  | "profile"
  /** Admin dashboard reads that span several tables (recent activity feed). */
  | "dashboard"
  /** The tenant's subscription (plan-expiry banner). Tenant-level: keyed with a null property. */
  | "subscription"
  /** The Hostel Admin's Hostylia support tickets (list, counts, one ticket, thread). Tenant-level: null property. */
  | "support";

export function staffKey(tenantId: Id, propertyId: Id, domain: StaffDomain, ...rest: readonly unknown[]) {
  return [tenantId ?? null, propertyId ?? null, domain, ...rest] as const;
}

export function isStaffDomainKey(queryKey: readonly unknown[], domains: readonly StaffDomain[]): boolean {
  const domain = queryKey[2];
  return typeof domain === "string" && (domains as readonly string[]).includes(domain);
}

/**
 * Refresh every staff read of `domains`, in every module. Legacy keys
 * (`["gate-passes", …]`, `["complaints", …]`) are not matched; their own
 * invalidations stay next to this call until each module moves to staffKey.
 */
export function invalidateStaffDomains(qc: QueryClient, domains: readonly StaffDomain[]): Promise<void> {
  return qc.invalidateQueries({ predicate: (q) => isStaffDomainKey(q.queryKey, domains) });
}
