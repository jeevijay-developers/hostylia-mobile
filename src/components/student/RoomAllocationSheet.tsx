/**
 * Home "Room / Bed" sheet: the student's current allocation (property,
 * block, floor, room, bed, status) and "Request a room change".
 *
 * Plan D2: web has no room-change form or category; a change request is a
 * complaint. The action opens the Complaints form with `topic=room-change`,
 * which preselects a room-change category when the hostel has one (else
 * "Other") and pre-fills the title, so it gets the web form's rules,
 * photos, the warden assignment and the conversation. Offered only when the
 * student may raise complaints (complaints view + edit, KYC verified).
 */
import { useRouter } from "expo-router";
import {
  ArrowRightLeft,
  BedDouble,
  Building2,
  DoorOpen,
  Layers,
  LayoutGrid,
  type LucideIcon,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, cx, Sheet, Text, TonePill } from "@/design";
import { useStudentPermissions } from "@/features/permissions/student";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { studentStack } from "@/lib/routes";
import { useKycComplete, type StudentSelf } from "@/lib/student-queries";
import { statusVisual } from "@/theme/status";
import { useCSSColor } from "@/theme/use-theme-colors";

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

function DetailRow({
  icon: Icon,
  label,
  value,
  hasDivider,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  hasDivider: boolean;
}) {
  const brand = useCSSColor("primary");
  return (
    <View
      className={cx("flex-row items-center gap-3 py-3", hasDivider && "border-t border-border")}
      accessible
      accessibilityLabel={`${label}: ${value}`}
    >
      <Icon size={18} color={brand} strokeWidth={2} />
      <Text variant="subhead" color="muted" className="w-24">
        {label}
      </Text>
      <Text variant="subhead" className="min-w-0 flex-1 text-right font-medium">
        {value}
      </Text>
    </View>
  );
}

export function RoomAllocationSheet({ isOpen, onOpenChange, student }: RoomAllocationSheetProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const shell = useShellWorkspace();
  const permissions = useStudentPermissions();
  const kyc = useKycComplete(student?.id);

  const allocation = student?.allocation ?? null;
  const bed = allocation?.beds ?? null;
  const canRequest =
    !!allocation &&
    shell.permissions.can("complaints_view") &&
    !permissions.isLoading &&
    permissions.can("complaints", "edit") &&
    kyc.complete;

  const floorLabel = bed?.floors
    ? bed.floors.name || (typeof bed.floors.floor_number === "number" ? String(bed.floors.floor_number) : "—")
    : "—";

  const rows: Array<{ key: string; icon: LucideIcon; label: string; value: string }> = [
    { key: "property", icon: Building2, label: t("student.roomSheetProperty"), value: student?.property_name?.trim() || "—" },
    { key: "block", icon: LayoutGrid, label: t("student.roomSheetBlock"), value: bed?.blocks?.name?.trim() || "—" },
    { key: "floor", icon: Layers, label: t("student.roomSheetFloor"), value: floorLabel },
    { key: "room", icon: DoorOpen, label: t("student.roomSheetRoom"), value: bed?.rooms?.room_number?.trim() || "—" },
    { key: "bed", icon: BedDouble, label: t("student.roomSheetBed"), value: bed?.code?.trim() || "—" },
  ];

  const status = allocation?.status ?? null;
  const statusLabel = status
    ? KNOWN_ALLOCATION_STATUSES.has(status)
      ? t(`complaints.roomSheet.status.${status}`)
      : status
    : null;

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("student.roomSheetTitle")}
      description={allocation ? undefined : t("student.roomSheetNoAllocation")}
    >
      {allocation ? (
        <View className="gap-4">
          <View>
            {rows.map((row, i) => (
              <DetailRow key={row.key} icon={row.icon} label={row.label} value={row.value} hasDivider={i > 0} />
            ))}
            {status && statusLabel ? (
              <View
                className="flex-row items-center gap-3 border-t border-border py-3"
                accessible
                accessibilityLabel={`${t("student.roomSheetStatus")}: ${statusLabel}`}
              >
                <Text variant="subhead" color="muted" className="flex-1">
                  {t("student.roomSheetStatus")}
                </Text>
                <TonePill tone={statusVisual(status).tone} icon={statusVisual(status).icon} label={statusLabel} />
              </View>
            ) : null}
          </View>
          {canRequest ? (
            <View className="gap-2">
              <Text variant="footnote" color="muted">
                {t("complaints.roomSheet.changeHint")}
              </Text>
              <Button
                label={t("complaints.roomSheet.changeCta")}
                icon={ArrowRightLeft}
                variant="outline"
                size="lg"
                isFullWidth
                onPress={() => {
                  onOpenChange(false);
                  router.push({ pathname: studentStack.complaintNew, params: { topic: "room-change" } });
                }}
              />
            </View>
          ) : (
            <Text variant="footnote" color="muted">
              {t("complaints.roomSheet.changeOffice")}
            </Text>
          )}
        </View>
      ) : null}
    </Sheet>
  );
}
