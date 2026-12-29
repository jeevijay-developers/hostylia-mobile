/**
 * Receipt and invoice PDFs rendered ON THE DEVICE (V17; port of web
 * src/lib/finance-pdf.ts). Web draws them in the browser from RLS-scoped rows
 * and never calls `generate-receipt` (not idempotent, re-sends receipt
 * notifications); mobile does the same with expo-print, then opens the share
 * sheet (save to Files, WhatsApp, print…).
 *
 * - Every amount is the stored paise value; nothing is recalculated.
 * - Students cannot read stored RECEIPT documents (`documents` RLS has no
 *   student policy for them), so there is no "open the stored file" path.
 *   Parents use the same renderer (V17: the app never calls
 *   `generate-receipt`, B17 or not): `invoices_parent_read` /
 *   `payments_student_read` (is_viewing_parent = link + can_view_finance)
 *   return the child's rows; organisation GSTIN / legal name are not
 *   readable for a parent, so the issuer falls back to the property.
 * - The document text is English, like web's PDFs (a formal financial
 *   record, the same choice as the agreement text). App chrome stays i18n.
 * - Dates are on the property's calendar.
 */
import { File } from "expo-file-system";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { Platform } from "react-native";

import { studentLabelMap } from "@/features/finance/student-labels";
import { formatInProperty } from "@/lib/property-time";
import { captureError } from "@/lib/sentry";
import { supabase } from "@/lib/supabase";
import { printColors as C } from "@/theme/tokens";

import { clearFeeDocumentFiles, feePdfDir } from "./document-files";
import { RECEIVED_PAYMENT_STATUSES, isSimulatedProvider } from "./model";

export type DocumentErrorCode = "load" | "notReceived" | "share";

export class FeeDocumentError extends Error {
  readonly code: DocumentErrorCode;
  constructor(code: DocumentErrorCode, message: string) {
    super(message);
    this.name = "FeeDocumentError";
    this.code = code;
  }
}

// ─── Text helpers ───────────────────────────────────────────────────────────

function esc(value: string | null | undefined): string {
  return (value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function money(paise: number | null | undefined): string {
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    (paise ?? 0) / 100,
  );
}

const MODE_LABEL: Record<string, string> = {
  CASH: "Cash",
  UPI: "UPI",
  BANK_TRANSFER: "Bank transfer",
  CHEQUE: "Cheque",
  CARD: "Card",
  NETBANKING: "Net banking",
  ONLINE: "Online",
  OTHER: "Other",
};

const INVOICE_STATUS_LABEL: Record<string, string> = {
  DRAFT: "Draft",
  ISSUED: "Payment pending",
  PARTIALLY_PAID: "Partially paid",
  PAID: "Paid",
  OVERDUE: "Overdue",
  VOID: "Cancelled",
  PARTIALLY_REFUNDED: "Partially refunded",
  REFUNDED: "Refunded",
};

function humanize(value: string): string {
  const s = value.replace(/_/g, " ").toLowerCase();
  return s.charAt(0).toUpperCase() + s.slice(1);
}

const ONES = [
  "", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve",
  "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen",
];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

function twoDigits(n: number): string {
  if (n < 20) return ONES[n] ?? "";
  return `${TENS[Math.floor(n / 10)] ?? ""}${n % 10 ? ` ${ONES[n % 10] ?? ""}` : ""}`;
}

function threeDigits(n: number): string {
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [h ? `${ONES[h] ?? ""} Hundred` : "", rest ? twoDigits(rest) : ""].filter(Boolean).join(" ");
}

/** Indian numbering in words: 510000 → "Five Lakh Ten Thousand". */
function indianWords(n: number): string {
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 10_000_000);
  const lakh = Math.floor((n % 10_000_000) / 100_000);
  const thousand = Math.floor((n % 100_000) / 1000);
  const rest = n % 1000;
  if (crore) parts.push(`${indianWords(crore)} Crore`);
  if (lakh) parts.push(`${twoDigits(lakh)} Lakh`);
  if (thousand) parts.push(`${twoDigits(thousand)} Thousand`);
  if (rest) parts.push(threeDigits(rest));
  return parts.join(" ");
}

/** 51000050 paise → "Indian Rupees Five Lakh Ten Thousand and Fifty Paise Only". */
function amountInWords(paise: number): string {
  const abs = Math.abs(Math.round(paise));
  const rupees = Math.floor(abs / 100);
  const p = abs % 100;
  return `Indian Rupees ${indianWords(rupees)}${p ? ` and ${twoDigits(p)} Paise` : ""} Only`;
}

