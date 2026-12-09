/**
 * Manage a bed's status (web BedStatusDialog), for staff with
 * `rooms_beds_edit` (admin always):
 *
 * - VACANT → Maintenance (reason + expected completion date, not in the
 *   past) or Blocked (reason).
 * - MAINTENANCE / BLOCKED → back to vacant.
 * - OCCUPIED is read-only: it follows the student's allocation (move-out /
 *   swap free it, on web).
 *
 * Opened on a bed (vacant beds view) or on a room (rooms view: its beds
 * first, then the chosen bed). Confirming calls `fn_set_bed_status`; the
 * sheet closes only after the server answers (no optimistic update).
 */
import { Ban, Bed, BedDouble, ChevronLeft, Undo2, Wrench, type LucideIcon } from "lucide-react-native";
import { Fragment, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Button,
  ChoiceChip,
  DateField,
  IconWell,
  ListRow,
  ListSeparator,
  Sheet,
  Text,
  TextInputField,
  TonePill,
  useNotify,
} from "@/design";
import { useFormatters } from "@/lib/format";
import { shiftDateKey } from "@/lib/property-time";
import type { StatusTone } from "@/theme/status";

import { BED_REASON_MAX, bedStatusErrors, type ManualBedStatus, type VacancyRoom } from "../model";
import { BedStatusError, useSetBedStatus } from "../mutations";

export interface BedTarget {
  id: string;
  code: string;
  roomNumber: string | null;
  status: string;
  notes: string | null;
  maintenanceUntil: string | null;
}

export type BedSheetTarget = { kind: "bed"; bed: BedTarget } | { kind: "room"; room: VacancyRoom };

/** The DB stores maintenance_until as an IST instant (fn_set_bed_status). */
const BED_DATE_TZ = "Asia/Kolkata";

const BED_STATUS_VISUAL: Readonly<Record<string, { tone: StatusTone; icon: LucideIcon }>> = {
  VACANT: { tone: "info", icon: Bed },
  OCCUPIED: { tone: "success", icon: BedDouble },
  MAINTENANCE: { tone: "warning", icon: Wrench },
  BLOCKED: { tone: "danger", icon: Ban },
};

export function bedStatusVisual(status: string): { tone: StatusTone; icon: LucideIcon } {
  return BED_STATUS_VISUAL[status] ?? { tone: "neutral", icon: Bed };
}

