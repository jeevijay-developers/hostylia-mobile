/**
 * Vacancy rules (web Rooms & Beds board): room state per web RoomsBedsBoard
 * `roomState`, room type labels, paging, and the bed status change (web
 * BedStatusDialog: VACANT ⇄ MAINTENANCE / BLOCKED, `rooms_beds_edit`).
 * Creating rooms / beds stays on web (structure setup, V2-PLAN §9).
 *
 * Gate: `rooms_beds_view` for wardens (V13); RLS on rooms / beds / floors is
 * `can_view_rooms_beds`, so the module and the reads agree.
 */
import { Ban, BedDouble, CircleMinus, Users, Wrench, type LucideIcon } from "lucide-react-native";

import type { StatusTone } from "@/theme/status";

export const VACANCY_PAGE_SIZE = 20;

export type VacancyView = "beds" | "rooms";

export const ROOM_TYPES = ["SINGLE", "DOUBLE", "TRIPLE", "DORM", "CUSTOM"] as const;
export type RoomType = (typeof ROOM_TYPES)[number];

export function isRoomType(v: string): v is RoomType {
  return (ROOM_TYPES as readonly string[]).includes(v);
}

export type RoomStateKey = "MAINTENANCE" | "BLOCKED" | "INACTIVE" | "OCCUPIED" | "PARTIAL" | "VACANT";

export interface VacantBed {
  id: string;
  code: string;
  status: string;
  notes: string | null;
  maintenanceUntil: string | null;
  roomId: string;
  roomNumber: string | null;
  roomType: string | null;
  capacity: number | null;
  floorName: string | null;
  blockId: string | null;
}

export interface VacancyRoom {
  id: string;
  roomNumber: string;
  roomType: string;
  capacity: number;
  status: string;
  floorName: string | null;
  blockId: string | null;
  beds: VacancyBed[];
}

export interface VacancyBed {
  id: string;
  code: string;
  status: string;
  notes: string | null;
  maintenance_until: string | null;
}

export interface RoomState {
  key: RoomStateKey;
  tone: StatusTone;
  icon: LucideIcon;
  occupied: number;
  total: number;
}

/** Web roomState: explicit room status first, else by occupied beds. */
export function roomState(room: Pick<VacancyRoom, "status" | "beds">): RoomState {
  const total = room.beds.length;
  const occupied = room.beds.filter((b) => b.status === "OCCUPIED").length;
  const base = { occupied, total };
  if (room.status === "MAINTENANCE") return { ...base, key: "MAINTENANCE", tone: "warning", icon: Wrench };
  if (room.status === "BLOCKED") return { ...base, key: "BLOCKED", tone: "danger", icon: Ban };
  if (room.status === "INACTIVE") return { ...base, key: "INACTIVE", tone: "neutral", icon: CircleMinus };
  if (total > 0 && occupied === total) return { ...base, key: "OCCUPIED", tone: "success", icon: Users };
  if (occupied > 0) return { ...base, key: "PARTIAL", tone: "success", icon: Users };
  return { ...base, key: "VACANT", tone: "info", icon: BedDouble };
}

/** Room numbers are short codes; search them as typed (ILIKE wildcards escaped). */
export function roomSearchTerm(raw: string): string {
  return raw.trim().replace(/[%_,()\\]/g, "").slice(0, 40);
}

// ─── Bed status (web BedStatusDialog + bedStatusChangeSchema) ───────────────

/** Statuses staff set by hand; OCCUPIED belongs to the allocation flow. */
export type ManualBedStatus = "VACANT" | "MAINTENANCE" | "BLOCKED";

export const BED_REASON_MAX = 500;

/** Web `canManageBedStatus`: admin always; a warden with `rooms_beds_edit`. */
export function canManageBedStatus(role: "WARDEN" | "HOSTEL_ADMIN", can: (key: string) => boolean): boolean {
  return role === "HOSTEL_ADMIN" || can("rooms_beds_edit");
}

/** Web bedStatusChangeSchema: a reason for MAINTENANCE / BLOCKED, a date for MAINTENANCE. */
export function bedStatusErrors(input: {
  status: ManualBedStatus;
  reason: string;
  until: string | null;
  today: string;
}): { reason?: "required"; until?: "required" | "past" } {
  if (input.status === "VACANT") return {};
  const out: { reason?: "required"; until?: "required" | "past" } = {};
  if (!input.reason.trim()) out.reason = "required";
  if (input.status === "MAINTENANCE") {
    if (!input.until) out.until = "required";
    else if (input.until < input.today) out.until = "past";
  }
  return out;
}
