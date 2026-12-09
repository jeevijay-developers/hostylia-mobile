/**
 * One room (web Rooms & beds tab: RoomDetailCard, RoomBedsCard,
 * RoomActivityCard; src/lib/rooms-beds.ts, room-photos.ts, room-activity.ts,
 * room-amenities.ts). Every read and write is the same client-side call web
 * makes with the signed-in user's JWT, so RLS stays the boundary:
 *
 * - room + live beds: `rooms` / `beds` (can_view_rooms_beds).
 * - stays: `allocations` of the room, bed-holding ones (never cut off, at
 *   most one per bed) plus the last 15 closed ones for the activity list,
 *   with the student's name (staff allocation / student reads).
 * - photos: the private `property-media` bucket, folder
 *   `{tenant}/{property}/rooms/{room}/`; a room's photos are the files there
 *   (oldest first = cover), shown through 1 h signed URLs. Storage RLS: every
 *   tenant member reads; only the tenant's Hostel Admin adds (path checked by
 *   `is_valid_room_media_path`) or removes. Bucket: JPG / PNG / WebP, 5 MB;
 *   web allows 5 photos per room.
 * - activity: rebuilt from the room's own records (audit logs are not
 *   readable from the client), as web buildRoomActivity.
 *
 * Keys: `staffKey(t, p, "vacancy", "room" | "room-stays" | "room-photos", roomId)`,
 * so a bed-status change (invalidates "vacancy") refreshes the room too.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";

import { StorageUploadError, uploadStorageObject } from "@/lib/storage-upload";
import { supabase } from "@/lib/supabase";
import { isUuid } from "@/lib/uuid";

import { invalidateStaffDomains, staffKey } from "../keys";
import type { VacancyBed } from "./model";

export const ROOM_PHOTO_BUCKET = "property-media";
export const ROOM_PHOTO_MAX_FILES = 5;

/** Web BED_HOLDING: stays that hold a bed (rooms-beds.ts). */
const BED_HOLDING = ["PENDING_AGREEMENT", "PENDING_PAYMENT", "ACTIVE", "NOTICE_GIVEN", "MOVE_OUT_INSPECTION"] as const;

export interface RoomScope {
  tenantId: string | null;
  propertyId: string | null;
}

export interface RoomBed extends VacancyBed {
  updatedAt: string;
}

export interface RoomDetail {
  id: string;
  roomNumber: string;
  roomType: string;
  capacity: number;
  status: string;
  baseRentPaise: number | null;
  amenities: string[];
  floorName: string | null;
  blockName: string | null;
  createdAt: string;
  updatedAt: string;
  beds: RoomBed[];
}

export interface RoomStay {
  id: string;
  bedId: string;
  status: string;
  activatedAt: string | null;
  noticeGivenAt: string | null;
  closedAt: string | null;
  createdAt: string;
  studentName: string | null;
}

export interface RoomPhoto {
  path: string;
  url: string;
}

export class RoomReadError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "RoomReadError";
    this.key = key;
  }
}

/** Web readRoomAmenities: rooms.amenities (jsonb array of keys) as strings. */
export function readRoomAmenities(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
}

/** Known amenity keys (web ROOM_AMENITIES); anything else is shown as stored. */
export const ROOM_AMENITY_KEYS = [
  "WIFI",
  "AC",
  "COOLER",
  "WARDROBE",
  "STUDY_TABLE",
  "ATTACHED_BATHROOM",
  "GEYSER",
  "BALCONY",
] as const;
export type RoomAmenityKey = (typeof ROOM_AMENITY_KEYS)[number];

export function knownAmenity(value: string): RoomAmenityKey | null {
  const upper = value.toUpperCase();
  return ROOM_AMENITY_KEYS.find((k) => k === upper) ?? null;
}

/** Web countBeds: anything not occupied / maintenance / blocked counts as vacant. */
export function countRoomBeds(beds: readonly { status: string }[]) {
  const c = { beds: beds.length, occupied: 0, vacant: 0, maintenance: 0, blocked: 0 };
  for (const b of beds) {
    if (b.status === "OCCUPIED") c.occupied++;
    else if (b.status === "MAINTENANCE") c.maintenance++;
    else if (b.status === "BLOCKED") c.blocked++;
    else c.vacant++;
  }
  return c;
}

// ─── Activity (web buildRoomActivity) ───────────────────────────────────────

export type RoomActivityKind =
  | "allocated"
  | "notice"
  | "movedOut"
  | "bedMaintenance"
  | "bedBlocked"
  | "roomAdded"
  | "roomUpdated";

export interface RoomActivityItem {
  key: string;
  at: string;
  kind: RoomActivityKind;
  /** Student name (null: "A student"). */
  who: string | null;
  /** Bed code (null: "a bed"). */
  bed: string | null;
}

