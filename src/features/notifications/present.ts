/**
 * How a notification reads in the inbox: translated title, one-line body,
 * type label, relative time, and a category icon with a status tone (status
 * is always colour + icon). Server payloads carry English `title`/`body`
 * written by triggers and Edge Functions; those are shown as-is (they name
 * the student, complaint, amount…), and the type label is translated.
 */
import {
  AlarmClock,
  MessagesSquare,
  Bell,
  CalendarDays,
  CreditCard,
  DoorClosed,
  DoorOpen,
  IndianRupee,
  LifeBuoy,
  Megaphone,
  MessageSquareWarning,
  QrCode,
  ShieldCheck,
  Undo2,
  UserPlus,
  type LucideIcon,
} from "lucide-react-native";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { useFormatters } from "@/lib/format";
import type { AppNotificationRow } from "@/lib/notifications";
import type { StatusTone } from "@/theme/status";

import { notificationKind } from "./routing";

/** Event types with a label under `inbox.types.*` (English only, D-EN). */
const KNOWN_TYPES = new Set([
  "NOTICE_BROADCAST",
  "FEE_REMINDER",
  "FEE_OVERDUE",
  "PAYMENT_RECEIPT",
  "REFUND_PENDING_APPROVAL",
  "REFUND_APPROVED",
  "REFUND_REJECTED",
  "COMPLAINT_CREATED",
  "COMPLAINT_RESOLVED",
  "COMPLAINT_RESOLVED_SUBMITTER",
  "COMPLAINT_MESSAGE",
  "COMPLAINT_SLA_BREACH",
  "GATE_PASS_REQUESTED",
  "GATE_PASS_APPROVED",
  "GATE_PASS_OVERDUE",
  "GATE_PASS_ESCALATED",
  "VISITOR_GATE",
  "KYC_APPROVED",
  "KYC_REJECTED",
  "LEAVE_REQUEST_SUBMITTED",
  "LEAVE_REQUEST_APPROVED",
  "MOVE_OUT_NOTICE_SUBMITTED",
  "MOVE_OUT_COMPLETED",
  "STAFF_INVITE",
  "SUPPORT_SESSION_STARTED",
  "SUPPORT_TICKET_RESOLVED",
  "GATE_PASS_REJECTED",
  "GATE_EVENT",
  "LATE_ENTRY",
  "KYC_SUBMITTED",
  "LEAVE_REQUEST_REJECTED",
  "CHAT_MESSAGE",
  "COMPLAINT_ASSIGNED",
  "REFUND_PENDING_VERIFICATION",
  "REFUND_COMPLETED",
  "REFUND_FAILED",
  // B24 (20261208092100).
  "PAYMENT_RECEIVED",
  "SUBSCRIPTION_EXPIRING",
  "SUBSCRIPTION_EXPIRED",
  "GUARDIAN_LINK_REVIEW",
  // Online payment that staff must check (20261226090000 fn_flag_payment_for_review).
  "PAYMENT_NEEDS_RECONCILIATION",
  // Gateway health alert to super admins (20261226090000 fn_alert_payment_capture_health).
  "PAYMENT_CAPTURE_ALERT",
]);

const DANGER = new Set([
  "FEE_OVERDUE",
  "COMPLAINT_SLA_BREACH",
  "GATE_PASS_OVERDUE",
  // B23 (D-ADMIN-GATE): a pass still waiting for a warden past the property's threshold (admins).
  "GATE_PASS_ESCALATED",
  "GATE_PASS_REJECTED",
  "KYC_REJECTED",
  "REFUND_REJECTED",
  "LEAVE_REQUEST_REJECTED",
  "REFUND_FAILED",
  "SUBSCRIPTION_EXPIRED",
]);
const WARNING = new Set([
  "FEE_REMINDER",
  "REFUND_PENDING_APPROVAL",
  "GATE_PASS_REQUESTED",
  "LEAVE_REQUEST_SUBMITTED",
  "MOVE_OUT_NOTICE_SUBMITTED",
  "LATE_ENTRY",
  "KYC_SUBMITTED",
  "COMPLAINT_ASSIGNED",
  "REFUND_PENDING_VERIFICATION",
  "SUBSCRIPTION_EXPIRING",
  // D-TAKEOVER: a parent's phone matched a guardian linked to another login (resolved on the web).
  "GUARDIAN_LINK_REVIEW",
  "PAYMENT_NEEDS_RECONCILIATION",
  "PAYMENT_CAPTURE_ALERT",
]);
const SUCCESS = new Set([
  "PAYMENT_RECEIPT",
  "REFUND_APPROVED",
  "COMPLAINT_RESOLVED",
  "COMPLAINT_RESOLVED_SUBMITTER",
  "GATE_PASS_APPROVED",
  "KYC_APPROVED",
  "LEAVE_REQUEST_APPROVED",
  "SUPPORT_TICKET_RESOLVED",
  "REFUND_COMPLETED",
  "PAYMENT_RECEIVED",
]);

