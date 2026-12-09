/**
 * How an activity item reads and looks (web ActivityIcon + the English
 * strings of warden-activity.ts, translated). Icon + tone per kind; the
 * title is the event, the detail its subject.
 */
import type { TFunction } from "i18next";
import {
  CalendarCheck,
  CircleCheck,
  DoorOpen,
  MessageSquareWarning,
  Ticket,
  Utensils,
  type LucideIcon,
} from "lucide-react-native";

import type { StatusTone } from "@/theme/status";

import type { ActivityItem, ActivityKind } from "./queries";

export const ACTIVITY_VISUAL: Readonly<Record<ActivityKind, { icon: LucideIcon; tone: StatusTone }>> = {
  attendance: { icon: CalendarCheck, tone: "success" },
  complaintResolved: { icon: CircleCheck, tone: "success" },
  complaintUpdated: { icon: MessageSquareWarning, tone: "warning" },
  passApproved: { icon: DoorOpen, tone: "info" },
  passRequested: { icon: Ticket, tone: "brand" },
  menuPublished: { icon: Utensils, tone: "brand" },
};

export function describeActivity(t: TFunction, item: ActivityItem): { title: string; detail: string } {
  const title = t(`staff.activity.kinds.${item.kind}`);
  switch (item.kind) {
    case "attendance":
      return { title, detail: t("staff.activity.marked", { count: item.count ?? 0 }) };
    case "complaintResolved":
    case "complaintUpdated":
      return { title, detail: [item.ref, item.title].filter(Boolean).join(" · ") };
    case "passApproved":
      return { title, detail: item.ref ?? "" };
    case "passRequested":
      return { title, detail: [item.ref, item.name].filter(Boolean).join(" · ") };
    case "menuPublished": {
      const meal = item.meal ? t(`mess.meal.${item.meal}`, { defaultValue: item.meal }) : "";
      return { title, detail: [meal, item.title].filter(Boolean).join(" · ") };
    }
  }
}

/** Web /warden/activity filter tabs (category per kind). */
export const ACTIVITY_FILTERS = ["all", "attendance", "complaints", "gate", "mess"] as const;
export type ActivityFilter = (typeof ACTIVITY_FILTERS)[number];

const KIND_CATEGORY: Readonly<Record<ActivityKind, Exclude<ActivityFilter, "all">>> = {
  attendance: "attendance",
  complaintResolved: "complaints",
  complaintUpdated: "complaints",
  passApproved: "gate",
  passRequested: "gate",
  menuPublished: "mess",
};

export function activityCategory(kind: ActivityKind): Exclude<ActivityFilter, "all"> {
  return KIND_CATEGORY[kind];
}

export function filterActivity(items: readonly ActivityItem[], filter: ActivityFilter): ActivityItem[] {
  return filter === "all" ? [...items] : items.filter((i) => KIND_CATEGORY[i.kind] === filter);
}

export function activityCounts(items: readonly ActivityItem[]): Record<ActivityFilter, number> {
  const out: Record<ActivityFilter, number> = { all: items.length, attendance: 0, complaints: 0, gate: 0, mess: 0 };
  for (const i of items) out[KIND_CATEGORY[i.kind]] += 1;
  return out;
}
