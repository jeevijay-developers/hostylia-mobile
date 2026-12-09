/**
 * Support reads (web src/lib/support-tickets.ts + admin.support.$id.tsx):
 * plain RLS reads with the caller's JWT, always filtered to the tenant,
 * paged and sorted in the database. Tickets belong to the tenant, not a
 * property, so keys are `staffKey(tenantId, null, "support", …)`.
 */
import { keepPreviousData, useInfiniteQuery, useQuery } from "@tanstack/react-query";

import { useBackendCapability } from "@/lib/backend-capabilities";
import { isNotDeployedError, supportTicketThread } from "@/lib/db.pending";
import { supabase } from "@/lib/supabase";

import { staffKey } from "@/features/staff/keys";

import {
  PRIORITY_ORDER,
  prioritySlices,
  SUPPORT_PAGE_SIZE,
  SUPPORT_THREAD_LIMIT,
  supportSearchTerm,
  type SupportAttachment,
  type SupportCounts,
  type SupportFilters,
  type SupportMessage,
  type SupportTicketDetail,
  type SupportTicketRow,
} from "./model";

export class SupportReadError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "SupportReadError";
    this.key = key;
  }
}

export function supportReadErrorKey(error: unknown, fallback: string): string {
  return error instanceof SupportReadError ? error.key : fallback;
}

const LIST_COLUMNS = "id, subject, description, category, priority, status, created_at, updated_at";
const DETAIL_COLUMNS = `${LIST_COLUMNS}, tenant_id, resolution_note, resolved_at, resolved_by, closed_at`;

function baseQuery(tenantId: string, f: SupportFilters, head = false) {
  let q = supabase.from("support_tickets").select(LIST_COLUMNS, { count: "exact", head }).eq("tenant_id", tenantId);
  if (f.status !== "ALL") q = q.eq("status", f.status);
  if (f.priority !== "ALL") q = q.eq("priority", f.priority);
  const term = supportSearchTerm(f.q);
  if (term) q = q.ilike("subject", `%${term}%`);
  return q;
}

interface TicketPage {
  rows: SupportTicketRow[];
  total: number;
  nextOffset: number | undefined;
}

async function fetchPage(tenantId: string, f: SupportFilters, from: number): Promise<TicketPage> {
  const loadError = (m?: string) => new SupportReadError("support.errors.list", m);
  if (f.sort !== "urgent") {
    const column = f.sort === "updated" ? "updated_at" : "created_at";
    const { data, error, count } = await baseQuery(tenantId, f)
      .order(column, { ascending: f.sort === "oldest" })
      .order("id")
      .range(from, from + SUPPORT_PAGE_SIZE - 1);
    if (error) throw loadError(error.message);
    const rows = data ?? [];
    const total = count ?? 0;
    const next = from + rows.length;
    return { rows, total, nextOffset: rows.length === SUPPORT_PAGE_SIZE && next < total ? next : undefined };
  }
  // Urgent first: count each priority bucket, then read the page's slices in order.
  const counts = await Promise.all(PRIORITY_ORDER.map((p) => baseQuery(tenantId, f, true).eq("priority", p)));
  const failed = counts.find((c) => c.error);
  if (failed?.error) throw loadError(failed.error.message);
  const sizes = counts.map((c) => c.count ?? 0);
  const total = sizes.reduce((a, b) => a + b, 0);
  const rows: SupportTicketRow[] = [];
  for (const s of prioritySlices(sizes, from, SUPPORT_PAGE_SIZE)) {
    const { data, error } = await baseQuery(tenantId, f)
      .eq("priority", s.priority)
      .order("created_at", { ascending: false })
      .order("id")
      .range(s.offset, s.offset + s.take - 1);
    if (error) throw loadError(error.message);
    rows.push(...(data ?? []));
  }
  const next = from + rows.length;
  return { rows, total, nextOffset: rows.length === SUPPORT_PAGE_SIZE && next < total ? next : undefined };
}

/** The tenant's tickets, filtered / sorted / paged in the database (FlashList pages). */
export function useSupportTickets(tenantId: string | null, f: SupportFilters) {
  return useInfiniteQuery({
    queryKey: staffKey(tenantId, null, "support", "list", f.q, f.status, f.priority, f.sort),
    enabled: !!tenantId,
    staleTime: 30_000,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    getNextPageParam: (last: TicketPage) => last.nextOffset,
    queryFn: ({ pageParam }) => fetchPage(tenantId ?? "", f, pageParam),
  });
}

