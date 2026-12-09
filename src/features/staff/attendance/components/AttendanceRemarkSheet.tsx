/**
 * Absent / Late need a remark (web AttendanceRemarkDialog; bulkMarkAttendance
 * rejects them without one). Prefilled with the student's saved remark, with
 * quick picks for the common reasons. Confirming only updates the draft; the
 * roster's Save sends it. A bulk request (web askRemark on a selection) puts
 * one remark on every selected student.
 */
import { Check } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import { Button, ChoiceChip, Sheet, TextInputField } from "@/design";

import { REMARK_MAX, type MarkableStatus } from "../model";

export interface RemarkRequest {
  /** One student, or every student of a bulk selection. */
  studentIds: readonly string[];
  /** The student's name, or "3 students" for a bulk request. */
  name: string;
  status: Exclude<MarkableStatus, "PRESENT">;
  initialRemark: string;
}

const QUICK_PICKS = ["sick", "medical", "wentHome", "lateEntry", "class"] as const;

export function AttendanceRemarkSheet({
  request,
  dayLabel,
  onCancel,
  onConfirm,
}: {
  request: RemarkRequest | null;
  dayLabel: string;
  onCancel: () => void;
  onConfirm: (request: RemarkRequest, remark: string) => void;
}) {
  const { t } = useTranslation();
  const [remark, setRemark] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (request) {
      setRemark(request.initialRemark);
      setError(null);
    }
  }, [request]);

  const status = request ? t(`staffAttendance.status.${request.status}`) : "";
  const confirm = () => {
    if (!request) return;
    const value = remark.trim();
    if (!value) {
      setError(t("staffAttendance.remark.required"));
      return;
    }
    onConfirm(request, value.slice(0, REMARK_MAX));
  };

  return (
    <Sheet
      isOpen={request !== null}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
      title={t("staffAttendance.remark.title", { status })}
      description={request ? t("staffAttendance.remark.body", { name: request.name, status, day: dayLabel }) : undefined}
      footer={
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button label={t("common.cancel")} variant="secondary" isFullWidth onPress={onCancel} />
          </View>
          <View className="flex-1">
            <Button
              label={t("staffAttendance.remark.confirm", { status })}
              icon={Check}
              isFullWidth
              haptic="impact"
              onPress={confirm}
            />
          </View>
        </View>
      }
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerClassName="gap-2"
        accessibilityLabel={t("staffAttendance.remark.quickLabel")}
      >
        {QUICK_PICKS.map((key) => {
          const label = t(`staffAttendance.remark.quick.${key}`);
          return (
            <ChoiceChip
              key={key}
              label={label}
              isSelected={remark.trim() === label}
              onPress={() => {
                setRemark(label);
                setError(null);
              }}
            />
          );
        })}
      </ScrollView>
      <TextInputField
        label={t("staffAttendance.remark.label")}
        placeholder={t("staffAttendance.remark.placeholder")}
        value={remark}
        onChangeText={(v) => {
          setRemark(v);
          if (error) setError(null);
        }}
        maxLength={REMARK_MAX}
        minLines={3}
        multiline
        isRequired
        errorMessage={error}
        returnKeyType="done"
        submitBehavior="blurAndSubmit"
        onSubmitEditing={confirm}
      />
    </Sheet>
  );
}