// ─── Issuer ─────────────────────────────────────────────────────────────────

interface Issuer {
  name: string;
  propertyLine: string | null;
  addressLines: string[];
  contact: string | null;
  gstin: string | null;
  tz: string | null;
}

async function loadIssuer(propertyId: string, gstinSnapshot?: string | null): Promise<Issuer> {
  const { data: prop } = await supabase
    .from("properties")
    .select("name, address_line_1, address_line_2, city, state, postal_code, phone, email, organization_id, timezone")
    .eq("id", propertyId)
    .maybeSingle();
  let org: { legal_name: string | null; gstin: string | null } | null = null;
  if (prop?.organization_id) {
    const { data } = await supabase
      .from("organizations")
      .select("legal_name, gstin")
      .eq("id", prop.organization_id)
      .maybeSingle();
    org = data ?? null;
  }
  const propertyName = prop?.name ?? "Hostel";
  const legal = org?.legal_name?.trim() || null;
  const cityLine = [prop?.city, prop?.state].filter(Boolean).join(", ");
  return {
    name: legal ?? propertyName,
    propertyLine: legal && legal !== propertyName ? propertyName : null,
    addressLines: [prop?.address_line_1, prop?.address_line_2, [cityLine, prop?.postal_code].filter(Boolean).join(" - ")].filter(
      (l): l is string => !!l && l.trim().length > 0,
    ),
    contact: [prop?.phone, prop?.email].filter(Boolean).join("  ·  ") || null,
    gstin: gstinSnapshot || org?.gstin || null,
    tz: prop?.timezone ?? null,
  };
}

function dateIn(tz: string | null) {
  return (value: string | null | undefined) =>
    value ? formatInProperty(value, tz, { day: "2-digit", month: "short", year: "numeric" }, "en-IN") || "—" : "—";
}

function periodLabel(fmt: (v: string | null | undefined) => string, start?: string | null, end?: string | null): string {
  if (!start || !end) return "—";
  const s = fmt(start);
  const e = fmt(end);
  return s.slice(-4) === e.slice(-4) ? `${s.slice(0, -5)} – ${e}` : `${s} – ${e}`;
}

// ─── Layout ─────────────────────────────────────────────────────────────────

const STYLES = `
  @page { size: A4; margin: 16mm 16mm 20mm 16mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, Roboto, "Helvetica Neue", Arial, sans-serif; color: ${C.ink}; background: ${C.paper}; font-size: 10pt; }
  .bar { height: 4px; background: ${C.accent}; margin-bottom: 14px; }
  .head { display: flex; justify-content: space-between; gap: 24px; border-bottom: 1px solid ${C.rule}; padding-bottom: 10px; }
  .issuer h1 { font-size: 15pt; margin: 0 0 4px; }
  .issuer p, .muted { color: ${C.muted}; margin: 0; font-size: 8.5pt; line-height: 1.5; }
  .title { text-align: right; }
  .title h2 { color: ${C.accent}; font-size: 17pt; margin: 0 0 6px; }
  .meta { font-size: 8.5pt; }
  .meta td { padding: 1px 0 1px 12px; }
  .meta td:first-child { color: ${C.muted}; text-align: right; }
  .meta td:last-child { font-weight: 700; text-align: right; }
  .label { color: ${C.muted}; font-size: 7pt; font-weight: 700; letter-spacing: 0.4px; text-transform: uppercase; margin: 0 0 4px; }
  .cols { display: flex; gap: 32px; margin: 18px 0; }
  .cols > div { flex: 1; }
  .who { font-size: 11pt; font-weight: 700; margin: 0 0 4px; }
  .kv { width: 100%; font-size: 8.5pt; border-collapse: collapse; }
  .kv td { padding: 2px 0; }
  .kv td:first-child { color: ${C.muted}; }
  .kv td:last-child { text-align: right; }
  table.grid { width: 100%; border-collapse: collapse; font-size: 8.5pt; margin-top: 4px; }
  table.grid th { background: ${C.soft}; color: ${C.muted}; font-size: 7.5pt; text-align: left; padding: 6px; border-bottom: 1px solid ${C.rule}; }
  table.grid td { padding: 6px; border-bottom: 1px solid ${C.rule}; }
  .num { text-align: right; font-variant-numeric: tabular-nums; }
  .totals { width: 46%; margin-left: auto; border-collapse: collapse; font-size: 8.5pt; margin-top: 12px; }
  .totals td { padding: 3px 8px; }
  .totals td:first-child { color: ${C.muted}; }
  .totals tr.strong td { font-weight: 700; color: ${C.ink}; font-size: 9.5pt; border-top: 1px solid ${C.rule}; }
  .totals tr.due td { font-weight: 700; color: ${C.ink}; background: ${C.soft}; font-size: 9.5pt; }
  .good { color: ${C.good} !important; }
  .bad { color: ${C.bad} !important; }
  .panel { border: 1px solid ${C.rule}; background: ${C.soft}; border-radius: 6px; padding: 12px 16px; margin: 8px 0 16px; }
  .panel .amount { color: ${C.accent}; font-size: 16pt; font-weight: 700; float: right; }
  .alert { border: 1px solid ${C.bad}; border-radius: 6px; padding: 8px 12px; color: ${C.bad}; font-weight: 700; margin: 12px 0; }
  .section { margin-top: 16px; }
  .footer { margin-top: 28px; border-top: 1px solid ${C.rule}; padding-top: 6px; color: ${C.muted}; font-size: 7.5pt; }
`;