export function notificationTone(row: AppNotificationRow): StatusTone {
  const event = row.event_type;
  if (DANGER.has(event)) return "danger";
  if (WARNING.has(event)) return "warning";
  if (SUCCESS.has(event)) return "success";
  return "info";
}

export function notificationIcon(row: AppNotificationRow): LucideIcon {
  const event = row.event_type;
  if (event.startsWith("KYC_")) return ShieldCheck;
  if (event.startsWith("LEAVE_")) return CalendarDays;
  if (event.startsWith("MOVE_OUT_")) return DoorClosed;
  if (event === "STAFF_INVITE") return UserPlus;
  if (event.startsWith("SUPPORT_")) return LifeBuoy;
  switch (notificationKind(row)) {
    case "complaint":
      return MessageSquareWarning;
    case "gatePass":
      return QrCode;
    case "visitor":
      return DoorOpen;
    case "gateEvent":
      return row.event_type === "LATE_ENTRY" ? AlarmClock : DoorOpen;
    case "overdue":
      return QrCode;
    case "chat":
      return MessagesSquare;
    case "refund":
      return Undo2;
    case "payment":
      return CreditCard;
    case "fee":
      return IndianRupee;
    case "notice":
      return Megaphone;
    default:
      return Bell;
  }
}

function humanise(value: string): string {
  return value
    .toLowerCase()
    .replace(/_/g, " ")
    .replace(/^\w/, (c) => c.toUpperCase());
}

function text(payload: Record<string, unknown>, key: string): string | null {
  const value = payload[key];
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export interface NotificationPresentation {
  title: string;
  body: string;
  typeLabel: string;
  tone: StatusTone;
  icon: LucideIcon;
}

/** Presentation helpers (English copy from en.json, D-EN). */
export function useNotificationPresenter() {
  const { t } = useTranslation();
  // en-IN on the device clock: the inbox is shared by every role, and an
  // admin's rows can span several properties.
  const fmt = useFormatters();

  const typeLabel = useCallback(
    (row: AppNotificationRow) =>
      KNOWN_TYPES.has(row.event_type)
        ? t(`inbox.types.${row.event_type}`)
        : humanise(row.event_type || row.template_key),
    [t],
  );

  const present = useCallback(
    (row: AppNotificationRow): NotificationPresentation => {
      const p = row.payload ?? {};
      const label = typeLabel(row);
      const reference =
        (text(p, "complaint_number") && t("inbox.ref.complaint", { ref: text(p, "complaint_number") })) ||
        (text(p, "pass_number") && t("inbox.ref.pass", { ref: text(p, "pass_number") })) ||
        (text(p, "invoice_number") && t("inbox.ref.invoice", { ref: text(p, "invoice_number") })) ||
        (text(p, "refund_number") && t("inbox.ref.refund", { ref: text(p, "refund_number") })) ||
        (text(p, "payment_number") && t("inbox.ref.payment", { ref: text(p, "payment_number") })) ||
        "";
      const title = text(p, "title") ?? label;
      const body = text(p, "body") ?? text(p, "message_preview") ?? reference;
      return { title, body, typeLabel: label, tone: notificationTone(row), icon: notificationIcon(row) };
    },
    [t, typeLabel],
  );

  /** "Just now", "5m ago", "3h ago", "2d ago", then the date. */
  const relativeTime = useCallback(
    (iso: string, now: number = Date.now()) => {
      const then = new Date(iso).getTime();
      if (Number.isNaN(then)) return "";
      const minutes = Math.max(0, Math.floor((now - then) / 60_000));
      if (minutes < 1) return t("inbox.time.justNow");
      if (minutes < 60) return t("inbox.time.minutes", { n: minutes });
      const hours = Math.floor(minutes / 60);
      if (hours < 24) return t("inbox.time.hours", { n: hours });
      const days = Math.floor(hours / 24);
      if (days < 7) return t("inbox.time.days", { n: days });
      return new Date(then).getFullYear() === new Date(now).getFullYear() ? fmt.dayMonth(iso) : fmt.date(iso);
    },
    [fmt, t],
  );

  /** Full timestamp for the detail sheet ("8 Dec, 6:30 pm"; with the year when not this year). */
  const fullTime = useCallback(
    (iso: string) => {
      const then = new Date(iso);
      if (Number.isNaN(then.getTime())) return "";
      return then.getFullYear() === new Date().getFullYear()
        ? fmt.dateTime(iso)
        : `${fmt.date(iso)}, ${fmt.time(iso)}`;
    },
    [fmt],
  );

  return { present, relativeTime, fullTime, typeLabel };
}
