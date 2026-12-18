/**
 * Pure helpers for the Room allocation sheet: the floor as an English
 * ordinal ("2nd floor") and the room's occupancy ("Double sharing"). Each
 * returns null when the data is missing, so the sheet leaves that row out
 * instead of showing a blank.
 */
import type { TFunction } from "i18next";

import type { StudentSelf } from "@/lib/student-queries";

type AllocatedBed = NonNullable<NonNullable<StudentSelf["allocation"]>["beds"]>;

/** CLDR English ordinal category: 1st, 2nd, 3rd, 4th … 11th, 12th, 13th, 21st. */
function ordinalCategory(n: number): "one" | "two" | "few" | "other" {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return "other";
  const mod10 = n % 10;
  if (mod10 === 1) return "one";
  if (mod10 === 2) return "two";
  if (mod10 === 3) return "few";
  return "other";
}

/** "Ground floor", "2nd floor"; the floor's own name for basements or no number. */
export function floorLabel(floors: AllocatedBed["floors"], t: TFunction): string | null {
  if (!floors) return null;
  const n = floors.floor_number;
  if (typeof n === "number" && Number.isInteger(n) && n >= 0) {
    return n === 0
      ? t("student.roomAllocation.groundFloor")
      : t(`student.roomAllocation.floorOrdinal.${ordinalCategory(n)}`, { n });
  }
  return floors.name?.trim() || null;
}

const SHARING_TYPES = new Set(["SINGLE", "DOUBLE", "TRIPLE", "DORM"]);
const SHARING_BY_CAPACITY: Record<number, string> = { 1: "SINGLE", 2: "DOUBLE", 3: "TRIPLE" };

/** "Single room", "Double sharing", "4-bed sharing" from the room type, else its capacity. */
export function occupancyLabel(rooms: AllocatedBed["rooms"], t: TFunction): string | null {
  if (!rooms) return null;
  if (rooms.room_type && SHARING_TYPES.has(rooms.room_type)) {
    return t(`student.roomAllocation.sharing.${rooms.room_type}`);
  }
  const capacity = rooms.capacity;
  if (typeof capacity !== "number" || capacity < 1) return null;
  const byCapacity = SHARING_BY_CAPACITY[capacity];
  return byCapacity
    ? t(`student.roomAllocation.sharing.${byCapacity}`)
    : t("student.roomAllocation.sharing.beds", { count: capacity });
}
