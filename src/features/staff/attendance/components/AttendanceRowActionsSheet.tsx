/**
 * Per-student actions (web roster row menu): undo an unsaved change, edit the
 * remark, open the student's profile, clear the saved mark (back to Not
 * marked; any day, needs attendance_delete on the mark's block, never for a
 * leave / out-pass row). Clearing asks for confirmation first.
 */
import { Eraser, PencilLine, RotateCcw, UserRound } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Banner, Button, Sheet } from "@/design";

import type { DayRow } from "../model";

export interface RowActions {
  row: DayRow;
  lockText: string | null;
  canUndo: boolean;
  canEditRemark: boolean;
  canOpenStudent: boolean;
  canClear: boolean;
}

export function AttendanceRowActionsSheet({
  actions,
  isClearing,
  onClose,
  onUndo,
  onEditRemark,
  onOpenStudent,
  onClear,
}: {
  actions: RowActions | null;
  isClearing: boolean;
  onClose: () => void;
  onUndo: (row: DayRow) => void;
  onEditRemark: (row: DayRow) => void;
  onOpenStudent: (row: DayRow) => void;
  onClear: (row: DayRow) => void;
}) {
  const { t } = useTranslation();
  const row = actions?.row;
  return (
    <Sheet
      isOpen={actions !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={row?.fullName}
      description={row?.admissionNumber}
    >
      {actions && row ? (
        <View className="gap-3">
          {actions.lockText ? <Banner tone="neutral" description={actions.lockText} /> : null}
          {actions.canUndo ? (
            <Button
              label={t("staffAttendance.actions.undo")}
              icon={RotateCcw}
              variant="secondary"
              isFullWidth
              onPress={() => onUndo(row)}
            />
          ) : null}
          {actions.canEditRemark ? (
            <Button
              label={t("staffAttendance.actions.editRemark")}
              icon={PencilLine}
              variant="secondary"
              isFullWidth
              onPress={() => onEditRemark(row)}
            />
          ) : null}
          {actions.canOpenStudent ? (
            <Button
              label={t("staffAttendance.actions.viewStudent")}
              icon={UserRound}
              variant="secondary"
              isFullWidth
              onPress={() => onOpenStudent(row)}
            />
          ) : null}
          {actions.canClear ? (
            <Button
              label={t("staffAttendance.actions.clear")}
              icon={Eraser}
              variant="danger-soft"
              isFullWidth
              isLoading={isClearing}
              onPress={() => onClear(row)}
            />
          ) : null}
        </View>
      ) : null}
    </Sheet>
  );
}
