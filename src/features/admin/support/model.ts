/**
 * Hostylia support (Hostel Admin ↔ Hostylia team): pure ports of web
 * src/lib/support-display.ts and src/lib/support-tickets.ts, plus the B18
 * reply error mapping (V2-BACKEND-CONTRACT §B18).
 *
 * | Action        | Path (caller's JWT)                                                     |
 * |---------------|-------------------------------------------------------------------------|
 * | List / counts | `support_tickets` (support_tickets_select_scoped: HOSTEL_ADMIN of tenant) |
 * | New ticket    | `support_tickets` insert (support_tickets_insert_admin, created_by = me) — web does the same insert with the user's JWT |
 * | Thread        | `support_ticket_messages` (select_scoped, no internal notes); B18 `fn_support_ticket_thread` adds colleague names |
 * | Reply         | B18 `fn_add_support_ticket_reply`; until deployed the contract §5.2 fallback: direct insert, tenant_id read from the ticket row |
 * | Attachment    | `support-ticket-attachments/{tenant}/{ticket}/{message}/{file}` + `documents` row (documents admin all) |
 * | Close         | `fn_close_own_support_ticket` (RESOLVED → CLOSED only)                  |
 *
 * Everything else on a ticket (status, priority, assignment, resolution) is
 * the Hostylia team's (Super Admin), as on web.
 */
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Building2,
  CalendarCheck,
  CircleCheck,
  CircleDot,
  CircleHelp,
  Clock,
  Flame,
  Hourglass,
  Loader,
  LogIn,
  MessageSquareWarning,
  Minus,
  ReceiptIndianRupee,
  Users,
  Wrench,
  type LucideIcon,
} from "lucide-react-native";

import { isNotDeployedError, PendingRpcError } from "@/lib/db.pending";
import {
  supportTicketCategorySchema,
  supportTicketPrioritySchema,
  supportTicketStatusSchema,
  type SupportTicketCategory,
  type SupportTicketPriority,
  type SupportTicketStatus,
} from "@/schemas/support-ticket";
import type { StatusTone } from "@/theme/status";

export const SUPPORT_CATEGORIES = supportTicketCategorySchema.options;
export const SUPPORT_PRIORITIES = supportTicketPrioritySchema.options;
export const SUPPORT_STATUSES = supportTicketStatusSchema.options;

/** Web SUPPORT_PAGE is 10 on a desktop table; the phone list pages 20 at a time. */
export const SUPPORT_PAGE_SIZE = 20;
/** Newest messages shown in one thread (tickets are short conversations). */
export const SUPPORT_THREAD_LIMIT = 500;
export const SUPPORT_ATTACHMENT_BUCKET = "support-ticket-attachments";

export interface Visual {
  tone: StatusTone;
  icon: LucideIcon;
}

export function isSupportStatus(v: string): v is SupportTicketStatus {
  return (SUPPORT_STATUSES as readonly string[]).includes(v);
}
export function isSupportPriority(v: string): v is SupportTicketPriority {
  return (SUPPORT_PRIORITIES as readonly string[]).includes(v);
}
export function isSupportCategory(v: string): v is SupportTicketCategory {
  return (SUPPORT_CATEGORIES as readonly string[]).includes(v);
}

/** Web support-display STATUS (WAITING_FOR_ADMIN reads "Waiting for you" on the admin's side). */
const STATUS_VISUAL: Readonly<Record<SupportTicketStatus, Visual>> = {
  OPEN: { tone: "warning", icon: CircleDot },
  IN_PROGRESS: { tone: "info", icon: Loader },
  WAITING_FOR_ADMIN: { tone: "danger", icon: Hourglass },
  RESOLVED: { tone: "success", icon: CircleCheck },
  CLOSED: { tone: "neutral", icon: CircleCheck },
};

const PRIORITY_VISUAL: Readonly<Record<SupportTicketPriority, Visual>> = {
  LOW: { tone: "neutral", icon: ArrowDown },
  MEDIUM: { tone: "info", icon: Minus },
  HIGH: { tone: "warning", icon: ArrowUp },
  URGENT: { tone: "danger", icon: Flame },
};

const CATEGORY_VISUAL: Readonly<Record<SupportTicketCategory, Visual>> = {
  TECHNICAL_ISSUE: { tone: "neutral", icon: Wrench },
  LOGIN_AUTH: { tone: "info", icon: LogIn },
  FINANCE_BILLING: { tone: "brand", icon: ReceiptIndianRupee },
  GATE_PASS: { tone: "info", icon: Building2 },
  ATTENDANCE: { tone: "brand", icon: CalendarCheck },
  COMPLAINTS: { tone: "warning", icon: MessageSquareWarning },
  REPORTS: { tone: "info", icon: BarChart3 },
  STUDENT_MANAGEMENT: { tone: "brand", icon: Users },
  OTHER: { tone: "neutral", icon: CircleHelp },
};

export function supportStatusVisual(status: string): Visual {
  return isSupportStatus(status) ? STATUS_VISUAL[status] : { tone: "neutral", icon: Clock };
}
export function supportPriorityVisual(priority: string): Visual {
  return isSupportPriority(priority) ? PRIORITY_VISUAL[priority] : { tone: "neutral", icon: Minus };
}
export function supportCategoryVisual(category: string): Visual {
  return isSupportCategory(category) ? CATEGORY_VISUAL[category] : { tone: "neutral", icon: CircleHelp };
}

