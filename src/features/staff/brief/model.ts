/**
 * Pure Brief rules (no React), ported from web:
 * - attendance counts with "unmarked = present" (WardenBriefScreen);
 * - complaint SLA state (src/lib/complaint.ts slaMeta), translated;
 * - pending gate pass pill (PendingGatePassesPanel.pendingStatus);
 * - greeting by the hour on the property clock.
 */
import type { TFunction } from "i18next";
import {
  CircleCheck,
  Clock,
  Hourglass,
  TriangleAlert,
  UserRound,
  type LucideIcon,
} from "lucide-react-native";

import type { StatusTone } from "@/theme/status";

import type { AttendanceDayRow } from "../shared/today";

export interface AttendanceCounts {
  PRESENT: number;
  ABSENT: number;
  LATE: number;
  ON_LEAVE: number;
}

/**
 * Web WardenBriefScreen: count today's rows per status, then every active
 * student without a row today counts as present
 * (`PRESENT += max(0, activeStudents - distinct marked students)`).
 */
export function attendanceCounts(rows: readonly AttendanceDayRow[], activeStudents: number): AttendanceCounts {
  const counts: AttendanceCounts = { PRESENT: 0, ABSENT: 0, LATE: 0, ON_LEAVE: 0 };
  const seen = new Set<string>();
  for (const a of rows) {
    if (a.status === "PRESENT" || a.status === "ABSENT" || a.status === "LATE" || a.status === "ON_LEAVE") {
      counts[a.status] += 1;
    }
    seen.add(a.student_id);
  }
  counts.PRESENT += Math.max(0, activeStudents - seen.size);
  return counts;
}

// ─── Durations ──────────────────────────────────────────────────────────────

/** Web `formatMinutes`: "45m", "3h 20m", "2d 4h" (units translated). */
export function formatDurationShort(totalMinutes: number, t: TFunction): string {
  const m = Math.max(0, Math.round(totalMinutes));
  if (m < 60) return t("staff.duration.m", { m });
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h < 24) return rem ? t("staff.duration.hm", { h, m: rem }) : t("staff.duration.h", { h });
  const d = Math.floor(h / 24);
  const hRem = h % 24;
  return hRem ? t("staff.duration.dh", { d, h: hRem }) : t("staff.duration.d", { d });
}

// ─── Complaint SLA ──────────────────────────────────────────────────────────

export interface SlaVisual {
  tone: StatusTone;
  icon: LucideIcon;
  label: string;
}

/**
 * Web slaMeta for a pending complaint: breached when `sla_breached_at` is set
 * or the due time passed ("SLA breached 3h ago"); otherwise "SLA in 45m",
 * warning under an hour.
 */
export function complaintSla(
  c: { status: string; slaDueAt: string; slaBreachedAt: string | null },
  t: TFunction,
  now: number,
): SlaVisual {
  if (c.status === "RESOLVED" || c.status === "CLOSED" || c.status === "CANCELLED") {
    return { tone: "success", icon: CircleCheck, label: t("staff.sla.closed") };
  }
  const dueMs = new Date(c.slaDueAt).getTime() - now;
  if (c.slaBreachedAt || dueMs < 0) {
    return {
      tone: "danger",
      icon: TriangleAlert,
      label: t("staff.sla.breached", { time: formatDurationShort(-dueMs / 60_000, t) }),
    };
  }
  const mins = Math.round(dueMs / 60_000);
  return {
    tone: mins < 60 ? "warning" : "success",
    icon: Clock,
    label: t("staff.sla.dueIn", { time: formatDurationShort(mins, t) }),
  };
}

// ─── Gate passes ────────────────────────────────────────────────────────────

/** Web pendingStatus: icon + text, never colour alone. */
export function pendingPassVisual(status: string, t: TFunction): { tone: StatusTone; icon: LucideIcon; label: string } {
  if (status === "PENDING_PARENT") return { tone: "info", icon: UserRound, label: t("staff.brief.passAwaitingParent") };
  return { tone: "warning", icon: Hourglass, label: t("staff.brief.passNeedsApproval") };
}

/** Whole hours past `expectedIso` (0 in the first hour). */
export function hoursLate(expectedIso: string, now: number): number {
  return Math.max(0, Math.floor((now - new Date(expectedIso).getTime()) / 3_600_000));
}

// ─── Greeting ───────────────────────────────────────────────────────────────

export function greetingKey(hour: number): string {
  if (hour >= 5 && hour < 12) return "studentHome.greeting.morning";
  if (hour >= 12 && hour < 17) return "studentHome.greeting.afternoon";
  if (hour >= 17 && hour < 21) return "studentHome.greeting.evening";
  return "studentHome.greeting.night";
}

/** First word of a display name ("" when none), as web BriefGreeting. */
export function firstName(fullName: string | null | undefined): string {
  return (fullName ?? "").trim().split(/\s+/)[0] ?? "";
}
