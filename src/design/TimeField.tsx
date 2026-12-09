/**
 * TimeField: pick a wall-clock time ("HH:MM", 24 h) with the platform's own
 * picker, for times that carry no date or zone (a meal's serve time is the
 * property's wall clock by definition).
 *
 * - iOS: SwiftUI `DatePicker` (compact, time only) via `@expo/ui`.
 * - Android: one Material 3 chip; tapping it mounts the Compose
 *   `TimePickerDialog` (`presentation="dialog"`), unmounted on confirm or
 *   dismiss, as the API expects.
 * - No @expo/ui in the build: ±15 minute steppers.
 * - Optional value: an empty string shows "Not set" with a Set button, and a
 *   Clear button is offered while a time is set (`isClearable`).
 *
 * Same API base as DateTimeField (checked against
 * node_modules/@expo/ui/build/community/datetime-picker/types.d.ts: value,
 * onValueChange, onDismiss, mode "time", display, is24Hour, accentColor,
 * themeVariant, locale, presentation, positive/negativeButton).
 */
import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { ChevronLeft, ChevronRight, Clock, X } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, View } from "react-native";

import { cx } from "@/design/cx";
import { haptics } from "@/design/haptics";
import { hasExpoUI } from "@/design/native-ui";
import { Text } from "@/design/Text";
import { useFormatters } from "@/lib/format";
import { useColorSchemeName, useCSSColor } from "@/theme/use-theme-colors";

export type TimeFieldProps = {
  label: string;
  /** "HH:MM" (24 h) or "" for no time. */
  value: string;
  onChange: (next: string) => void;
  /** Seed shown when the picker opens on an empty value ("HH:MM"). */
  defaultTime?: string;
  isClearable?: boolean;
  description?: string;
  errorMessage?: string | null;
  isDisabled?: boolean;
  className?: string;
  testID?: string;
};

const STEP_MINUTES = 15;
const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

/** "HH:MM" → a Date on a fixed day with those device-local hours / minutes. */
function toDate(value: string, fallback: string): Date {
  const m = HHMM.exec(value) ?? HHMM.exec(fallback);
  return new Date(2000, 0, 1, Number(m?.[1] ?? 8), Number(m?.[2] ?? 0));
}

function toValue(d: Date): string {
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function SmallButton({
  icon: Icon,
  label,
  onPress,
  isDisabled,
}: {
  icon: typeof Clock;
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
      accessibilityState={{ disabled: isDisabled }}
      hitSlop={4}
      className={cx("items-center justify-center rounded-full bg-default active:opacity-70", isDisabled && "opacity-40")}
      style={{ width: 44, height: 44 }}
    >
      <Icon size={18} color={color} strokeWidth={2.2} />
    </Pressable>
  );
}

export function TimeField({
  label,
  value,
  onChange,
  defaultTime = "08:00",
  isClearable = false,
  description,
  errorMessage,
  isDisabled = false,
  className,
  testID,
}: TimeFieldProps) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const scheme = useColorSchemeName();
  const tint = useCSSColor("primary");
  const [isPicking, setPicking] = useState(false);
  const hasValue = HHMM.test(value);
  const date = toDate(value, defaultTime);
  const shown = hasValue ? fmt.time(date) : t("picker.timeNotSet");

  const commit = (next: string) => {
    if (next === value) return;
    haptics.selection();
    onChange(next);
  };

  const container = cx(
    "rounded-2xl border bg-card px-4 py-3",
    errorMessage ? "border-tone-danger-border" : "border-border",
    className,
  );

  const text = (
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

  const clear =
    isClearable && hasValue ? (
      <SmallButton icon={X} label={t("picker.clearTime", { label })} isDisabled={isDisabled} onPress={() => commit("")} />
    ) : null;

  // iOS: the native compact time capsule (shown once a time is set; "Set" seeds it).
  if (Platform.OS === "ios" && hasExpoUI) {
    return (
      <View className={cx(container, "flex-row items-center gap-3")} style={{ borderCurve: "continuous" }} testID={testID}>
        {text}
        {hasValue ? (
          <>
            <DateTimePicker
              value={date}
              mode="time"
              display="compact"
              accentColor={tint}
              themeVariant={scheme}
              locale="en_IN"
              disabled={isDisabled}
              onValueChange={(_event, next) => commit(toValue(next))}
            />
            {clear}
          </>
        ) : (
          <Pressable
            onPress={() => commit(toValue(date))}
            disabled={isDisabled}
            accessibilityRole="button"
            accessibilityLabel={t("picker.setTime", { label })}
            className="flex-row items-center gap-1.5 rounded-xl border border-border bg-default px-3 active:opacity-70"
            style={{ minHeight: 44, borderCurve: "continuous" }}
          >
            <Clock size={16} color={tint} strokeWidth={2} />
            <Text variant="subhead" className="font-semibold">
              {t("picker.timeNotSet")}
            </Text>
          </Pressable>
        )}
      </View>
    );
  }

  // Android: a chip opening the Material 3 time dialog.
  if (Platform.OS === "android" && hasExpoUI) {
    return (
      <View className={cx(container, "flex-row items-center gap-3")} style={{ borderCurve: "continuous" }} testID={testID}>
        {text}
        <Pressable
          onPress={() => setPicking(true)}
          disabled={isDisabled}
          accessibilityRole="button"
          accessibilityLabel={t("picker.changeTime", { label, value: shown })}
          accessibilityState={{ disabled: isDisabled }}
          className="flex-row items-center gap-1.5 rounded-xl border border-border bg-default px-3 active:opacity-70"
          style={{ minHeight: 44, borderCurve: "continuous" }}
        >
          <Clock size={16} color={tint} strokeWidth={2} />
          <Text variant="subhead" className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
            {shown}
          </Text>
        </Pressable>
        {clear}
        {isPicking ? (
          <DateTimePicker
            value={date}
            mode="time"
            presentation="dialog"
            accentColor={tint}
            positiveButton={{ label: t("common.done") }}
            negativeButton={{ label: t("common.cancel") }}
            onValueChange={(_event, next) => {
              setPicking(false);
              commit(toValue(next));
            }}
            onDismiss={() => setPicking(false)}
          />
        ) : null}
      </View>
    );
  }

  // Fallback: steppers (no native picker module in this build).
  const step = (minutes: number) => commit(toValue(new Date(date.getTime() + minutes * 60_000)));
  return (
    <View className={cx(container, "gap-3")} style={{ borderCurve: "continuous" }} testID={testID}>
      {text}
      <View className="flex-row items-center justify-between gap-2">
        <SmallButton
          icon={ChevronLeft}
          label={t("picker.earlier", { minutes: STEP_MINUTES })}
          isDisabled={isDisabled}
          onPress={() => step(-STEP_MINUTES)}
        />
        <Text variant="subhead" className="flex-1 text-center font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
          {shown}
        </Text>
        <SmallButton
          icon={ChevronRight}
          label={t("picker.later", { minutes: STEP_MINUTES })}
          isDisabled={isDisabled}
          onPress={() => step(STEP_MINUTES)}
        />
        {clear}
      </View>
    </View>
  );
}