/** i18n key of a stored value, or null for a value this build does not know (shown as stored). */
export function supportStatusKey(status: string): string | null {
  return isSupportStatus(status) ? `support.status.${status}` : null;
}
export function supportPriorityKey(priority: string): string | null {
  return isSupportPriority(priority) ? `support.priority.${priority}` : null;
}
export function supportCategoryKey(category: string): string | null {
  return isSupportCategory(category) ? `support.category.${category}` : null;
}

/** "#TK-1A2B3C": web ticketReference (first six characters of the id). */
export function ticketReference(id: string): string {
  return `#TK-${id.slice(0, 6).toUpperCase()}`;
}

/** The admin can reply until the ticket is CLOSED (B18 TICKET_CLOSED; web hides the composer). */
export function canReplyToTicket(status: string): boolean {
  return status !== "CLOSED";
}

/** The admin's only status move: RESOLVED → CLOSED (fn_close_own_support_ticket). */
export function canCloseTicket(status: string): boolean {
  return status === "RESOLVED";
}

// ─── List filters / sort (web support-tickets.ts) ────────────────────────────

export type SupportSort = "newest" | "oldest" | "updated" | "urgent";
export const SUPPORT_SORTS: readonly SupportSort[] = ["newest", "oldest", "updated", "urgent"];

export interface SupportFilters {
  q: string;
  status: SupportTicketStatus | "ALL";
  priority: SupportTicketPriority | "ALL";
  sort: SupportSort;
}

export const DEFAULT_SUPPORT_FILTERS: SupportFilters = { q: "", status: "ALL", priority: "ALL", sort: "newest" };

/** Priority is stored as text, so "urgent first" is read bucket by bucket (web PRIORITY_ORDER). */
export const PRIORITY_ORDER: readonly SupportTicketPriority[] = ["URGENT", "HIGH", "MEDIUM", "LOW"];

/** ilike wildcards and PostgREST separators are kept out of the term (web baseQuery). */
export function supportSearchTerm(raw: string): string {
  return raw.replace(/[,()*%\\]/g, " ").trim();
}

export function supportFilterCount(f: SupportFilters): number {
  return (f.status !== "ALL" ? 1 : 0) + (f.priority !== "ALL" ? 1 : 0) + (f.sort !== "newest" ? 1 : 0);
}

/**
 * Splits page `[from, from + size)` of an urgent-first listing into one read
 * per priority bucket (web fetchTickets): `sizes` are the bucket counts in
 * `PRIORITY_ORDER`. Each slice is `{ priority, offset, take }`.
 */
export function prioritySlices(
  sizes: readonly number[],
  from: number,
  size: number,
): Array<{ priority: SupportTicketPriority; offset: number; take: number }> {
  const out: Array<{ priority: SupportTicketPriority; offset: number; take: number }> = [];
  let skip = from;
  let need = size;
  for (let i = 0; i < PRIORITY_ORDER.length && need > 0; i++) {
    const bucket = sizes[i] ?? 0;
    const priority = PRIORITY_ORDER[i];
    if (!priority) continue;
    if (skip >= bucket) {
      skip -= bucket;
      continue;
    }
    const take = Math.min(need, bucket - skip);
    out.push({ priority, offset: skip, take });
    need -= take;
    skip = 0;
  }
  return out;
}

// ─── Rows ────────────────────────────────────────────────────────────────────

export interface SupportTicketRow {
  id: string;
  subject: string;
  description: string;
  category: string;
  priority: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface SupportTicketDetail extends SupportTicketRow {
  tenant_id: string;
  resolution_note: string | null;
  resolved_at: string | null;
  resolved_by: string | null;
  closed_at: string | null;
}

export interface SupportCounts {
  open: number;
  inProgress: number;
  waitingForYou: number;
  resolved: number;
}

export interface SupportAttachment {
  id: string;
  messageId: string;
  bucket: string;
  path: string;
  fileName: string;
}

export interface SupportMessage {
  id: string;
  /** "self" (me), "colleague" (another admin of the tenant, B18 thread only) or "support". */
  author: "self" | "colleague" | "support";
  /** A colleague's name when the B18 thread read supplied it. */
  authorName: string | null;
  message: string;
  createdAt: string;
}

// ─── Errors ──────────────────────────────────────────────────────────────────

export type SupportErrorCode =
  | "notFound"
  | "forbidden"
  | "closed"
  | "messageInvalid"
  | "notResolved"
  | "generic";

/**
 * B18 hints (TICKET_NOT_FOUND / FORBIDDEN / CLOSED, MESSAGE_INVALID), the
 * fn_close_own_support_ticket messages ("Ticket not found", "Only the Hostel
 * Admin…", "Only a RESOLVED ticket…") and RLS refusals (42501) → one code.
 */
export function supportErrorCode(e: unknown): SupportErrorCode {
  if (isNotDeployedError(e)) return "generic";
  const hint = e instanceof PendingRpcError ? e.hint : null;
  const code = typeof e === "object" && e !== null && "code" in e && typeof e.code === "string" ? e.code : null;
  const message = e instanceof Error ? e.message : typeof e === "object" && e !== null && "message" in e && typeof e.message === "string" ? e.message : "";
  if (hint === "TICKET_NOT_FOUND" || /ticket not found/i.test(message) || code === "P0002") return "notFound";
  if (hint === "TICKET_FORBIDDEN" || /only the hostel admin/i.test(message) || code === "42501") return "forbidden";
  if (hint === "TICKET_CLOSED" || code === "23514") return "closed";
  if (hint === "MESSAGE_INVALID" || code === "22023") return "messageInvalid";
  if (/only a resolved ticket/i.test(message)) return "notResolved";
  return "generic";
}
