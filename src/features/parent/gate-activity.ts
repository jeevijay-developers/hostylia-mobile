/**
 * Gate activity of a child (web ParentGateActivityTimeline / GateActivityList):
 * pure rules, no React, no Supabase.
 *
 * - Events are `gate_events` rows the parent may read (RLS `ge_parent_read`:
 *   link + `can_view_gate_events`), already filtered to the selected child.
 * - Days are the PROPERTY's calendar days (plan D6), not the device's: web
 *   groups by the browser day, which is wrong for a parent abroad.
 * - Newest first, inside and across days.
 */
import { propertyDateKey, shiftDateKey } from "@/lib/property-time";

import type { ChildGateEvent } from "./live-status";

/** Web PARENT_GATE_EVENTS_LIMIT: the activity list loads the latest 30 scans. */
export const GATE_ACTIVITY_LIMIT = 30;
/** Upper bound for one month of scans (selected-day card); a child scans ~2-6 times a day. */
export const GATE_MONTH_LIMIT = 400;

export type GateDayGroup = {
  /** Property-local "YYYY-MM-DD". */
  dayKey: string;
  /** "today" / "yesterday" / null (use a formatted date). */
  relative: "today" | "yesterday" | null;
  events: ChildGateEvent[];
};

export function isOutEvent(event: Pick<ChildGateEvent, "direction">): boolean {
  return event.direction === "OUT";
}

/** Groups newest-first events by the property's calendar day. */
export function groupEventsByDay(
  events: readonly ChildGateEvent[],
  todayKey: string,
  tz: string | null,
): GateDayGroup[] {
  const yesterday = shiftDateKey(todayKey, -1);
  const groups: GateDayGroup[] = [];
  for (const event of events) {
    const dayKey = propertyDateKey(event.event_at, tz);
    let group = groups.find((g) => g.dayKey === dayKey);
    if (!group) {
      group = {
        dayKey,
        relative: dayKey === todayKey ? "today" : dayKey === yesterday ? "yesterday" : null,
        events: [],
      };
      groups.push(group);
    }
    group.events.push(event);
  }
  return groups;
}

/** The scans of one property-local day, oldest first (the day reads left → back). */
export function eventsOnDay(events: readonly ChildGateEvent[], dayKey: string, tz: string | null): ChildGateEvent[] {
  return events
    .filter((e) => propertyDateKey(e.event_at, tz) === dayKey)
    .sort((a, b) => new Date(a.event_at).getTime() - new Date(b.event_at).getTime());
}

/** Scans flagged late in a list (each one shows a "Late" pill). */
export function countLate(events: readonly ChildGateEvent[]): number {
  return events.reduce((n, e) => n + (e.is_late ? 1 : 0), 0);
}
