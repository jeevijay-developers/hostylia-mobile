/**
 * Home "Room" sheet (Liquid Glass, mockup 10): the student's current
 * allocation. A large bed well, the room code and the allocation status
 * chip, then one frosted row per known fact (hostel, block, floor, room,
 * bed, occupancy; rows without data are left out), and Done.
 *
 * Plan D2: web has no room-change form or category; a change request is a
 * complaint. "Request a room change" opens the Complaints form with
 * `topic=room-change`, which preselects a room-change category when the
 * hostel has one (else "Other") and pre-fills the title, so it gets the web
 * form's rules, photos, the warden assignment and the conversation. Offered
 * only when the student may raise complaints (complaints view + edit, KYC
 * verified); otherwise the sheet says to ask the warden or the office.
 * The link goes through `useShellNavigate`, so it lands in the one tab
 * shell from Home and from the Profile hub on the outer Stack (NAV-1).
 *
 * The sheet sizes to its content, but the body scrolls inside a capped
 * height so Done and the room-change link stay on screen on short phones
 * and at large font scales.
 */
import { ArrowRightLeft, Bed, BedDouble, Building2, DoorClosed, Info, Layers, UsersRound } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Svg, { Path } from "react-native-svg";

import {
  GlassChip,
  glassChipTone,
  GlassDetailRow,
  GlassIconWell,
  GlassLink,
  GlassNote,
  GlowButton,
  Sheet,
  SheetScrollView,
  useGlassInk,
  type GlyphComponent,
} from "@/design";
import { useStudentPermissions } from "@/features/permissions/student";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { studentStack } from "@/lib/routes";
import { useShellNavigate } from "@/lib/shell-navigation";
import { useKycComplete, type StudentSelf } from "@/lib/student-queries";
import { statusVisual } from "@/theme/status";

import { floorLabel, occupancyLabel } from "./room-allocation";

type RoomAllocationSheetProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  student: StudentSelf | null | undefined;
};

const KNOWN_ALLOCATION_STATUSES = new Set([
  "PENDING_AGREEMENT",
  "PENDING_PAYMENT",
  "ACTIVE",
  "NOTICE_GIVEN",
  "MOVE_OUT_INSPECTION",
]);

/** Lucide-style staircase glyph (the Floor row); Lucide has none. */
function StairsIcon({ size = 24, color, strokeWidth = 2 }: { size?: number; color: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 20h5v-5h5v-5h5V5h3"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/**
 * Height kept free for the sheet chrome around the scrolling body: grabber,
 * title row, Done, the room-change link, gaps and a margin under the status
 * bar. Scaled with the font size (capped like the texts).
 */
const SHEET_CHROME_RESERVE = 300;
const MIN_BODY_HEIGHT = 180;

type DetailRow = { key: string; icon: GlyphComponent; label: string; value: string | null | undefined };

export function RoomAllocationSheet({ isOpen, onOpenChange, student }: RoomAllocationSheetProps) {
  const { t } = useTranslation();
  const shellNavigate = useShellNavigate();
  const ink = useGlassInk();
  const shell = useShellWorkspace();
  const permissions = useStudentPermissions();
  const kyc = useKycComplete(student?.id);
  const { height, fontScale } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const bodyMaxHeight = Math.max(
    MIN_BODY_HEIGHT,
    height - insets.top - insets.bottom - SHEET_CHROME_RESERVE * Math.min(Math.max(fontScale, 1), 1.3),
  );

  const allocation = student?.allocation ?? null;
  const bed = allocation?.beds ?? null;
  const canRequest =
    !!allocation &&
    shell.permissions.can("complaints_view") &&
    !permissions.isLoading &&
    permissions.can("complaints", "edit") &&
    kyc.complete;

  const roomNumber = bed?.rooms?.room_number?.trim() || null;
  const headline = roomNumber ?? bed?.code?.trim() ?? null;

  const candidates: DetailRow[] = [
    { key: "hostel", icon: Building2, label: t("student.roomAllocation.hostel"), value: student?.property_name?.trim() },
    { key: "block", icon: Layers, label: t("student.roomSheetBlock"), value: bed?.blocks?.name?.trim() },
    { key: "floor", icon: StairsIcon, label: t("student.roomSheetFloor"), value: floorLabel(bed?.floors ?? null, t) },
    { key: "room", icon: DoorClosed, label: t("student.roomSheetRoom"), value: roomNumber },
    { key: "bed", icon: Bed, label: t("student.roomSheetBed"), value: bed?.code?.trim() },
    { key: "occupancy", icon: UsersRound, label: t("student.roomAllocation.occupancy"), value: occupancyLabel(bed?.rooms ?? null, t) },
  ];
  const rows = candidates.filter((row): row is DetailRow & { value: string } => !!row.value);

  const status = allocation?.status ?? null;
  const statusLabel = status
    ? KNOWN_ALLOCATION_STATUSES.has(status)
      ? t(`complaints.roomSheet.status.${status}`)
      : status
    : null;

  const close = () => onOpenChange(false);

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("student.roomAllocation.title")}
      description={allocation ? undefined : t("student.roomSheetNoAllocation")}
      footer={
        <>
          <GlowButton label={t("common.done")} haptic="selection" onPress={close} />
          {canRequest ? (
            <View style={styles.link}>
              <GlassLink
                label={t("complaints.roomSheet.changeCta")}
                onPress={() => {
                  close();
                  shellNavigate({ pathname: studentStack.complaintNew, params: { topic: "room-change" } });
                }}
              />
            </View>
          ) : null}
        </>
      }
    >
      {allocation ? (
        <SheetScrollView style={{ maxHeight: bodyMaxHeight }} contentContainerStyle={styles.body}>
          <View
            style={styles.headline}
            accessible
            accessibilityLabel={
              headline && statusLabel
                ? t("student.roomAllocation.headlineA11y", { room: headline, status: statusLabel })
                : (headline ?? statusLabel ?? undefined)
            }
          >
            <GlassIconWell icon={BedDouble} size={84} iconSize={46} />
            {headline ? (
              <Text style={[styles.code, ink.title]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>
                {headline}
              </Text>
            ) : null}
            {status && statusLabel ? (
              <View style={styles.chipRow}>
                <GlassChip tone={glassChipTone(statusVisual(status).tone)} label={statusLabel} />
              </View>
            ) : null}
          </View>

          <View style={styles.rows}>
            {rows.map((row) => (
              <GlassDetailRow key={row.key} icon={row.icon} label={row.label} value={row.value} />
            ))}
          </View>

          {canRequest ? (
            <GlassNote icon={ArrowRightLeft}>{t("complaints.roomSheet.changeHint")}</GlassNote>
          ) : (
            <GlassNote icon={Info}>{t("complaints.roomSheet.changeOffice")}</GlassNote>
          )}
        </SheetScrollView>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: 18 },
  headline: { alignItems: "center", gap: 8 },
  code: { fontSize: 27.2, lineHeight: 32.8, fontWeight: "800", letterSpacing: -0.3, fontVariant: ["tabular-nums"] },
  chipRow: { flexDirection: "row", justifyContent: "center" },
  rows: { gap: 8 },
  link: { alignItems: "center", paddingVertical: 6 },
});
