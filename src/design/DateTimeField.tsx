/**
 * DateTimeField: pick a date + time with the platform's own picker.
 *
 * - iOS: SwiftUI `DatePicker` (compact style) via `@expo/ui` community
 *   DateTimePicker: the two native date and time capsules sit on the right
 *   of the row and open the system calendar / time wheel popovers. Tinted
 *   with the brand primary, pinned to the in-app theme and the en_IN locale.
 * - Android: two Material 3 chips (date, time). Tapping one mounts the
 *   Compose `DatePickerDialog` / `TimePickerDialog` (`presentation="dialog"`),
 *   which unmounts again on confirm or dismiss, as the API expects.
 * - No @expo/ui in the build (old dev build) or web: steppers (±1 day,
 *   ±30 minutes) so the field still works and stays accessible.
 *
 * Checked against node_modules/@expo/ui/build/community/datetime-picker/types.d.ts
 * (value, onValueChange, onDismiss, mode, display, minimumDate, maximumDate,
 * accentColor, themeVariant, locale, presentation, positive/negativeButton).
 *
 * The value is always a Date (seed a sensible default); validation messages
 * come from the form via `errorMessage`.
 */
import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { CalendarDays, ChevronLeft, ChevronRight, Clock } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, View } from "react-native";

import { cx } from "@/design/cx";
import { haptics } from "@/design/haptics";
import { hasExpoUI } from "@/design/native-ui";
import { Text } from "@/design/Text";
import { useFormatters } from "@/lib/format";
import { useColorSchemeName, useCSSColor } from "@/theme/use-theme-colors";

export type DateTimeFieldProps = {
  label: string;
  value: Date;
  onChange: (next: Date) => void;
  minimumDate?: Date;
  maximumDate?: Date;
  description?: string;
  errorMessage?: string | null;
  isDisabled?: boolean;
  className?: string;
  testID?: string;
};

const STEP_MINUTES = 30;

function addMinutes(date: Date, minutes: number): Date {
  return new Date(date.getTime() + minutes * 60_000);
}

/** Label + helper/error column shared by every variant. */
function FieldText({
  label,
  description,
  errorMessage,
}: {
  label: string;
  description?: string;
  errorMessage?: string | null;
}) {
  return (
    <View className="min-w-0 flex-1 gap-0.5">
      <Text variant="subhead" className="font-medium">
        {label}
      </Text>
      {errorMessage ? (
        <Text variant="footnote" className="text-tone-danger" accessibilityRole="alert">
          {errorMessage}
        </Text>
      ) : description ? (
        <Text variant="footnote" color="muted">
          {description}
        </Text>
      ) : null}
    </View>
  );
}

function Chip({
  icon: Icon,
  text,
  onPress,
  accessibilityLabel,
  isDisabled,
}: {
  icon: typeof CalendarDays;
  text: string;
  onPress: () => void;
  accessibilityLabel: string;
  isDisabled: boolean;
}) {
  const tint = useCSSColor("primary");
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: isDisabled }}
      className="flex-row items-center gap-1.5 rounded-xl border border-border bg-default px-3 active:opacity-70"
      style={{ minHeight: 44, borderCurve: "continuous" }}
    >
      <Icon size={16} color={tint} strokeWidth={2} />
      <Text variant="subhead" className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
        {text}
      </Text>
    </Pressable>
  );
}

function StepButton({
  icon: Icon,
  label,
  onPress,
  isDisabled,
}: {
  icon: typeof ChevronLeft;
  label: string;
  onPress: () => void;
  isDisabled: boolean;
}) {
  const color = useCSSColor("foreground");
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      className={cx("items-center justify-center rounded-full bg-default active:opacity-70", isDisabled && "opacity-40")}
      style={{ width: 44, height: 44 }}
    >
      <Icon size={18} color={color} strokeWidth={2.2} />
    </Pressable>
  );
}