export function buildRoomActivity(room: RoomDetail, stays: readonly RoomStay[]): RoomActivityItem[] {
  const code = new Map(room.beds.map((b) => [b.id, b.code]));
  const items: RoomActivityItem[] = [];
  for (const s of stays) {
    const bed = code.get(s.bedId) ?? null;
    items.push({ key: `${s.id}-in`, at: s.activatedAt ?? s.createdAt, kind: "allocated", who: s.studentName, bed });
    if (s.noticeGivenAt) items.push({ key: `${s.id}-notice`, at: s.noticeGivenAt, kind: "notice", who: s.studentName, bed });
    if (s.status === "CLOSED" && s.closedAt) {
      items.push({ key: `${s.id}-out`, at: s.closedAt, kind: "movedOut", who: s.studentName, bed });
    }
  }
  for (const b of room.beds) {
    if (b.status === "MAINTENANCE") items.push({ key: `${b.id}-m`, at: b.updatedAt, kind: "bedMaintenance", who: null, bed: b.code });
    else if (b.status === "BLOCKED") items.push({ key: `${b.id}-b`, at: b.updatedAt, kind: "bedBlocked", who: null, bed: b.code });
  }
  items.push({ key: "room-created", at: room.createdAt, kind: "roomAdded", who: null, bed: null });
  if (new Date(room.updatedAt).getTime() - new Date(room.createdAt).getTime() > 60_000) {
    items.push({ key: "room-updated", at: room.updatedAt, kind: "roomUpdated", who: null, bed: null });
  }
  return items
    .filter((i) => !Number.isNaN(new Date(i.at).getTime()))
    .sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
}

// ─── Reads ──────────────────────────────────────────────────────────────────

type RoomRow = {
  id: string;
  room_number: string;
  room_type: string;
  capacity: number;
  status: string;
  base_rent_paise: number | null;
  amenities: unknown;
  created_at: string;
  updated_at: string;
  floors: { name: string } | null;
  blocks: { name: string } | null;
  beds: Array<{ id: string; code: string; status: string; notes: string | null; maintenance_until: string | null; updated_at: string }> | null;
};

export function useRoomDetail(scope: RoomScope, roomId: string | null) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "vacancy", "room", roomId),
    enabled: !!scope.propertyId && !!roomId,
    staleTime: 60_000,
    queryFn: async (): Promise<RoomDetail | null> => {
      if (!scope.propertyId || !roomId) return null;
      const { data, error } = await supabase
        .from("rooms")
        .select(
          "id, room_number, room_type, capacity, status, base_rent_paise, amenities, created_at, updated_at, floors(name), blocks(name), beds(id, code, status, notes, maintenance_until, updated_at)",
        )
        .eq("id", roomId)
        .eq("property_id", scope.propertyId)
        .is("deleted_at", null)
        .is("beds.deleted_at", null)
        .maybeSingle()
        .overrideTypes<RoomRow, { merge: false }>();
      if (error) throw new RoomReadError("roomDetail.errors.load", error.message);
      if (!data) return null;
      return {
        id: data.id,
        roomNumber: data.room_number,
        roomType: data.room_type,
        capacity: data.capacity,
        status: data.status,
        baseRentPaise: data.base_rent_paise,
        amenities: readRoomAmenities(data.amenities),
        floorName: data.floors?.name ?? null,
        blockName: data.blocks?.name ?? null,
        createdAt: data.created_at,
        updatedAt: data.updated_at,
        beds: [...(data.beds ?? [])]
          .sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }))
          .map((b) => ({ id: b.id, code: b.code, status: b.status, notes: b.notes, maintenance_until: b.maintenance_until, updatedAt: b.updated_at })),
      };
    },
  });
}

type StayRow = {
  id: string;
  bed_id: string;
  status: string;
  activated_at: string | null;
  notice_given_at: string | null;
  closed_at: string | null;
  created_at: string;
  students: { full_name: string } | null;
};

