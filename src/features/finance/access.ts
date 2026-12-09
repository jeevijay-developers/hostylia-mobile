/**
 * Who may see and do what in the shared finance read views (port of web
 * src/lib/finance-access.ts `FinancePermissions`, narrowed to the phone).
 *
 * UI gating only: every read is RLS-scoped to the caller's own session
 * (invoices: can_view_invoices, payments + deposit ledger: can_view_payments,
 * refunds: can_manage_refunds) and every action re-checks server-side
 * (record cash: B12 `record-cash-payment` → `can_create_payments`). A card
 * whose data the caller cannot read is hidden, never shown as ₹0.
 *
 * | Flag                 | Hostel Admin | Accountant (mobile, read-only V1)        |
 * |----------------------|--------------|------------------------------------------|
 * | canViewInvoices      | yes          | invoices_view                            |
 * | canViewPayments      | yes          | payments_view                            |
 * | canViewRefunds       | yes          | refunds                                  |
 * | canViewFeePlans      | yes          | fee_plans_view (read-only list)          |
 * | canRecordPayment     | yes (B12)    | never (web lets accountants; V1 keeps mobile read-only) |
 * | canExportInvoices    | yes          | no (web accountant invoices: canExport false) |
 * | canExportSummaries   | yes          | yes (web Revenue / Deposit ledger ExportButton) |
 * | canManageOnWeb       | yes          | no (web: create / edit / void are Hostel-Admin actions) |
 * | canOpenStudents      | yes          | yes: the finance-only student view (S3)  |
 * | canSeeStudentContact | yes          | no (S3: receipt / invoice PDFs leave out the resident's phone and email) |
 */
export interface FinanceScope {
  tenantId: string | null;
  propertyId: string | null;
}

export interface FinancePermissions {
  canViewInvoices: boolean;
  canViewPayments: boolean;
  canViewRefunds: boolean;
  /** Fee templates, read-only (fee_plans RLS: can_view_fee_plans). */
  canViewFeePlans: boolean;
  /** Record an offline payment through B12 (the server re-checks can_create_payments). */
  canRecordPayment: boolean;
  /** Invoice list CSV (web: Hostel Admin only). */
  canExportInvoices: boolean;
  /** Revenue & Collections summary and deposit-ledger CSV (web ExportButton on both pages). */
  canExportSummaries: boolean;
  /** Issue / edit / void invoices and pay out refunds: offered as "Continue on web" (V2-PLAN §9). */
  canManageOnWeb: boolean;
  canOpenStudents: boolean;
  /**
   * Put the resident's phone and email on shared receipt / invoice PDFs.
   * V2-PLAN S3: an accountant needs name + admission number for a finance
   * document, not contact details, so the PDF read does not select them.
   */
  canSeeStudentContact: boolean;
}

/** Hostel Admin: every card and action (each still re-checked server-side). */
export const ADMIN_FINANCE_PERMISSIONS: FinancePermissions = {
  canViewInvoices: true,
  canViewPayments: true,
  canViewRefunds: true,
  canViewFeePlans: true,
  canRecordPayment: true,
  canExportInvoices: true,
  canExportSummaries: true,
  canManageOnWeb: true,
  canOpenStudents: true,
  canSeeStudentContact: true,
};

/**
 * Accountant (mobile portal is read-only, V1): reads follow the web
 * useAccountantPermissions keys; nothing records or approves.
 */
export function accountantFinancePermissions(can: (key: string) => boolean, canOpenStudents: boolean): FinancePermissions {
  return {
    canViewInvoices: can("invoices_view"),
    canViewPayments: can("payments_view"),
    canViewRefunds: can("refunds"),
    canViewFeePlans: can("fee_plans_view"),
    canRecordPayment: false,
    canExportInvoices: false,
    canExportSummaries: true,
    canManageOnWeb: false,
    canOpenStudents,
    canSeeStudentContact: false,
  };
}