/** KPI counts: one head count per status (web useSupportTicketCounts). `waitingForYou` is the nav badge. */
export function useSupportTicketCounts(tenantId: string | null, enabled = true) {
  return useQuery({
    queryKey: staffKey(tenantId, null, "support", "counts"),
    enabled: enabled && !!tenantId,
    staleTime: 60_000,
    // Web nav-badges poll every 2 minutes; support_tickets is not in the realtime publication.
    refetchInterval: 120_000,
    queryFn: async (): Promise<SupportCounts> => {
      const count = (status: string) =>
        supabase
          .from("support_tickets")
          .select("id", { count: "exact", head: true })
          .eq("tenant_id", tenantId ?? "")
          .eq("status", status);
      const res = await Promise.all([count("OPEN"), count("IN_PROGRESS"), count("WAITING_FOR_ADMIN"), count("RESOLVED")]);
      const failed = res.find((r) => r.error);
      if (failed?.error) throw new SupportReadError("support.errors.counts", failed.error.message);
      const [open, inProgress, waitingForYou, resolved] = res.map((r) => r.count ?? 0);
      return { open: open ?? 0, inProgress: inProgress ?? 0, waitingForYou: waitingForYou ?? 0, resolved: resolved ?? 0 };
    },
  });
}

/** One ticket (null = not found or not this admin's tenant). */
export function useSupportTicket(tenantId: string | null, ticketId: string | null) {
  return useQuery({
    queryKey: staffKey(tenantId, null, "support", "ticket", ticketId),
    enabled: !!tenantId && !!ticketId,
    staleTime: 15_000,
    queryFn: async (): Promise<SupportTicketDetail | null> => {
      if (!tenantId || !ticketId) return null;
      const { data, error } = await supabase
        .from("support_tickets")
        .select(DETAIL_COLUMNS)
        .eq("id", ticketId)
        .eq("tenant_id", tenantId)
        .maybeSingle();
      if (error) throw new SupportReadError("support.errors.ticket", error.message);
      return data;
    },
  });
}

/**
 * The conversation, oldest first. With B18 deployed the thread RPC names a
 * colleague's messages; otherwise (or if it is missing after all) the direct
 * read labels them as web does: mine → "You", anyone else → "Hostylia support".
 * Polled every 30 s while open (support_ticket_messages is not realtime).
 */
export function useSupportThread(tenantId: string | null, ticketId: string | null, userId: string | null) {
  const b18 = useBackendCapability("B18");
  const useRpc = b18.status === "available";
  return useQuery({
    queryKey: staffKey(tenantId, null, "support", "thread", ticketId, useRpc ? "rpc" : "direct"),
    enabled: !!tenantId && !!ticketId && b18.status !== "loading",
    staleTime: 10_000,
    refetchInterval: 30_000,
    queryFn: async (): Promise<SupportMessage[]> => {
      if (!ticketId) return [];
      if (useRpc) {
        try {
          const rows = await supportTicketThread(ticketId);
          return rows.slice(-SUPPORT_THREAD_LIMIT).map((r) => ({
            id: r.id,
            author: r.isMine || r.authorKind === "SELF" ? "self" : r.authorKind === "TENANT_ADMIN" ? "colleague" : "support",
            authorName: r.authorKind === "TENANT_ADMIN" ? r.authorName : null,
            message: r.message,
            createdAt: r.createdAt,
          }));
        } catch (e) {
          if (!isNotDeployedError(e)) throw new SupportReadError("support.errors.thread", e instanceof Error ? e.message : undefined);
        }
      }
      const { data, error } = await supabase
        .from("support_ticket_messages")
        .select("id, author_id, message, created_at")
        .eq("ticket_id", ticketId)
        .order("created_at", { ascending: false })
        .limit(SUPPORT_THREAD_LIMIT);
      if (error) throw new SupportReadError("support.errors.thread", error.message);
      return (data ?? [])
        .map((m) => ({
          id: m.id,
          author: m.author_id === userId ? ("self" as const) : ("support" as const),
          authorName: null,
          message: m.message,
          createdAt: m.created_at,
        }))
        .reverse();
    },
  });
}

/** Attachments of the thread's messages (documents, owner_type SUPPORT_TICKET_MESSAGE). */
export function useSupportAttachments(tenantId: string | null, ticketId: string | null, messageIds: readonly string[]) {
  return useQuery({
    queryKey: staffKey(tenantId, null, "support", "attachments", ticketId, messageIds.join(",")),
    enabled: !!tenantId && !!ticketId && messageIds.length > 0,
    staleTime: 30_000,
    queryFn: async (): Promise<SupportAttachment[]> => {
      const out: SupportAttachment[] = [];
      for (let i = 0; i < messageIds.length; i += 100) {
        const { data, error } = await supabase
          .from("documents")
          .select("id, owner_id, storage_bucket, storage_path, original_filename")
          .eq("owner_type", "SUPPORT_TICKET_MESSAGE")
          .is("deleted_at", null)
          .in("owner_id", messageIds.slice(i, i + 100));
        if (error) throw new SupportReadError("support.errors.attachments", error.message);
        for (const d of data ?? []) {
          out.push({ id: d.id, messageId: d.owner_id, bucket: d.storage_bucket, path: d.storage_path, fileName: d.original_filename });
        }
      }
      return out;
    },
  });
}
