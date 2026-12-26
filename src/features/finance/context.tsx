/**
 * The finance read views are role-agnostic: the Hostel Admin Finance tab and
 * the Accountant portal mount the same screens. The portal's tab layout
 * provides, once, what differs per role:
 *
 * - `scope` (tenant + active property),
 * - `permissions` (src/features/finance/access.ts),
 * - `nav`: where each intent leads inside that portal,
 * - `web`: the matching web pages for "Continue on web" hand-offs
 *   (issue / void invoices, refund payout, fee templates, …: V2-PLAN §9).
 */
import { createContext, use, type ReactNode } from "react";

import type { FinancePermissions, FinanceScope } from "./access";
import type { InvoiceStatusFilter } from "./model";
import type { RefundQueueView } from "./refunds/model";

export interface FinanceNav {
  toHome: () => void;
  toInvoices: (params?: { status?: InvoiceStatusFilter }) => void;
  toInvoice: (invoiceId: string) => void;
  toPayments: (params?: { today?: boolean }) => void;
  toPayment: (paymentId: string) => void;
  /** Outstanding dues; `pick` = choose an invoice to record a payment against. */
  toDues: (params?: { pick?: boolean }) => void;
  toRevenue: () => void;
  toDepositLedger: (params?: { studentId?: string }) => void;
  /**
   * The portal's refunds list (admin: Approvals → Refunds; accountant: Refunds
   * tab). `view` picks Pending (clearance or approval) or History (every other
   * status, e.g. APPROVED waiting for payout); the admin queue ignores it.
   */
  toRefunds: (params?: { view?: RefundQueueView }) => void;
  toRefund: (refundId: string) => void;
  /** A resident's profile, when the portal has one (null = rows are not tappable to a student). */
  toStudent: ((params: { id: string; name: string }) => void) | null;
}

export interface FinanceWebLinks {
  home: string;
  invoices: string;
  payments: string;
  /** Revenue & Collections (admin: /admin/finance/pnl, where approved refunds are paid out). */
  revenue: string;
  refunds: string;
  feePlans: string;
  depositLedger: string;
}

/**
 * What "no property" means in this portal: the Hostel Admin picks one with
 * the header switcher; an Accountant without a property-scoped role
 * assignment has none until a Hostel Admin assigns one (web
 * AccountantNoPropertyCard).
 */
export type FinanceNoPropertyKind = "pick" | "unassigned";

export interface FinanceContextValue {
  scope: FinanceScope;
  noProperty: FinanceNoPropertyKind;
  permissions: FinancePermissions;
  nav: FinanceNav;
  web: FinanceWebLinks;
}

const FinanceContext = createContext<FinanceContextValue | null>(null);

export function FinanceProvider({ value, children }: { value: FinanceContextValue; children: ReactNode }) {
  return <FinanceContext value={value}>{children}</FinanceContext>;
}

/** The enclosing portal's finance scope, permissions and routes. */
export function useFinance(): FinanceContextValue {
  const value = use(FinanceContext);
  if (!value) throw new Error("useFinance must be used inside a FinanceProvider (admin Finance tab / accountant portal).");
  return value;
}