export function DateTimeField({
  label,
  value,
  onChange,
  minimumDate,
  maximumDate,
  description,
  errorMessage,
  isDisabled = false,
  className,
  testID,
}: DateTimeFieldProps) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const scheme = useColorSchemeName();
  const tint = useCSSColor("primary");
  const [picking, setPicking] = useState<"date" | "time" | null>(null);

  const commit = (next: Date) => {
    if (next.getTime() === value.getTime()) return;
    haptics.selection();
    onChange(next);
  };

  const container = cx(
    "rounded-2xl border bg-card px-4 py-3",
    errorMessage ? "border-tone-danger-border" : "border-border",
    className,
  );

  // iOS: native compact SwiftUI date + time capsules.
  if (Platform.OS === "ios" && hasExpoUI) {
    return (
      <View className={cx(container, "flex-row items-center gap-3")} style={{ borderCurve: "continuous" }} testID={testID}>
        <FieldText label={label} description={description} errorMessage={errorMessage} />
        <DateTimePicker
          value={value}
          mode="datetime"
          display="compact"
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          accentColor={tint}
          themeVariant={scheme}
          locale="en_IN"
          disabled={isDisabled}
          onValueChange={(_event, next) => commit(next)}
        />
      </View>
    );
  }

  // Android: Material 3 date / time dialogs behind two chips.
  if (Platform.OS === "android" && hasExpoUI) {
    return (
      <View className={cx(container, "gap-3")} style={{ borderCurve: "continuous" }} testID={testID}>
        <FieldText label={label} description={description} errorMessage={errorMessage} />
        <View className="flex-row flex-wrap gap-2">
          <Chip
            icon={CalendarDays}
            text={fmt.weekdayDayMonth(value)}
            isDisabled={isDisabled}
            accessibilityLabel={t("picker.changeDate", { label, value: fmt.date(value) })}
            onPress={() => setPicking("date")}
          />
          <Chip
            icon={Clock}
            text={fmt.time(value)}
            isDisabled={isDisabled}
            accessibilityLabel={t("picker.changeTime", { label, value: fmt.time(value) })}
            onPress={() => setPicking("time")}
          />
        </View>
        {picking ? (
          <DateTimePicker
            value={value}
            mode={picking}
            presentation="dialog"
            minimumDate={picking === "date" ? minimumDate : undefined}
            maximumDate={picking === "date" ? maximumDate : undefined}
            accentColor={tint}
            positiveButton={{ label: t("common.done") }}
            negativeButton={{ label: t("common.cancel") }}
            onValueChange={(_event, next) => {
              setPicking(null);
              commit(next);
            }}
            onDismiss={() => setPicking(null)}
          />
        ) : null}
      </View>
    );
  }

  // Fallback: steppers (no native picker module in this build).
  const minTime = minimumDate?.getTime() ?? Number.NEGATIVE_INFINITY;
  const maxTime = maximumDate?.getTime() ?? Number.POSITIVE_INFINITY;
  const step = (minutes: number) => {
    const next = addMinutes(value, minutes);
    if (next.getTime() < minTime || next.getTime() > maxTime) return;
    commit(next);
  };
  return (
    <View className={cx(container, "gap-3")} style={{ borderCurve: "continuous" }} testID={testID}>
      <FieldText label={label} description={description} errorMessage={errorMessage} />
      <View className="flex-row items-center justify-between gap-2">
        <StepButton
          icon={ChevronLeft}
          label={t("picker.previousDay")}
          isDisabled={isDisabled || addMinutes(value, -1440).getTime() < minTime}
          onPress={() => step(-1440)}
        />
        <Text variant="subhead" className="flex-1 text-center font-semibold">
          {fmt.weekdayDayMonth(value)}
        </Text>
        <StepButton
          icon={ChevronRight}
          label={t("picker.nextDay")}
          isDisabled={isDisabled || addMinutes(value, 1440).getTime() > maxTime}
          onPress={() => step(1440)}
        />
      </View>
      <View className="flex-row items-center justify-between gap-2">
        <StepButton
          icon={ChevronLeft}
          label={t("picker.earlier", { minutes: STEP_MINUTES })}
          isDisabled={isDisabled || addMinutes(value, -STEP_MINUTES).getTime() < minTime}
          onPress={() => step(-STEP_MINUTES)}
        />
        <Text
          variant="subhead"
          className="flex-1 text-center font-semibold"
          style={{ fontVariant: ["tabular-nums"] }}
        >
          {fmt.time(value)}
        </Text>
        <StepButton
          icon={ChevronRight}
          label={t("picker.later", { minutes: STEP_MINUTES })}
          isDisabled={isDisabled || addMinutes(value, STEP_MINUTES).getTime() > maxTime}
          onPress={() => step(STEP_MINUTES)}
        />
      </View>
    </View>
  );
}
