/**
 * What phone alerts bring, per role (V2-PLAN Phase 6 role mapping). Shown
 * by the priming sheet and the Notifications settings screen. Each row is an
 * IN_APP notification that role actually receives (contract §1.5, checked
 * against the live rows), and rows whose notification depends on a
 * permission are dropped when the active workspace lacks it (B1.2 sends a
 * parent GATE_EVENT only with `can_view_gate_events`, etc.), so nothing is
 * promised that never arrives. A footer says that alerts follow what the
 * hostel lets the user see.
 */
import {
  ArrowLeftRight,
  BadgeIndianRupee,
  ClipboardCheck,
  Clock,
  DoorOpen,
  Hourglass,
  IdCard,
  Megaphone,
  MessageSquareWarning,
  MessagesSquare,
  ShieldAlert,
  TimerOff,
  Undo2,
  type LucideIcon,
} from "lucide-react-native";

import type { WorkspaceRole } from "@/features/auth/post-login";
import type { StatusTone } from "@/theme/status";

export interface PushValueItem {
  key: string;
  icon: LucideIcon;
  tone: StatusTone;
  /** i18n keys under `push.value.*`. */
  titleKey: string;
  bodyKey: string;
  /** Permission (`ws.permissions.can` key) without which this alert never comes; null = always. */
  needs: string | null;
}

function item(key: string, icon: LucideIcon, tone: StatusTone, needs: string | null = null): PushValueItem {
  return { key, icon, tone, titleKey: `push.value.${key}.title`, bodyKey: `push.value.${key}.body`, needs };
}

// STUDENT keys: `<module>_<view|edit>` (routing.ts uses the same ones).
const STUDENT: readonly PushValueItem[] = [
  item("passDecision", DoorOpen, "info", "gate_passes_view"),
  item("feesDue", BadgeIndianRupee, "warning", "finance_view"),
  item("complaintUpdate", MessageSquareWarning, "brand", "complaints_view"),
  item("notices", Megaphone, "neutral", "notices_view"),
];

// PARENT keys: the student_guardians flags the B1 / fee / notice senders check.
const PARENT: readonly PushValueItem[] = [
  item("childInOut", ArrowLeftRight, "info", "can_view_gate_events"),
  item("childLate", Clock, "danger", "can_view_gate_events"),
  item("parentFees", BadgeIndianRupee, "warning", "can_pay_fees"),
  item("chat", MessagesSquare, "brand"),
  item("notices", Megaphone, "neutral", "can_view_notices"),
];

// GATE_PASS_REQUESTED, COMPLAINT_ASSIGNED (only complaints assigned to them),
// LATE_ENTRY / GATE_PASS_OVERDUE, KYC_SUBMITTED, CHAT_MESSAGE.
const WARDEN: readonly PushValueItem[] = [
  item("newPass", ClipboardCheck, "info", "gate_any"),
  item("assignedComplaint", MessageSquareWarning, "warning", "complaints"),
  item("lateReturn", Clock, "danger", "gate_any"),
  item("kycSubmitted", IdCard, "brand", "students_view"),
  item("parentChat", MessagesSquare, "neutral"),
];

// COMPLAINT_CREATED, KYC_SUBMITTED, REFUND_PENDING_APPROVAL, GATE_PASS_OVERDUE, and (owner decision
// D-ADMIN-GATE, B23) GATE_PASS_REQUESTED / LATE_ENTRY only when no active warden can act for the
// property (fallback), plus GATE_PASS_ESCALATED for a pass still waiting past the threshold. Every
// request / late return is an opt-in on the Notifications screen (not listed here: off by default).
const ADMIN: readonly PushValueItem[] = [
  item("newComplaint", MessageSquareWarning, "warning"),
  item("kycSubmitted", IdCard, "brand"),
  item("refundPending", Undo2, "info"),
  item("gateFallback", ShieldAlert, "warning"),
  item("passEscalated", Hourglass, "danger"),
  item("overdueReturn", TimerOff, "danger"),
];

// REFUND_APPROVED / _REJECTED for refunds they initiated, NOTICE_BROADCAST.
// Receipts go to the student / guardians and FEE_OVERDUE is SMS only.
const ACCOUNTANT: readonly PushValueItem[] = [
  item("refunds", Undo2, "warning", "refunds"),
  item("notices", Megaphone, "neutral"),
];

function itemsForRole(role: WorkspaceRole | null): readonly PushValueItem[] {
  switch (role) {
    case "STUDENT":
      return STUDENT;
    case "PARENT":
      return PARENT;
    case "WARDEN":
      return WARDEN;
    case "HOSTEL_ADMIN":
      return ADMIN;
    case "ACCOUNTANT":
      return ACCOUNTANT;
    default:
      return [];
  }
}

/**
 * The alert kinds `role` receives with the active workspace's permissions
 * (`can`); empty for Super Admin (no tenant pushes). Without `can`, every
 * kind of the role (used to tell whether the filtered list is complete).
 */
export function pushValueItems(
  role: WorkspaceRole | null,
  can?: (key: string) => boolean,
): readonly PushValueItem[] {
  const all = itemsForRole(role);
  if (!can) return all;
  return all.filter((entry) => entry.needs === null || can(entry.needs));
}
