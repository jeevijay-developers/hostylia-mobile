/**
 * One student of the attendance roster (web AttendanceRosterMobileList row):
 * avatar, name, admission ID · room / bed · block, the day status (colour +
 * icon + label), and, when this staff member may mark the student today, the
 * Present / Absent / Late quick choice. Locked rows (approved leave, out on a
 * pass, outside the caller's block, another day, no permission) show why
 * instead. Absent / Late open the remark sheet (a remark is required);
 * Present applies at once. Changes stay in the draft until Save.
 *
 * In selection mode (web bulk tools) the row is one checkbox: the avatar is
 * replaced by the check state, the quick choice and the row menu hide, and a
 * row that can't be selected (locked, on leave, out on a pass, outside the
 * caller's scope) is shown disabled.
 */
import { Ellipsis, Lock, MessageSquareText, PencilLine, Square, SquareCheck } from "lucide-react-native";
import { memo } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import { Avatar, cx, haptics, IconButton, Text, TonePill } from "@/design";
import { useFormatters } from "@/lib/format";
import { toneSpecs } from "@/theme/status";
import { useCSSColor, useToneColors } from "@/theme/use-theme-colors";

import {
  dayStatusVisual,
  MARKABLE_STATUSES,
  type DayRow,
  type DayStatus,
  type DraftMark,
  type LockReason,
  type MarkableStatus,
} from "../model";

