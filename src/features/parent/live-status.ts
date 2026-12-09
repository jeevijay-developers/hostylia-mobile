/**
 * Live in/out status of a child (Parent+ extra, V2-PLAN V2): pure rules, no
 * React, no Supabase.
 *
 * Inputs are what a linked guardian with `can_view_gate_events` may read:
 * - the child's latest `gate_events` (RLS `ge_parent_read`), newest first;
 * - the child's recent `gate_passes` (RLS `gp_parent_read`).
 *
 * Rules:
 * - The newest scan decides: OUT → out (since that scan), IN → in.
 * - An ACTIVE pass scanned out after the newest scan (or with no scan
 *   loaded) also counts as out, since `actual_out_at`.
 * - Out past the pass's `expected_in_at` → overdue (the late alert).
 * - IN with `is_late` (curfew or past the pass) on the property's today →
 *   "returned late" (a softer alert).
 * - No scan and no active pass → unknown: the app never claims the child is
 *   inside without a record.
 */

export type GateDirection = "IN" | "OUT";

export interface ChildGateEvent {
  id: string;
  direction: string;
  event_at: string;
  is_late: boolean;
  gate_pass_id: string | null;
}

export interface ChildPassLite {
  id: string;
  status: string;
  pass_number: string;
  expected_in_at: string;
  out_at: string;
  actual_out_at?: string | null;
  actual_in_at?: string | null;
}

export type LiveStatus =
  | {
      kind: "out";
      /** When the child left (scan or pass `actual_out_at`). */
      since: string;
      /** Expected back (the pass's `expected_in_at`), when on a pass. */
      expectedBack: string | null;
      passNumber: string | null;
      isOverdue: boolean;
      /** Minutes past `expectedBack` (0 when not overdue). */
      overdueMinutes: number;
    }
  | {
      kind: "in";
      since: string;
      /** The last return was late (scan `is_late`). */
      wasLate: boolean;
    }
  | { kind: "unknown" };

function ms(iso: string | null | undefined): number {
  if (!iso) return Number.NaN;
  return new Date(iso).getTime();
}

export function deriveLiveStatus(
  events: readonly ChildGateEvent[],
  passes: readonly ChildPassLite[],
  now: number,
): LiveStatus {
  const latest = events[0] ?? null;
  const activePass = passes.find((p) => p.status === "ACTIVE") ?? null;
  const latestMs = latest ? ms(latest.event_at) : Number.NEGATIVE_INFINITY;

  const outFromPass = (pass: ChildPassLite, since: string): LiveStatus => {
    const due = ms(pass.expected_in_at);
    const isOverdue = Number.isFinite(due) && due < now;
    return {
      kind: "out",
      since,
      expectedBack: pass.expected_in_at,
      passNumber: pass.pass_number || null,
      isOverdue,
      overdueMinutes: isOverdue ? Math.floor((now - due) / 60_000) : 0,
    };
  };

  if (latest && latest.direction === "OUT") {
    const pass =
      (latest.gate_pass_id ? passes.find((p) => p.id === latest.gate_pass_id) : undefined) ??
      (activePass && activePass.status === "ACTIVE" ? activePass : undefined);
    if (pass && pass.status === "ACTIVE") return outFromPass(pass, latest.event_at);
    return { kind: "out", since: latest.event_at, expectedBack: null, passNumber: null, isOverdue: false, overdueMinutes: 0 };
  }

  if (activePass) {
    const since = activePass.actual_out_at ?? activePass.out_at;
    if (!latest || ms(since) > latestMs) return outFromPass(activePass, since);
  }

  if (latest && latest.direction === "IN") {
    return { kind: "in", since: latest.event_at, wasLate: latest.is_late };
  }
  return { kind: "unknown" };
}

/** "1 h 25 min" style parts for an overdue duration. */
export function splitMinutes(total: number): { hours: number; minutes: number } {
  const safe = Math.max(0, Math.floor(total));
  return { hours: Math.floor(safe / 60), minutes: safe % 60 };
}