export function useRoomStays(scope: RoomScope, roomId: string | null) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "vacancy", "room-stays", roomId),
    enabled: !!scope.propertyId && !!roomId,
    staleTime: 60_000,
    queryFn: async (): Promise<RoomStay[]> => {
      if (!roomId) return [];
      const columns = "id, bed_id, status, activated_at, notice_given_at, closed_at, created_at, students(full_name)";
      const [current, past] = await Promise.all([
        supabase
          .from("allocations")
          .select(columns)
          .eq("room_id", roomId)
          .is("deleted_at", null)
          .in("status", [...BED_HOLDING])
          .limit(500)
          .overrideTypes<StayRow[], { merge: false }>(),
        supabase
          .from("allocations")
          .select(columns)
          .eq("room_id", roomId)
          .is("deleted_at", null)
          .eq("status", "CLOSED")
          .order("closed_at", { ascending: false })
          .limit(15)
          .overrideTypes<StayRow[], { merge: false }>(),
      ]);
      if (current.error || past.error) {
        throw new RoomReadError("roomDetail.errors.stays", (current.error ?? past.error)?.message);
      }
      return [...(current.data ?? []), ...(past.data ?? [])].map((s) => ({
        id: s.id,
        bedId: s.bed_id,
        status: s.status,
        activatedAt: s.activated_at,
        noticeGivenAt: s.notice_given_at,
        closedAt: s.closed_at,
        createdAt: s.created_at,
        studentName: s.students?.full_name ?? null,
      }));
    },
  });
}

/** Storage folder of one room's photos; null unless every path part is a UUID (QA SEC-3). */
function roomFolder(scope: RoomScope, roomId: string): string | null {
  if (!isUuid(scope.tenantId) || !isUuid(scope.propertyId) || !isUuid(roomId)) return null;
  return `${scope.tenantId}/${scope.propertyId}/rooms/${roomId}`;
}

/** The room's photos, oldest first (the first is the cover); [] when none or not readable (web). */
export function useRoomPhotos(scope: RoomScope, roomId: string | null) {
  return useQuery({
    queryKey: staffKey(scope.tenantId, scope.propertyId, "vacancy", "room-photos", roomId),
    enabled: !!roomId && !!scope.tenantId && !!scope.propertyId,
    // Signed URLs live 1 h; refresh well before.
    staleTime: 30 * 60_000,
    gcTime: 30 * 60_000,
    queryFn: async (): Promise<RoomPhoto[]> => {
      const folder = roomId ? roomFolder(scope, roomId) : null;
      if (!folder) return [];
      const bucket = supabase.storage.from(ROOM_PHOTO_BUCKET);
      const { data, error } = await bucket.list(folder, { limit: 20, sortBy: { column: "created_at", order: "asc" } });
      if (error || !data?.length) return [];
      const paths = data.filter((f) => f.name && f.id).map((f) => `${folder}/${f.name}`);
      if (!paths.length) return [];
      const { data: signed, error: signError } = await bucket.createSignedUrls(paths, 60 * 60);
      if (signError || !signed) return [];
      return signed.flatMap((s) => (s.signedUrl && s.path ? [{ path: s.path, url: s.signedUrl }] : []));
    },
  });
}

// ─── Writes (Hostel Admin; storage RLS decides) ─────────────────────────────

export class RoomPhotoError extends Error {
  readonly key: string;
  constructor(key: string, cause?: string) {
    super(cause ?? key);
    this.name = "RoomPhotoError";
    this.key = key;
  }
}

export function roomPhotoErrorKey(error: unknown, fallback: string): string {
  return error instanceof RoomPhotoError ? error.key : fallback;
}

/** Uploads prepared JPEGs one by one (web uploadRoomPhotos); resolves to how many were stored. */
export function useUploadRoomPhotos(scope: RoomScope, roomId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (photos: ReadonlyArray<{ uri: string; mimeType: string }>): Promise<number> => {
      const folder = roomFolder(scope, roomId);
      if (!folder) throw new RoomPhotoError("roomDetail.photos.errors.upload");
      let uploaded = 0;
      for (const photo of photos) {
        try {
          await uploadStorageObject(ROOM_PHOTO_BUCKET, photo, `${folder}/${randomUUID()}.jpg`);
        } catch (e) {
          const reason = e instanceof StorageUploadError ? e.reason : "storage";
          const key =
            reason === "forbidden"
              ? "roomDetail.photos.errors.forbidden"
              : reason === "too_large"
                ? "roomDetail.photos.errors.tooLarge"
                : "roomDetail.photos.errors.upload";
          // Some were stored before the failure: say so (web).
          throw new RoomPhotoError(uploaded > 0 ? "roomDetail.photos.errors.partial" : key, e instanceof Error ? e.message : undefined);
        }
        uploaded++;
      }
      return uploaded;
    },
    onSettled: () => invalidateStaffDomains(qc, ["vacancy"]),
  });
}

/** Removes one photo (web removeRoomPhoto: an empty result means RLS hid it or it was gone). */
export function useRemoveRoomPhoto() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (path: string) => {
      const { data, error } = await supabase.storage.from(ROOM_PHOTO_BUCKET).remove([path]);
      if (error) throw new RoomPhotoError("roomDetail.photos.errors.remove", error.message);
      if (!data?.length) throw new RoomPhotoError("roomDetail.photos.errors.notRemoved");
    },
    onSettled: () => invalidateStaffDomains(qc, ["vacancy"]),
  });
}
