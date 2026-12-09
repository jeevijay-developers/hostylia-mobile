/**
 * Child display helpers (web `child-format.ts`), translated. Placement is
 * only ever shown with `can_view_room_allocation` (the `rooms parent read`
 * RLS returns no room otherwise; the flag is checked here as well, so a
 * bed code is never shown without it).
 */
import type { TFunction } from "i18next";

import type { ParentChild } from "@/lib/parent";

export function firstNameOf(name: string | null | undefined): string {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}

/** "Room 204 · Bed A", the hostel name without a room, or null (not allowed / nothing to show). */
export function childPlacementLine(child: ParentChild, t: TFunction): string | null {
  if (!child.can_view_room_allocation) return child.property_name || null;
  if (child.room_number) {
    return child.bed_code
      ? t("parentScope.placement.roomBed", { room: child.room_number, bed: child.bed_code })
      : t("parentScope.placement.room", { room: child.room_number });
  }
  return child.property_name || null;
}

/** "204 · Bed A" for the hero strip's Room cell (null when not allowed or not allocated). */
export function childRoomValue(child: ParentChild, t: TFunction): string | null {
  if (!child.can_view_room_allocation || !child.room_number) return null;
  return child.bed_code
    ? t("parentScope.placement.roomValue", { room: child.room_number, bed: child.bed_code })
    : child.room_number;
}

/** "Block A · Floor 2" (null when not allowed or unknown). */
export function childBlockValue(child: ParentChild): string | null {
  if (!child.can_view_room_allocation) return null;
  const parts = [child.block_name, child.floor_name].filter((v): v is string => !!v && v.trim().length > 0);
  return parts.length > 0 ? parts.join(" · ") : null;
}
