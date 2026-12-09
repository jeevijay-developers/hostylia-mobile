/**
 * Live staff data: ONE realtime channel per staff shell (unique topic per
 * mount, removed on unmount) on the active property's gate passes,
 * complaints, gate events, attendance, notices, messages, students and
 * invoices (all
 * in the `supabase_realtime` publication). Web refreshes the Brief live from gate passes and
 * complaints; gate events (late returns) and attendance (a roster save on
 * another device) are added so every Brief number follows.
 *
 * `StaffLiveScope` wraps a role's tabs; modules call `useStaffRealtime`, which
 * is a no-op under a live scope and opens its own channel elsewhere (e.g. a
 * module mounted outside a shell). Invalidations are debounced per domain
 * because a roster save emits one event per row. `notices` is in the
 * publication (RLS-filtered, staff read every audience).
 *
 * B24 (20261208092100) adds leave requests, KYC documents, mess, rooms / beds,
 * refunds, payments, visitors, allocations and the staff roster to the
 * publication. Those sources ride a SECOND channel that opens only once the
 * B24 capability is live: Realtime refuses a channel that names a table outside
 * the publication, and that must never take the core channel down with it.
 * Before B24 those lists keep refreshing on focus, pull and after a write.
 */
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createContext, use, useEffect, useId, useRef, type ReactNode } from "react";

import { nextChannelSuffix, useRealtimeGate } from "@/lib/app-active";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { supabase } from "@/lib/supabase";

import { invalidateStaffDomains, type StaffDomain } from "../keys";

export type StaffRealtimeTable =
  | "gate_passes"
  | "complaints"
  | "gate_events"
  | "attendance"
  | "notices"
  | "messages"
  | "students"
  | "invoices"
  | B24RealtimeTable;

/** Published by B24; listened to only when that capability is live. */
type B24RealtimeTable =
  | "complaint_comments"
  | "leave_requests"
  | "documents"
  | "mess_menus"
  | "mess_menu_items"
  | "mess_feedback"
  | "rooms"
  | "beds"
  | "refunds"
  | "payments"
  | "visitors"
  | "allocations"
  | "property_staff"
  | "property_staff_attendance";

type RealtimeSource = {
  table: StaffRealtimeTable;
  event: "*" | "INSERT";
  domains: readonly StaffDomain[];
};

/** Realtime source → the staff domains it refreshes. */
const REALTIME_TABLES: readonly RealtimeSource[] = [
  // A pass closing or an OUT / IN scan changes who is out on a pass (the roster lock).
  { table: "gate_passes", event: "*", domains: ["gate-passes", "out-pass"] },
  { table: "complaints", event: "*", domains: ["complaints"] },
  // `visitors` is not in the realtime publication: a visitor check IN / OUT
  // always writes a gate event first, so that event refreshes the visitor lists.
  { table: "gate_events", event: "INSERT", domains: ["gate-events", "out-pass", "visitors"] },
  { table: "attendance", event: "*", domains: ["attendance"] },
  // The cron publishing a scheduled notice, the expiry job and another staff
  // member's edits move notices between Active / Scheduled / Archived.
  { table: "notices", event: "*", domains: ["notices"] },
  // A new chat message (RLS: only conversations the staff member takes part
  // in) refreshes the inbox order, previews and unread counts. The open
  // thread also listens on its own conversation for instant delivery.
  { table: "messages", event: "INSERT", domains: ["messages"] },
  // Another reviewer's verify / reject / give notice / edit moves the
  // directory, the student detail and the move-out list. (`documents` is not
  // in the publication: KYC counts refresh on focus, pull and after a decision.)
  { table: "students", event: "*", domains: ["students", "move-out"] },
  // A captured payment, a new invoice or a void moves the invoice row
  // (`payments` is not in the publication): finance views, the dashboard's
  // collections and the dues aging follow it (RLS: invoice readers only).
  { table: "invoices", event: "*", domains: ["finance", "reports"] },
];

/**
 * B24 sources (all carry property_id; RLS still decides which rows a staff
 * member receives). Support tickets are tenant-level and stay on their poll.
 */
