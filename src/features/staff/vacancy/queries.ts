/**
 * Vacancy reads (web Rooms & Beds board, read-only): vacant beds and rooms
 * with their beds, paged in the database (`range`), filtered by block and
 * room number on the server. Occupancy totals come from the Reports read
 * (`useOccupancyReport`, same key) so both screens share one cache entry.
 * Keys: `staffKey(t, p, "vacancy", …)`.
 */
import { keepPreviousData, useInfiniteQuery } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

import { staffKey } from "../keys";
import { VACANCY_PAGE_SIZE, type VacancyBed, type VacancyRoom, type VacantBed } from "./model";

export interface VacancyScope {
  tenantId: string | null;
  propertyId: string | null;
}

export class VacancyReadError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "VacancyReadError";
    this.key = key;
  }
}

export function vacancyErrorKey(error: unknown, fallback: string): string {
  return error instanceof VacancyReadError ? error.key : fallback;
}

interface Page<T> {
  rows: T[];
  nextOffset: number | undefined;
}

type BedRow = {
  id: string;
  code: string;
  status: string;
  notes: string | null;
  maintenance_until: string | null;
  room_id: string;
  block_id: string | null;
  rooms: { room_number: string; room_type: string; capacity: number } | null;
  floors: { name: string } | null;
};

/** Vacant beds of the property (beds.status = VACANT), grouped by floor / room order. */
export function useVacantBeds(scope: VacancyScope, blockId: string | null, roomTerm: string, enabled = true) {
  return useInfiniteQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "vacancy", "beds", blockId, roomTerm),
    enabled: enabled && !!scope.propertyId,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    getNextPageParam: (last: Page<VacantBed>) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<Page<VacantBed>> => {
      if (!scope.propertyId) return { rows: [], nextOffset: undefined };
      const embed = roomTerm ? "rooms!inner(room_number, room_type, capacity)" : "rooms(room_number, room_type, capacity)";
      let q = supabase
        .from("beds")
        .select(`id, code, status, notes, maintenance_until, room_id, block_id, ${embed}, floors(name)`)
        .eq("property_id", scope.propertyId)
        .eq("status", "VACANT")
        .is("deleted_at", null);
      if (blockId) q = q.eq("block_id", blockId);
      if (roomTerm) q = q.ilike("rooms.room_number", `%${roomTerm}%`);
      const { data, error } = await q
        .order("floor_id")
        .order("room_id")
        .order("code")
        .range(pageParam, pageParam + VACANCY_PAGE_SIZE - 1)
        .overrideTypes<BedRow[], { merge: false }>();
      if (error) throw new VacancyReadError("staffVacancy.errors.beds", error.message);
      const rows = (data ?? []).map(
        (b): VacantBed => ({
          id: b.id,
          code: b.code,
          status: b.status,
          notes: b.notes,
          maintenanceUntil: b.maintenance_until,
          roomId: b.room_id,
          roomNumber: b.rooms?.room_number ?? null,
          roomType: b.rooms?.room_type ?? null,
          capacity: b.rooms?.capacity ?? null,
          floorName: b.floors?.name ?? null,
          blockId: b.block_id,
        }),
      );
      return { rows, nextOffset: rows.length === VACANCY_PAGE_SIZE ? pageParam + rows.length : undefined };
    },
  });
}

type RoomRow = {
  id: string;
  room_number: string;
  room_type: string;
  capacity: number;
  status: string;
  block_id: string | null;
  floors: { name: string } | null;
  beds: VacancyBed[];
};

/** Rooms with their (live) beds, by room number. */
export function useVacancyRooms(scope: VacancyScope, blockId: string | null, roomTerm: string, enabled = true) {
  return useInfiniteQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "vacancy", "rooms", blockId, roomTerm),
    enabled: enabled && !!scope.propertyId,
    staleTime: 60_000,
    placeholderData: keepPreviousData,
    initialPageParam: 0,
    getNextPageParam: (last: Page<VacancyRoom>) => last.nextOffset,
    queryFn: async ({ pageParam }): Promise<Page<VacancyRoom>> => {
      if (!scope.propertyId) return { rows: [], nextOffset: undefined };
      let q = supabase
        .from("rooms")
        .select("id, room_number, room_type, capacity, status, block_id, floors(name), beds(id, code, status, notes, maintenance_until)")
        .eq("property_id", scope.propertyId)
        .is("deleted_at", null)
        .is("beds.deleted_at", null);
      if (blockId) q = q.eq("block_id", blockId);
      if (roomTerm) q = q.ilike("room_number", `%${roomTerm}%`);
      const { data, error } = await q
        .order("room_number")
        .range(pageParam, pageParam + VACANCY_PAGE_SIZE - 1)
        .overrideTypes<RoomRow[], { merge: false }>();
      if (error) throw new VacancyReadError("staffVacancy.errors.rooms", error.message);
      const rows = (data ?? []).map(
        (r): VacancyRoom => ({
          id: r.id,
          roomNumber: r.room_number,
          roomType: r.room_type,
          capacity: r.capacity,
          status: r.status,
          floorName: r.floors?.name ?? null,
          blockId: r.block_id,
          beds: [...(r.beds ?? [])].sort((a, b) => a.code.localeCompare(b.code)),
        }),
      );
      return { rows, nextOffset: rows.length === VACANCY_PAGE_SIZE ? pageParam + rows.length : undefined };
    },
  });
}
