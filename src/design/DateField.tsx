/**
 * DateField: pick a CALENDAR DAY ("YYYY-MM-DD") with the platform's own picker.
 * The date-only sibling of `DateTimeField`, for leave ranges and move-out
 * dates, which are calendar days on the property's clock (plan D6), never
 * instants.
 *
 * - iOS: SwiftUI `DatePicker` (compact, date only) via the `@expo/ui`
 *   community DateTimePicker, tinted brand, pinned to the app theme and the en_IN locale.
 * - Android: one Material 3 chip that mounts the Compose `DatePickerDialog`
 *   (`presentation="dialog"`, unmounted again on confirm or dismiss).
 * - No @expo/ui in the build: ±1 day steppers, still accessible.
 *
 * Keys are mapped to and from a LOCAL Date at noon, so the device timezone
 * can never move the chosen day (min / max are the local start / end of the
 * bounding days). Checked against
 * node_modules/@expo/ui/build/community/datetime-picker/types.d.ts.
 */
import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, View } from "react-native";

import { cx } from "@/design/cx";
import { haptics } from "@/design/haptics";
import { hasExpoUI } from "@/design/native-ui";
import { Text } from "@/design/Text";
import { APP_LOCALE } from "@/lib/format";
import { formatInProperty, shiftDateKey } from "@/lib/property-time";
import { useColorSchemeName, useCSSColor } from "@/theme/use-theme-colors";

export type DateFieldProps = {
  label: string;
  /** Calendar day, "YYYY-MM-DD". */
  value: string;
  onChange: (next: string) => void;
  /** Earliest selectable day ("YYYY-MM-DD"), inclusive. */
  minimumDate?: string;
  /** Latest selectable day ("YYYY-MM-DD"), inclusive. */
  maximumDate?: string;
  description?: string;
  errorMessage?: string | null;
  isDisabled?: boolean;
  className?: string;
  testID?: string;
};

const KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

function keyToLocalDate(key: string, hour: number, minute = 0): Date {
  const m = KEY.exec(key);
  if (!m) return new Date();
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), hour, minute, 0, 0);
}

function localDateToKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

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

function StepButton({
  isNext,
  label,
  onPress,
  isDisabled,
}: {
  isNext: boolean;
  label: string;
  onPress: () => void;
  isDisabled: boolean;
}) {
  const color = useCSSColor("foreground");
  const Icon = isNext ? ChevronRight : ChevronLeft;
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled }}
      className={cx("items-center justify-center rounded-full bg-default active:opacity-70", isDisabled && "opacity-40")}
      style={{ width: 44, height: 44 }}
    >
      <Icon size={18} color={color} strokeWidth={2.2} />
    </Pressable>
  );
}

export function DateField({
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
}: DateFieldProps) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const scheme = useColorSchemeName();
  const tint = useCSSColor("primary");
  const [isPicking, setPicking] = useState(false);

  const display = formatInProperty(value, null, { weekday: "short", day: "numeric", month: "short", year: "numeric" }, locale);
  const minDate = minimumDate ? keyToLocalDate(minimumDate, 0) : undefined;
  const maxDate = maximumDate ? keyToLocalDate(maximumDate, 23, 59) : undefined;

  const commit = (nextKey: string) => {
    if (nextKey === value) return;
    if (minimumDate && nextKey < minimumDate) return;
    if (maximumDate && nextKey > maximumDate) return;
    haptics.selection();
    onChange(nextKey);
  };

  const container = cx(
    "rounded-2xl border bg-card px-4 py-3",
    errorMessage ? "border-tone-danger-border" : "border-border",
    className,
  );

  if (Platform.OS === "ios" && hasExpoUI) {
    return (
      <View
        className={cx(container, "flex-row items-center gap-3")}
        style={{ borderCurve: "continuous", minHeight: 56 }}
        testID={testID}
      >
        <FieldText label={label} description={description} errorMessage={errorMessage} />
        <DateTimePicker
          value={keyToLocalDate(value, 12)}
          mode="date"
          display="compact"
          minimumDate={minDate}
          maximumDate={maxDate}
          accentColor={tint}
          themeVariant={scheme}
          locale="en_IN"
          disabled={isDisabled}
          onValueChange={(_event, next) => commit(localDateToKey(next))}
        />
      </View>
    );
  }

  if (Platform.OS === "android" && hasExpoUI) {
    return (
      <View className={cx(container, "gap-3")} style={{ borderCurve: "continuous" }} testID={testID}>
        <FieldText label={label} description={description} errorMessage={errorMessage} />
        <Pressable
          onPress={() => setPicking(true)}
          disabled={isDisabled}
          accessibilityRole="button"
          accessibilityLabel={t("picker.changeDate", { label, value: display })}
          accessibilityState={{ disabled: isDisabled }}
          className="flex-row items-center gap-2 self-start rounded-xl border border-border bg-default px-3 active:opacity-70"
          style={{ minHeight: 44, borderCurve: "continuous" }}
        >
          <CalendarDays size={16} color={tint} strokeWidth={2} />
          <Text variant="subhead" className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
            {display}
          </Text>
        </Pressable>
        {isPicking ? (
          <DateTimePicker
            value={keyToLocalDate(value, 12)}
            mode="date"
            presentation="dialog"
            minimumDate={minDate}
            maximumDate={maxDate}
            accentColor={tint}
            positiveButton={{ label: t("common.done") }}
            negativeButton={{ label: t("common.cancel") }}
            onValueChange={(_event, next) => {
              setPicking(false);
              commit(localDateToKey(next));
            }}
            onDismiss={() => setPicking(false)}
          />
        ) : null}
      </View>
    );
  }

  const prev = shiftDateKey(value, -1);
  const next = shiftDateKey(value, 1);
  return (
    <View className={cx(container, "gap-3")} style={{ borderCurve: "continuous" }} testID={testID}>
      <FieldText label={label} description={description} errorMessage={errorMessage} />
      <View className="flex-row items-center justify-between gap-2">
        <StepButton
          isNext={false}
          label={t("picker.previousDay")}
          isDisabled={isDisabled || (minimumDate !== undefined && prev < minimumDate)}
          onPress={() => commit(prev)}
        />
        <Text variant="subhead" className="flex-1 text-center font-semibold">
          {display}
        </Text>
        <StepButton
          isNext
          label={t("picker.nextDay")}
          isDisabled={isDisabled || (maximumDate !== undefined && next > maximumDate)}
          onPress={() => commit(next)}
        />
      </View>
    </View>
  );
}