const B24_REALTIME_TABLES: readonly RealtimeSource[] = [
  // A comment from the student, another staff member or the system timeline.
  { table: "complaint_comments", event: "INSERT", domains: ["complaints"] },
  // A new / decided / cancelled leave moves the review lists and the roster's leave lock.
  { table: "leave_requests", event: "*", domains: ["leave", "attendance"] },
  // An upload or another reviewer's KYC decision.
  { table: "documents", event: "*", domains: ["kyc", "students"] },
  { table: "mess_menus", event: "*", domains: ["mess-menus"] },
  { table: "mess_menu_items", event: "*", domains: ["mess-menus"] },
  { table: "mess_feedback", event: "*", domains: ["mess-menus"] },
  { table: "rooms", event: "*", domains: ["vacancy"] },
  { table: "beds", event: "*", domains: ["vacancy"] },
  { table: "refunds", event: "*", domains: ["refunds", "finance"] },
  // Webhook-captured online payments and other devices' cash entries.
  { table: "payments", event: "*", domains: ["finance", "reports", "dashboard"] },
  { table: "visitors", event: "*", domains: ["visitors"] },
  // Admission, bed change and move-out.
  { table: "allocations", event: "*", domains: ["students", "vacancy", "move-out"] },
  { table: "property_staff", event: "*", domains: ["staff-roster"] },
  { table: "property_staff_attendance", event: "*", domains: ["staff-roster"] },
];

/**
 * Resume catch-up, coalesced: the shell's core and B24 channels (and any
 * module channel) share domains, so they refetch each domain once.
 */
const resumeDomains = new Set<StaffDomain>();
let resumeFlush: ReturnType<typeof setTimeout> | null = null;
function scheduleResumeRefresh(qc: QueryClient, domains: Iterable<StaffDomain>): void {
  for (const d of domains) resumeDomains.add(d);
  if (resumeFlush) return;
  resumeFlush = setTimeout(() => {
    resumeFlush = null;
    const list = [...resumeDomains];
    resumeDomains.clear();
    if (list.length > 0) void invalidateStaffDomains(qc, list);
  }, 0);
}

/**
 * `tables`: only these sources (e.g. the read-only accountant portal listens
 * to `invoices` alone); omitted = every source above.
 */
function useStaffChannel(propertyId: string | null, enabled: boolean, tables?: readonly StaffRealtimeTable[]) {
  const b24 = useBackendCapability("B24").status === "available";
  useStaffSourceChannel("core", REALTIME_TABLES, propertyId, enabled, tables);
  useStaffSourceChannel("b24", B24_REALTIME_TABLES, propertyId, enabled && b24, tables);
}

function useStaffSourceChannel(
  name: string,
  sources: readonly RealtimeSource[],
  propertyId: string | null,
  enabled: boolean,
  tables?: readonly StaffRealtimeTable[],
) {
  const qc = useQueryClient();
  const instanceId = useId();
  const pending = useRef(new Set<StaffDomain>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const tableKey = tables ? tables.join(",") : "*";

  // Closed in the background (its cleanup runs); resuming reopens it and
  // refetches every domain it feeds, since events were missed meanwhile.
  const isActive = useRealtimeGate(() => {
    if (!propertyId || !enabled) return;
    const only = tableKey === "*" ? null : new Set(tableKey.split(","));
    const domains: StaffDomain[] = [];
    for (const source of sources) {
      if (only && !only.has(source.table)) continue;
      domains.push(...source.domains);
    }
    scheduleResumeRefresh(qc, domains);
  });

  useEffect(() => {
    if (!propertyId || !enabled || !isActive) return;
    const only = tableKey === "*" ? null : new Set(tableKey.split(","));
    const flush = () => {
      timer.current = null;
      const domains = [...pending.current];
      pending.current.clear();
      if (domains.length > 0) void invalidateStaffDomains(qc, domains);
    };
    const schedule = (domains: readonly StaffDomain[]) => {
      for (const d of domains) pending.current.add(d);
      if (!timer.current) timer.current = setTimeout(flush, 400);
    };
    const wanted = sources.filter((s) => !only || only.has(s.table));
    if (wanted.length === 0) return;
    let channel = supabase.channel(`staff-live-${name}-${propertyId}-${instanceId}-${nextChannelSuffix()}`);
    for (const source of wanted) {
      channel = channel.on(
        "postgres_changes",
        { event: source.event, schema: "public", table: source.table, filter: `property_id=eq.${propertyId}` },
        () => schedule(source.domains),
      );
    }
    channel.subscribe();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      pending.current.clear();
      void supabase.removeChannel(channel);
    };
  }, [name, sources, propertyId, enabled, isActive, qc, instanceId, tableKey]);
}

const StaffLiveContext = createContext<string | null>(null);

/**
 * Opens the shell's channel for `propertyId` and covers every module below it
 * (`tables` narrows the sources, see useStaffChannel).
 */
export function StaffLiveScope({
  propertyId,
  tables,
  children,
}: {
  propertyId: string | null;
  tables?: readonly StaffRealtimeTable[];
  children: ReactNode;
}) {
  useStaffChannel(propertyId, true, tables);
  return <StaffLiveContext value={propertyId}>{children}</StaffLiveContext>;
}

/** Live refresh for a module: covered by the shell's StaffLiveScope, else its own channel. */
export function useStaffRealtime(propertyId: string | null) {
  const covered = use(StaffLiveContext);
  useStaffChannel(propertyId, covered !== propertyId);
}
