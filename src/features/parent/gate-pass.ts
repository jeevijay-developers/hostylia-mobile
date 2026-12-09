/**
 * Parent gate-pass rules (web ParentGatePassScreen + gate-pass-labels.ts):
 * pure, no React. Read-only by design: parent approval was removed on web
 * (2026-11-27) and the DB trigger `fn_gate_passes_no_parent_approval`
 * rewrites any PENDING_PARENT to PENDING_WARDEN; parents have no UPDATE
 * policy on `gate_passes` (only `gp_parent_read`). Nothing here writes.
 *
 * Mobile groups the list the way a parent thinks about it:
 * - active: out right now (ACTIVE) or approved and not used yet (APPROVED);
 * - pending: waiting for the warden (PENDING_WARDEN, legacy PENDING_PARENT, DRAFT);
 * - history: closed (COMPLETED, REJECTED, EXPIRED, CANCELLED, unknown).
 */
import type { TFunction } from "i18next";

import { isOverduePass, isPendingPass, type StudentPass } from "@/features/gate-pass/model";

export type ParentPassGroup = "active" | "pending" | "history";

export function parentPassGroup(status: string): ParentPassGroup {
  if (status === "ACTIVE" || status === "APPROVED") return "active";
  if (isPendingPass(status) || status === "DRAFT") return "pending";
  return "history";
}

export type GroupedPasses<T extends StudentPass> = Record<ParentPassGroup, T[]>;

/** Splits newest-first passes into the three groups (order kept; ACTIVE before APPROVED). */
export function groupParentPasses<T extends StudentPass>(passes: readonly T[]): GroupedPasses<T> {
  const groups: GroupedPasses<T> = { active: [], pending: [], history: [] };
  for (const pass of passes) groups[parentPassGroup(pass.status)].push(pass);
  groups.active.sort((a, b) => (a.status === b.status ? 0 : a.status === "ACTIVE" ? -1 : 1));
  return groups;
}

/** Web COLLAPSED_ROWS: history rows shown before "Show all". */
export const HISTORY_COLLAPSED = 5;

/** Status heading of the parent pass detail, third person. */
export function parentPassTitle(pass: StudentPass, firstName: string, t: TFunction, now: number = Date.now()): string {
  if (isOverduePass(pass, now)) return t("parentGatePass.title.overdue", { name: firstName });
  switch (pass.status) {
    case "DRAFT":
      return t("parentGatePass.title.draft");
    case "PENDING_WARDEN":
    case "PENDING_PARENT":
      return t("parentGatePass.title.pending");
    case "APPROVED":
      return t("parentGatePass.title.approved");
    case "ACTIVE":
      return t("parentGatePass.title.active", { name: firstName });
    case "COMPLETED":
      return t("parentGatePass.title.completed", { name: firstName });
    case "REJECTED":
      return t("parentGatePass.title.rejected");
    case "EXPIRED":
      return t("parentGatePass.title.expired");
    case "CANCELLED":
      return t("parentGatePass.title.cancelled");
    default:
      return t("parentGatePass.title.unknown");
  }
}

/** One-line explanation under the heading (web gatePassStatusDescription, for the parent). */
export function parentPassDescription(pass: StudentPass, firstName: string, t: TFunction): string {
  switch (pass.status) {
    case "DRAFT":
      return t("parentGatePass.describe.draft", { name: firstName });
    case "PENDING_WARDEN":
    case "PENDING_PARENT":
      return t("parentGatePass.describe.pending");
    case "APPROVED":
      return t("parentGatePass.describe.approved", { name: firstName });
    case "ACTIVE":
      return t("parentGatePass.describe.active", { name: firstName });
    case "COMPLETED":
      return t("parentGatePass.describe.completed", { name: firstName });
    case "REJECTED": {
      const reason = pass.decision_reason?.trim();
      return reason ? t("parentGatePass.describe.rejectedReason", { reason }) : t("parentGatePass.describe.rejected");
    }
    case "EXPIRED":
      return t("parentGatePass.describe.expired");
    case "CANCELLED":
      return t("parentGatePass.describe.cancelled", { name: firstName });
    default:
      return t("parentGatePass.describe.unknown");
  }
}