function header(issuer: Issuer, title: string, meta: Array<[string, string]>): string {
  const lines = [issuer.propertyLine, ...issuer.addressLines, issuer.contact, issuer.gstin ? `GSTIN: ${issuer.gstin}` : null]
    .filter((l): l is string => !!l)
    .map((l) => `<p>${esc(l)}</p>`)
    .join("");
  const rows = meta.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("");
  return `<div class="bar"></div>
  <div class="head">
    <div class="issuer"><h1>${esc(issuer.name)}</h1>${lines}</div>
    <div class="title"><h2>${esc(title)}</h2><table class="meta">${rows}</table></div>
  </div>`;
}

function kv(rows: Array<[string, string]>): string {
  return `<table class="kv">${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table>`;
}

function page(body: string, footerNote: string, generatedOn: string): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><style>${STYLES}</style></head>
<body>${body}<div class="footer">${esc(footerNote)}<br />Generated on ${esc(generatedOn)}</div></body></html>`;
}

/** A4 at 72 PPI (expo-print page size, points). */
const A4 = { width: 595, height: 842 } as const;

/** Keeps the cause of a failed PDF findable: Sentry in builds, the Metro log in development. */
function reportPdfProblem(step: string, error: unknown): void {
  captureError(error, { where: `fees.documents.${step}` });
  if (__DEV__) console.warn(`[fees.documents] ${step} failed`, error);
}

/**
 * Renders the PDF, writes it under its own name into the app's private cache
 * (expo-print saves a random name in its own folder, which the share module
 * is not always allowed to read) and opens the share sheet. If Android cannot
 * share the file, the system print screen opens instead: it shows the same
 * document and has "Save as PDF".
 */
async function shareHtml(html: string, name: string): Promise<void> {
  try {
    const { base64 } = await Print.printToFileAsync({ html, ...A4, base64: true });
    if (!base64) throw new Error("expo-print returned no data");
    if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this device");
    clearFeeDocumentFiles();
    const dir = feePdfDir();
    dir.create({ intermediates: true, idempotent: true });
    const file = new File(dir, `${name.replace(/[^A-Za-z0-9._-]+/g, "-")}.pdf`);
    file.create({ overwrite: true });
    file.write(base64, { encoding: "base64" });
    await Sharing.shareAsync(file.uri, { mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: name });
  } catch (e) {
    reportPdfProblem("share", e);
    if (Platform.OS !== "android") throw new FeeDocumentError("share", e instanceof Error ? e.message : "Could not share");
    try {
      await Print.printAsync({ html });
    } catch (printError) {
      reportPdfProblem("print", printError);
      throw new FeeDocumentError("share", printError instanceof Error ? printError.message : "Could not print");
    }
  }
}

// ─── Receipt ────────────────────────────────────────────────────────────────

/**
 * Who the PDF is for. `includeContact: false` (Accountant, V2-PLAN S3) leaves
 * the resident's phone and email out of the read and out of the document:
 * name, admission number and room are what a finance record needs.
 */
export interface FeeDocumentOptions {
  includeContact?: boolean;
  /**
   * Name printed when the resident row is not readable (a parent whose link
   * has "view child profile" off: `students parent read` returns nothing, so
   * the embed is null). The parent passes the linked child's name from
   * `fn_parent_linked_children`; never inferred from anything else.
   */
  residentName?: string;
}

/** The resident block of a PDF; phone / email only when the read selected them. */
interface DocumentStudent {
  full_name: string;
  admission_number: string | null;
  phone?: string | null;
  email?: string | null;
}

/**
 * The resident block from the finance label when the `students` embed came back empty: a finance-only
 * Accountant reads no students rows since B25 (S3). Name and admission number only, never contact
 * details, so the PDF then prints no phone / email line. Null before B25 (the embed works then).
 */
async function studentFromFinanceLabel(studentId: string): Promise<DocumentStudent | null> {
  const label = (await studentLabelMap([studentId])).get(studentId);
  return label ? { full_name: label.fullName, admission_number: label.admissionNumber, phone: null, email: null } : null;
}

/** Renders one payment's receipt and opens the share sheet. */
export async function shareReceiptPdf(paymentId: string, studentId: string, options: FeeDocumentOptions = {}): Promise<void> {
  const includeContact = options.includeContact ?? true;
  const { data: pay, error } = await (includeContact
    ? supabase
        .from("payments")
        .select(
          "id, payment_number, amount_paise, mode, status, offline_reference, provider_payment_ref, cheque_date, notes, paid_at, created_at, property_id, provider, students(full_name, admission_number, phone, email), invoices(invoice_number, billing_period_start, billing_period_end, total_paise, paid_paise, balance_paise, status)",
        )
        .eq("id", paymentId)
        .eq("student_id", studentId)
        .maybeSingle()
    : supabase
        .from("payments")
        .select(
          "id, payment_number, amount_paise, mode, status, offline_reference, provider_payment_ref, cheque_date, notes, paid_at, created_at, property_id, provider, students(full_name, admission_number), invoices(invoice_number, billing_period_start, billing_period_end, total_paise, paid_paise, balance_paise, status)",
        )
        .eq("id", paymentId)
        .eq("student_id", studentId)
        .maybeSingle());
  if (error || !pay) throw new FeeDocumentError("load", error?.message ?? "Payment not found");
  if (!RECEIVED_PAYMENT_STATUSES.includes(pay.status)) {
    throw new FeeDocumentError("notReceived", "A receipt is only issued for a successful payment.");
  }

  const issuer = await loadIssuer(pay.property_id);
  const date = dateIn(issuer.tz);
  const now = new Date().toISOString();
  const student: DocumentStudent | null = pay.students ?? (await studentFromFinanceLabel(studentId));
  const reference = pay.offline_reference || pay.provider_payment_ref;
  const details: Array<[string, string]> = [["Payment method", MODE_LABEL[pay.mode] ?? humanize(pay.mode)]];
  if (reference) details.push([pay.mode === "CHEQUE" ? "Cheque no." : "Reference", reference]);
  if (pay.cheque_date) details.push(["Cheque date", date(pay.cheque_date)]);
  details.push(["Against invoice", pay.invoices?.invoice_number ?? "—"]);

  const studentLines = [
    student?.admission_number ? `Admission no. ${student.admission_number}` : null,
    student?.phone ?? null,
    student?.email ?? null,
  ]
    .filter((l): l is string => !!l)
    .map((l) => `<p class="muted">${esc(l)}</p>`)
    .join("");

  const inv = pay.invoices;
  const invoiceBlock = inv
    ? `<div class="section"><p class="label">Invoice ${esc(inv.invoice_number)} — position as on ${esc(date(now))}</p>
      <table class="grid"><thead><tr><th>Billing period</th><th class="num">Invoice total</th><th class="num">Paid to date</th><th class="num">Balance (INR)</th></tr></thead>
      <tbody><tr><td>${esc(periodLabel(date, inv.billing_period_start, inv.billing_period_end))}</td><td class="num">${money(inv.total_paise)}</td><td class="num">${money(inv.paid_paise)}</td><td class="num">${money(inv.balance_paise)}</td></tr></tbody></table></div>`
    : "";

  const refundedNote =
    pay.status === "CAPTURED"
      ? ""
      : `<div class="alert">${pay.status === "REFUNDED" ? "This payment has since been refunded in full." : "Part of this payment has since been refunded."}</div>`;
  const notes = pay.notes?.trim()
    ? `<div class="section"><p class="label">Notes</p><p>${esc(pay.notes.trim())}</p></div>`
    : "";

  const body = `${header(issuer, "PAYMENT RECEIPT", [
    ["Receipt no.", pay.payment_number],
    ["Date", date(pay.paid_at ?? pay.created_at)],
  ])}
  <div class="cols">
    <div><p class="label">Received from</p><p class="who">${esc(student?.full_name ?? options.residentName ?? "Resident")}</p>${studentLines}</div>
    <div><p class="label">Payment details</p>${kv(details)}</div>
  </div>
  <div class="panel"><span class="amount">INR ${money(pay.amount_paise)}</span><p class="label">Amount received</p><p>${esc(amountInWords(pay.amount_paise))}</p></div>
  ${refundedNote}${invoiceBlock}${notes}`;

  const footer = isSimulatedProvider(pay.provider)
    ? "TEST PAYMENT — not a real receipt. Computer-generated; no signature required."
    : "This is a computer-generated receipt and does not require a signature.";
  await shareHtml(page(body, footer, date(now)), `Receipt-${pay.payment_number}`);
}

// ─── Invoice ────────────────────────────────────────────────────────────────

/** Renders one invoice and opens the share sheet (`options`: see FeeDocumentOptions). */
export async function shareInvoicePdf(invoiceId: string, studentId: string, options: FeeDocumentOptions = {}): Promise<void> {
  const includeContact = options.includeContact ?? true;
  const { data: inv, error } = await (includeContact
    ? supabase
        .from("invoices")
        .select(
          "id, invoice_number, issue_date, due_date, billing_period_start, billing_period_end, status, subtotal_paise, discount_paise, tax_paise, late_fee_paise, total_paise, paid_paise, refunded_paise, balance_paise, gst_invoice, seller_gstin_snapshot, buyer_gstin_snapshot, notes, void_reason, property_id, fee_plan_id, students(full_name, admission_number, phone, email), fee_plans(name), allocations(rooms(room_number), beds(code))",
        )
        .eq("id", invoiceId)
        .eq("student_id", studentId)
        .maybeSingle()
    : supabase
        .from("invoices")
        .select(
          "id, invoice_number, issue_date, due_date, billing_period_start, billing_period_end, status, subtotal_paise, discount_paise, tax_paise, late_fee_paise, total_paise, paid_paise, refunded_paise, balance_paise, gst_invoice, seller_gstin_snapshot, buyer_gstin_snapshot, notes, void_reason, property_id, fee_plan_id, students(full_name, admission_number), fee_plans(name), allocations(rooms(room_number), beds(code))",
        )
        .eq("id", invoiceId)
        .eq("student_id", studentId)
        .maybeSingle());
  if (error || !inv) throw new FeeDocumentError("load", error?.message ?? "Invoice not found");

  const [issuer, paymentsRes] = await Promise.all([
    loadIssuer(inv.property_id, inv.seller_gstin_snapshot),
    supabase
      .from("payments")
      .select("payment_number, paid_at, created_at, mode, amount_paise, status, offline_reference, provider_payment_ref")
      .eq("invoice_id", invoiceId)
      .in("status", [...RECEIVED_PAYMENT_STATUSES])
      .order("created_at", { ascending: true }),
  ]);
  const date = dateIn(issuer.tz);
  const now = new Date().toISOString();
  const isTax = !!inv.gst_invoice;
  const student: DocumentStudent | null = inv.students ?? (await studentFromFinanceLabel(studentId));
  const room = inv.allocations?.rooms?.room_number;
  const bed = inv.allocations?.beds?.code;
  const period = periodLabel(date, inv.billing_period_start, inv.billing_period_end);

  const billTo = [
    student?.admission_number ? `Admission no. ${student.admission_number}` : null,
    room || bed ? [room ? `Room ${room}` : null, bed ? `Bed ${bed}` : null].filter(Boolean).join(", ") : null,
    student?.phone ?? null,
    student?.email ?? null,
    inv.buyer_gstin_snapshot ? `GSTIN: ${inv.buyer_gstin_snapshot}` : null,
  ]
    .filter((l): l is string => !!l)
    .map((l) => `<p class="muted">${esc(l)}</p>`)
    .join("");

  // fee_plans / fee_plan_components are staff-only under RLS: one line for the
  // stored subtotal, never an invented breakdown (web does the same for students).
  const feePlanLabel = inv.fee_plans?.name ?? (inv.fee_plan_id ? null : "One-off charge");
  const facts: Array<[string, string]> = [["Billing period", period]];
  if (feePlanLabel) facts.push(["Fee plan", feePlanLabel]);
  facts.push(["Status", INVOICE_STATUS_LABEL[inv.status] ?? humanize(inv.status)]);

  const lineDescription =
    inv.notes?.trim() || (inv.fee_plans?.name ? `${inv.fee_plans.name} — hostel fees` : "Hostel charges");

  const totals: Array<[string, string, "" | "strong" | "due"]> = [["Subtotal", money(inv.subtotal_paise), ""]];
  if (inv.discount_paise > 0) totals.push(["Discount", `- ${money(inv.discount_paise)}`, ""]);
  if (inv.tax_paise > 0 || isTax) totals.push(["Tax", money(inv.tax_paise), ""]);
  if (inv.late_fee_paise > 0) totals.push(["Late fee", money(inv.late_fee_paise), ""]);
  totals.push(["Total", `INR ${money(inv.total_paise)}`, "strong"]);
  totals.push(["Amount paid", money(inv.paid_paise), ""]);
  if (inv.refunded_paise > 0) totals.push(["Refunded", money(inv.refunded_paise), ""]);
  totals.push(["Balance due", inv.status === "VOID" ? "Not payable" : `INR ${money(inv.balance_paise)}`, "due"]);
  const dueClass = inv.status === "VOID" ? "" : inv.balance_paise > 0 ? "bad" : "good";
  const totalsHtml = `<table class="totals">${totals
    .map(
      ([k, v, kind]) =>
        `<tr class="${kind}"><td>${esc(k)}</td><td class="num ${kind === "due" ? dueClass : ""}">${esc(v)}</td></tr>`,
    )
    .join("")}</table>`;

  const voidBlock =
    inv.status === "VOID"
      ? `<div class="alert">This invoice has been cancelled and is not payable.${inv.void_reason ? `<br /><span class="muted">Reason: ${esc(inv.void_reason)}</span>` : ""}</div>`
      : "";

  const payments = paymentsRes.data ?? [];
  const paymentsBlock =
    payments.length > 0
      ? `<div class="section"><p class="label">Payments received</p><table class="grid"><thead><tr><th>Receipt no.</th><th>Date</th><th>Method</th><th>Reference</th><th class="num">Amount (INR)</th></tr></thead><tbody>${payments
          .map(
            (p) =>
              `<tr><td>${esc(p.payment_number)}</td><td>${esc(date(p.paid_at ?? p.created_at))}</td><td>${esc(MODE_LABEL[p.mode] ?? humanize(p.mode))}</td><td>${esc(p.offline_reference || p.provider_payment_ref || "—")}</td><td class="num">${money(p.amount_paise)}</td></tr>`,
          )
          .join("")}</tbody></table></div>`
      : "";

  const notes =
    inv.notes?.trim() && lineDescription !== inv.notes.trim()
      ? `<div class="section"><p class="label">Notes</p><p>${esc(inv.notes.trim())}</p></div>`
      : "";
  const payNote =
    inv.status !== "VOID" && inv.balance_paise > 0
      ? `<p class="muted section">Please pay the balance of INR ${money(inv.balance_paise)} by ${esc(date(inv.due_date))}. Quote ${esc(inv.invoice_number)} with your payment.</p>`
      : "";

  const body = `${header(issuer, isTax ? "TAX INVOICE" : "INVOICE", [
    ["Invoice no.", inv.invoice_number],
    ["Issue date", date(inv.issue_date)],
    ["Due date", date(inv.due_date)],
  ])}
  <div class="cols">
    <div><p class="label">Billed to</p><p class="who">${esc(student?.full_name ?? options.residentName ?? "Resident")}</p>${billTo}</div>
    <div><p class="label">Invoice details</p>${kv(facts)}</div>
  </div>
  <table class="grid"><thead><tr><th>#</th><th>Description</th><th>Period</th><th class="num">Amount (INR)</th></tr></thead>
  <tbody><tr><td>1</td><td>${esc(lineDescription)}</td><td>${esc(period)}</td><td class="num">${money(inv.subtotal_paise)}</td></tr></tbody></table>
  ${totalsHtml}
  <div class="section"><p class="label">Amount in words</p><p>${esc(amountInWords(inv.total_paise))}</p></div>
  ${voidBlock}${paymentsBlock}${notes}${payNote}`;

  await shareHtml(
    page(body, "This is a computer-generated invoice and does not require a signature.", date(now)),
    `Invoice-${inv.invoice_number}`,
  );
}