function BedForm({ bed, today, onDone }: { bed: BedTarget; today: string; onDone: () => void }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const fmt = useFormatters(BED_DATE_TZ);
  const mut = useSetBedStatus();
  const [target, setTarget] = useState<Exclude<ManualBedStatus, "VACANT">>("MAINTENANCE");
  const [reason, setReason] = useState("");
  const [until, setUntil] = useState(() => shiftDateKey(today, 7));
  const [errors, setErrors] = useState<ReturnType<typeof bedStatusErrors>>({});

  const title = t("staffVacancy.bedTitle", { room: bed.roomNumber ?? "—", bed: bed.code });
  const visual = bedStatusVisual(bed.status);
  const statusLabel = t(`staffVacancy.bed.${bed.status}`, { defaultValue: bed.status });
  const restriction =
    bed.status === "MAINTENANCE" || bed.status === "BLOCKED"
      ? [
          bed.notes?.trim() || null,
          bed.status === "MAINTENANCE" && bed.maintenanceUntil
            ? t("staffVacancy.bedStatus.until", { date: fmt.date(bed.maintenanceUntil) })
            : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : null;

  const run = (status: ManualBedStatus) => {
    mut.mutate(
      {
        bedId: bed.id,
        status,
        reason: status === "VACANT" ? undefined : reason.trim(),
        maintenanceUntil: status === "MAINTENANCE" ? until : undefined,
      },
      {
        onSuccess: () => {
          notify.success(
            status === "VACANT"
              ? t("staffVacancy.bedStatus.doneVacant", { bed: title })
              : t(`staffVacancy.bedStatus.done${status === "MAINTENANCE" ? "Maintenance" : "Blocked"}`, { bed: title }),
          );
          onDone();
        },
        onError: (e) =>
          notify.error(
            t("staffVacancy.bedStatus.failed"),
            e instanceof BedStatusError && e.key !== "generic" ? t(`staffVacancy.bedStatus.errors.${e.key}`) : e.message,
          ),
      },
    );
  };

  const submitRestriction = () => {
    const next = bedStatusErrors({ status: target, reason, until, today });
    setErrors(next);
    if (next.reason || next.until) return;
    run(target);
  };

  return (
    <View className="gap-4 pb-2">
      <View className="flex-row items-center gap-3">
        <IconWell icon={visual.icon} tone={visual.tone} size={40} shape="circle" />
        <View className="min-w-0 flex-1 gap-1">
          <Text variant="headline">{title}</Text>
          <View className="flex-row">
            <TonePill tone={visual.tone} icon={visual.icon} label={statusLabel} size="sm" />
          </View>
          {restriction ? (
            <Text variant="footnote" color="muted">
              {restriction}
            </Text>
          ) : null}
        </View>
      </View>

      {bed.status === "OCCUPIED" ? (
        <Text variant="footnote" color="muted">
          {t("staffVacancy.bedStatus.occupied")}
        </Text>
      ) : null}

      {bed.status === "VACANT" ? (
        <>
          <View className="flex-row gap-2" accessibilityRole="radiogroup" accessibilityLabel={t("staffVacancy.bedStatus.targetLabel")}>
            <ChoiceChip
              label={t("staffVacancy.bed.MAINTENANCE")}
              icon={Wrench}
              isSelected={target === "MAINTENANCE"}
              onPress={() => {
                setTarget("MAINTENANCE");
                setErrors({});
              }}
            />
            <ChoiceChip
              label={t("staffVacancy.bed.BLOCKED")}
              icon={Ban}
              isSelected={target === "BLOCKED"}
              onPress={() => {
                setTarget("BLOCKED");
                setErrors({});
              }}
            />
          </View>
          <TextInputField
            label={t("staffVacancy.bedStatus.reason")}
            placeholder={
              target === "MAINTENANCE"
                ? t("staffVacancy.bedStatus.reasonMaintenance")
                : t("staffVacancy.bedStatus.reasonBlocked")
            }
            value={reason}
            onChangeText={(v) => {
              setReason(v);
              if (errors.reason) setErrors((p) => ({ ...p, reason: undefined }));
            }}
            maxLength={BED_REASON_MAX}
            minLines={2}
            multiline
            isRequired
            errorMessage={
              errors.reason
                ? t(target === "MAINTENANCE" ? "staffVacancy.bedStatus.reasonRequiredMaintenance" : "staffVacancy.bedStatus.reasonRequiredBlocked")
                : null
            }
          />
          {target === "MAINTENANCE" ? (
            <DateField
              label={t("staffVacancy.bedStatus.untilLabel")}
              value={until}
              minimumDate={today}
              onChange={(v) => {
                setUntil(v);
                if (errors.until) setErrors((p) => ({ ...p, until: undefined }));
              }}
              errorMessage={errors.until ? t(`staffVacancy.bedStatus.untilErrors.${errors.until}`) : null}
            />
          ) : null}
          <Button
            label={
              target === "MAINTENANCE"
                ? t("staffVacancy.bedStatus.markMaintenance")
                : t("staffVacancy.bedStatus.markBlocked")
            }
            icon={target === "MAINTENANCE" ? Wrench : Ban}
            isFullWidth
            haptic="impact"
            isLoading={mut.isPending}
            onPress={submitRestriction}
          />
        </>
      ) : null}

      {bed.status === "MAINTENANCE" || bed.status === "BLOCKED" ? (
        <>
          <Text variant="footnote" color="muted">
            {bed.status === "MAINTENANCE"
              ? t("staffVacancy.bedStatus.returnMaintenance")
              : t("staffVacancy.bedStatus.returnBlocked")}
          </Text>
          <Button
            label={t("staffVacancy.bedStatus.returnVacant")}
            icon={Undo2}
            isFullWidth
            haptic="impact"
            isLoading={mut.isPending}
            onPress={() => run("VACANT")}
          />
        </>
      ) : null}
    </View>
  );
}

export function BedStatusSheet({
  target,
  today,
  onClose,
}: {
  target: BedSheetTarget | null;
  /** The property's "YYYY-MM-DD" (earliest maintenance date). */
  today: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters(BED_DATE_TZ);
  const [bedId, setBedId] = useState<string | null>(null);

  useEffect(() => {
    setBedId(target?.kind === "bed" ? target.bed.id : null);
  }, [target]);

  const room = target?.kind === "room" ? target.room : null;
  const bed: BedTarget | null =
    target?.kind === "bed"
      ? target.bed
      : room && bedId
        ? (() => {
            const b = room.beds.find((x) => x.id === bedId);
            return b
              ? { id: b.id, code: b.code, roomNumber: room.roomNumber, status: b.status, notes: b.notes, maintenanceUntil: b.maintenance_until }
              : null;
          })()
        : null;

  return (
    <Sheet
      isOpen={target !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={room && !bed ? t("staffVacancy.roomTitle", { room: room.roomNumber }) : t("staffVacancy.bedStatus.title")}
      description={room && !bed ? t("staffVacancy.bedStatus.pickBed") : undefined}
    >
      {bed ? (
        <View className="gap-2">
          {room ? (
            <View className="flex-row">
              <Button label={t("staffVacancy.bedStatus.backToRoom")} icon={ChevronLeft} variant="ghost" size="sm" onPress={() => setBedId(null)} />
            </View>
          ) : null}
          <BedForm key={bed.id} bed={bed} today={today} onDone={onClose} />
        </View>
      ) : room ? (
        <View className="pb-2">
          {room.beds.length === 0 ? (
            <Text variant="footnote" color="muted">
              {t("staffVacancy.noBeds")}
            </Text>
          ) : (
            room.beds.map((b, i) => {
              const visual = bedStatusVisual(b.status);
              const label = t(`staffVacancy.bed.${b.status}`, { defaultValue: b.status });
              const detail =
                b.status === "MAINTENANCE" || b.status === "BLOCKED"
                  ? [
                      b.notes?.trim() || null,
                      b.status === "MAINTENANCE" && b.maintenance_until
                        ? t("staffVacancy.bedStatus.until", { date: fmt.date(b.maintenance_until) })
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : undefined;
              return (
                <Fragment key={b.id}>
                  {i > 0 ? <ListSeparator isInset /> : null}
                  <ListRow
                    title={t("staffVacancy.bedCode", { bed: b.code })}
                    subtitle={detail || undefined}
                    leading={<IconWell icon={visual.icon} tone={visual.tone} size={36} shape="circle" />}
                    trailing={<TonePill tone={visual.tone} icon={visual.icon} label={label} size="sm" />}
                    trailingAccessibilityLabel={label}
                    onPress={() => setBedId(b.id)}
                    accessibilityHint={t("staffVacancy.bedStatus.manageHint")}
                  />
                </Fragment>
              );
            })
          )}
        </View>
      ) : null}
    </Sheet>
  );
}