function MarkChoice({
  status,
  isSelected,
  isDisabled,
  studentName,
  onPress,
}: {
  status: MarkableStatus;
  isSelected: boolean;
  isDisabled: boolean;
  studentName: string;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const visual = dayStatusVisual(status);
  const tone = useToneColors(visual.tone);
  const muted = useCSSColor("mutedForeground");
  const spec = toneSpecs[visual.tone].className;
  const Icon = visual.icon;
  const label = t(`staffAttendance.status.${status}`);
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      disabled={isDisabled}
      accessibilityRole="radio"
      accessibilityState={{ checked: isSelected, disabled: isDisabled }}
      accessibilityLabel={t("staffAttendance.row.choiceLabel", { status: label, name: studentName })}
      className={cx(
        "flex-1 flex-row items-center justify-center gap-1.5 rounded-xl border px-2 active:opacity-70",
        isSelected ? cx(spec.bg, spec.border) : "border-border bg-background",
        isDisabled && "opacity-50",
      )}
      style={{ minHeight: 44, borderCurve: "continuous" }}
    >
      <Icon size={16} color={isSelected ? tone.fg : muted} strokeWidth={2.2} />
      <Text
        variant="subhead"
        numberOfLines={1}
        className={isSelected ? cx(spec.text, "font-semibold") : "text-muted-foreground"}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export interface AttendanceRosterRowProps {
  row: DayRow;
  /** What the row shows: the draft status when changed, else the saved day status. */
  shownStatus: DayStatus;
  draft: DraftMark | undefined;
  lock: LockReason | null;
  /** Property timezone (mark times). */
  tz: string;
  /** Show the Present / Absent / Late choice (marking is possible today for this role). */
  canChoose: boolean;
  isBusy: boolean;
  hasActions: boolean;
  onChoose: (row: DayRow, status: MarkableStatus) => void;
  onEditRemark: (row: DayRow) => void;
  onOpenActions: (row: DayRow) => void;
  /** Selection mode (bulk tools); undefined = normal row. */
  selection?: { isSelected: boolean; isSelectable: boolean; onToggle: (row: DayRow) => void };
}

function AttendanceRosterRowImpl({
  row,
  shownStatus,
  draft,
  lock,
  tz,
  canChoose,
  isBusy,
  hasActions,
  onChoose,
  onEditRemark,
  onOpenActions,
  selection,
}: AttendanceRosterRowProps) {
  const { t } = useTranslation();
  const muted = useCSSColor("mutedForeground");
  const primary = useCSSColor("primary");
  const visual = dayStatusVisual(shownStatus);
  const statusLabel = t(`staffAttendance.status.${shownStatus}`);
  const passFmt = useFormatters(row.outPass?.tz ?? tz);
  const markFmt = useFormatters(tz);

  const place = [
    row.stay?.room ? t("staffAttendance.row.room", { room: row.stay.room }) : null,
    row.stay?.bed ? t("staffAttendance.row.bed", { bed: row.stay.bed }) : null,
    row.stay?.block,
  ]
    .filter(Boolean)
    .join(" · ");
  const subtitle = [row.admissionNumber, place].filter(Boolean).join(" · ");

  const remark = draft ? draft.notes : row.mark && row.mark.status === row.status ? (row.mark.notes ?? "") : "";
  const showChoice = canChoose && lock === null;
  const selected: MarkableStatus | null =
    draft?.status ?? (row.status === "PRESENT" || row.status === "ABSENT" || row.status === "LATE" ? row.status : null);
  const lockText =
    lock === "outPass" && row.outPass
      ? t(row.outPass.isOverdue ? "staffAttendance.row.outPassOverdue" : "staffAttendance.row.outPass", {
          out: passFmt.time(row.outPass.outAt),
          due: passFmt.time(row.outPass.expectedInAt),
        })
      : // Day-wide reasons (another day, no permission, a failed lookup) are one banner above the list.
        lock === "leave" || lock === "outPass" || lock === "otherBlock"
        ? t(`staffAttendance.lock.${lock}`)
        : null;
  const markedAt =
    !draft && row.mark && row.mark.status === row.status
      ? t("staffAttendance.row.markedAt", { time: markFmt.time(row.mark.marked_at) })
      : null;

  if (selection) {
    const CheckIcon = selection.isSelected ? SquareCheck : Square;
    return (
      <Pressable
        onPress={() => {
          haptics.selection();
          selection.onToggle(row);
        }}
        disabled={!selection.isSelectable || isBusy}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selection.isSelected, disabled: !selection.isSelectable }}
        accessibilityLabel={[row.fullName, subtitle, statusLabel, draft ? t("staffAttendance.row.unsaved") : null]
          .filter(Boolean)
          .join(", ")}
        accessibilityHint={selection.isSelectable ? undefined : t("staffAttendance.bulk.notSelectable")}
        className={cx("flex-row items-center gap-3 px-4 py-3 active:opacity-70", !selection.isSelectable && "opacity-50")}
        style={{ minHeight: 56 }}
      >
        <CheckIcon size={24} color={selection.isSelected ? primary : muted} strokeWidth={2} />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="body" className="font-semibold" numberOfLines={1}>
            {row.fullName}
          </Text>
          {subtitle ? (
            <Text variant="footnote" color="muted" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        <TonePill tone={visual.tone} icon={visual.icon} label={statusLabel} size="sm" />
      </Pressable>
    );
  }

  return (
    <View className="gap-3 px-4 py-3">
      <View className="flex-row items-center gap-3">
        <Avatar name={row.fullName} size="md" isDecorative />
        <View
          className="min-w-0 flex-1 gap-0.5"
          accessible
          accessibilityLabel={[row.fullName, subtitle, statusLabel, draft ? t("staffAttendance.row.unsaved") : null]
            .filter(Boolean)
            .join(", ")}
        >
          <Text variant="body" className="font-semibold" numberOfLines={1}>
            {row.fullName}
          </Text>
          {subtitle ? (
            <Text variant="footnote" color="muted" numberOfLines={1}>
              {subtitle}
            </Text>
          ) : null}
          <View className="mt-1 flex-row flex-wrap items-center gap-1.5">
            <TonePill tone={visual.tone} icon={visual.icon} label={statusLabel} size="sm" />
            {draft ? (
              <TonePill tone="warning" icon={PencilLine} label={t("staffAttendance.row.unsaved")} size="sm" />
            ) : markedAt ? (
              <Text variant="caption1" color="muted">
                {markedAt}
              </Text>
            ) : null}
          </View>
        </View>
        {hasActions ? (
          <IconButton
            icon={Ellipsis}
            variant="ghost"
            accessibilityLabel={t("staffAttendance.row.actionsLabel", { name: row.fullName })}
            onPress={() => onOpenActions(row)}
          />
        ) : null}
      </View>

      {lockText ? (
        <View className="flex-row items-start gap-2">
          <Lock size={14} color={muted} strokeWidth={2} style={{ marginTop: 2 }} />
          <Text variant="footnote" color="muted" className="min-w-0 flex-1">
            {lockText}
          </Text>
        </View>
      ) : null}

      {showChoice ? (
        <View
          className="flex-row gap-2"
          accessibilityRole="radiogroup"
          accessibilityLabel={t("staffAttendance.row.choiceGroup", { name: row.fullName })}
        >
          {MARKABLE_STATUSES.map((s) => (
            <MarkChoice
              key={s}
              status={s}
              isSelected={selected === s}
              isDisabled={isBusy}
              studentName={row.fullName}
              onPress={() => onChoose(row, s)}
            />
          ))}
        </View>
      ) : null}

      {remark.trim() ? (
        <Pressable
          onPress={showChoice && selected !== "PRESENT" ? () => onEditRemark(row) : undefined}
          disabled={!showChoice || selected === "PRESENT" || isBusy}
          accessibilityRole={showChoice && selected !== "PRESENT" ? "button" : "text"}
          accessibilityHint={showChoice && selected !== "PRESENT" ? t("staffAttendance.row.editRemarkHint") : undefined}
          className="flex-row items-start gap-2 rounded-xl bg-secondary px-3 py-2"
          style={{ minHeight: 44, borderCurve: "continuous" }}
        >
          <MessageSquareText size={14} color={muted} strokeWidth={2} style={{ marginTop: 3 }} />
          <Text variant="footnote" className="min-w-0 flex-1">
            {t("staffAttendance.row.remark", { remark: remark.trim() })}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export const AttendanceRosterRow = memo(AttendanceRosterRowImpl);
