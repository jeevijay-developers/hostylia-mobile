/**
 * Glass date + time picker (request gate pass, leave): the native pickers of
 * `DateField` / `TimeField` / `DateTimeField` behind glass picker buttons.
 * - `GlassDateTimeField`: a Date, a date button and a time button side by
 *   side (mockup 12: "18 Dec 2026 ›" "4:00 PM ›").
 * - `GlassDateField`: one calendar day ("YYYY-MM-DD"), `DateField` on glass.
 *
 * Per platform (same picker APIs as the classic fields):
 * - Android: a `GlassSelectField` that mounts the Material 3 dialog
 *   (`presentation="dialog"`), unmounted on confirm or dismiss.
 * - iOS: the SwiftUI compact picker capsule inside a glass field shell
 *   (tapping it opens the system calendar / time popover).
 * - No @expo/ui in the build: ‹ value › steppers in a glass shell.
 */
import { DateTimePicker } from "@expo/ui/community/datetime-picker";
import { CalendarDays, ChevronLeft, ChevronRight, Clock } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Platform, Pressable, StyleSheet, Text, View } from "react-native";

import { GlassFieldLabel, GlassFieldMessage, GlassFieldShell, GlassSelectField } from "@/design/glass/GlassField";
import type { GlyphComponent } from "@/design/glass/shared";
import { haptics } from "@/design/haptics";
import { hasExpoUI } from "@/design/native-ui";
import { dateKeyToLocalDate, localDateToKey } from "@/design/picker-values";
import { APP_LOCALE, useFormatters } from "@/lib/format";
import { formatInProperty } from "@/lib/property-time";
import { useColorSchemeName, useGlassUi } from "@/theme/use-theme-colors";

type Mode = "date" | "time";

type PickerButtonProps = {
  mode: Mode;
  value: Date;
  onChange: (next: Date) => void;
  minimumDate?: Date;
  maximumDate?: Date;
  /** The field's label, for the spoken name. */
  label: string;
  isDisabled: boolean;
  isInvalid: boolean;
  /** Fallback stepper size in minutes (date mode steps one day). */
  stepMinutes: number;
  /** Half-width button (date + time side by side). */
  isCompact?: boolean;
  /** Overrides the displayed value (a calendar day has no timezone). */
  shownValue?: string;
};

/** One glass picker button for a date or a time of `value`. */
function GlassPickerButton({
  mode,
  value,
  onChange,
  minimumDate,
  maximumDate,
  label,
  isDisabled,
  isInvalid,
  stepMinutes,
  isCompact = false,
  shownValue,
}: PickerButtonProps) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const c = useGlassUi();
  const scheme = useColorSchemeName();
  const [isPicking, setPicking] = useState(false);
  const Icon = mode === "date" ? CalendarDays : Clock;
  const shown = shownValue ?? (mode === "date" ? fmt.date(value) : fmt.time(value));
  const a11y =
    mode === "date"
      ? t("picker.changeDate", { label, value: shown })
      : t("picker.changeTime", { label, value: shown });

  // Range checks: the native pickers enforce min / max themselves, the
  // steppers disable past the bounds; the form validates the final value.
  const commit = (next: Date) => {
    if (next.getTime() === value.getTime()) return;
    haptics.selection();
    onChange(next);
  };

  if (Platform.OS === "android" && hasExpoUI) {
    return (
      <View style={styles.flex}>
        <GlassSelectField
          icon={Icon}
          value={shown}
          chevron="right"
          isCompact={isCompact}
          onPress={() => setPicking(true)}
          isDisabled={isDisabled}
          isInvalid={isInvalid}
          accessibilityLabel={a11y}
        />
        {isPicking ? (
          <DateTimePicker
            value={value}
            mode={mode}
            presentation="dialog"
            minimumDate={mode === "date" ? minimumDate : undefined}
            maximumDate={mode === "date" ? maximumDate : undefined}
            accentColor={c.fieldRimFocus}
            positiveButton={{ label: t("common.done") }}
            negativeButton={{ label: t("common.cancel") }}
            onValueChange={(_event, next) => {
              setPicking(false);
              commit(next);
            }}
            onDismiss={() => setPicking(false)}
          />
        ) : null}
      </View>
    );
  }

  if (Platform.OS === "ios" && hasExpoUI) {
    return (
      <GlassFieldShell isInvalid={isInvalid} isDisabled={isDisabled} style={styles.flex}>
        <Icon size={24} color={c.accentInk} strokeWidth={1.8} />
        <DateTimePicker
          value={value}
          mode={mode}
          display="compact"
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          accentColor={c.fieldRimFocus}
          themeVariant={scheme}
          locale="en_IN"
          disabled={isDisabled}
          onValueChange={(_event, next) => commit(next)}
        />
      </GlassFieldShell>
    );
  }

  // Fallback: steppers (no native picker module in this build).
  const minutes = mode === "date" ? 1440 : stepMinutes;
  const prev = new Date(value.getTime() - minutes * 60_000);
  const next = new Date(value.getTime() + minutes * 60_000);
  return (
    <GlassFieldShell isInvalid={isInvalid} isDisabled={isDisabled} style={[styles.flex, styles.stepper]}>
      <StepButton
        isNext={false}
        label={mode === "date" ? t("picker.previousDay") : t("picker.earlier", { minutes })}
        isDisabled={isDisabled || (!!minimumDate && prev < minimumDate)}
        onPress={() => commit(prev)}
      />
      <Text style={[styles.stepValue, { color: c.ink }]} numberOfLines={1} maxFontSizeMultiplier={1.4} accessibilityLabel={`${label}, ${shown}`}>
        {shown}
      </Text>
      <StepButton
        isNext
        label={mode === "date" ? t("picker.nextDay") : t("picker.later", { minutes })}
        isDisabled={isDisabled || (!!maximumDate && next > maximumDate)}
        onPress={() => commit(next)}
      />
    </GlassFieldShell>
  );
}

function StepButton({ isNext, label, onPress, isDisabled }: { isNext: boolean; label: string; onPress: () => void; isDisabled: boolean }) {
  const c = useGlassUi();
  const Icon = isNext ? ChevronRight : ChevronLeft;
  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: isDisabled }}
      style={({ pressed }) => [styles.step, (pressed || isDisabled) && styles.dim]}
    >
      <Icon size={20} color={c.ink} strokeWidth={2.2} />
    </Pressable>
  );
}

type FieldFrameProps = {
  label: string;
  labelIcon?: GlyphComponent;
  description?: string;
  errorMessage?: string | null;
  children: ReactNode;
};

function FieldFrame({ label, labelIcon, description, errorMessage, children }: FieldFrameProps) {
  return (
    <View style={styles.field}>
      <GlassFieldLabel label={label} icon={labelIcon} />
      {children}
      <GlassFieldMessage errorMessage={errorMessage} description={description} />
    </View>
  );
}

type SharedFieldProps = {
  label: string;
  /** Leading glyph of the label row. Default `CalendarDays`. */
  labelIcon?: GlyphComponent;
  description?: string;
  errorMessage?: string | null;
  isDisabled?: boolean;
};

export type GlassDateTimeFieldProps = SharedFieldProps & {
  value: Date;
  onChange: (next: Date) => void;
  minimumDate?: Date;
  maximumDate?: Date;
};

/** Glass date + time picker: two buttons side by side (same value contract as `DateTimeField`). */
export function GlassDateTimeField({ value, onChange, minimumDate, maximumDate, isDisabled = false, ...frame }: GlassDateTimeFieldProps) {
  const shared = {
    value,
    onChange,
    minimumDate,
    maximumDate,
    label: frame.label,
    isDisabled,
    isInvalid: !!frame.errorMessage,
    stepMinutes: 30,
    isCompact: true,
  };
  return (
    <FieldFrame labelIcon={CalendarDays} {...frame}>
      <View style={styles.pair}>
        <View style={styles.dateSlot}>
          <GlassPickerButton mode="date" {...shared} />
        </View>
        <View style={styles.flex}>
          <GlassPickerButton mode="time" {...shared} />
        </View>
      </View>
    </FieldFrame>
  );
}

export type GlassDateFieldProps = SharedFieldProps & {
  /** Calendar day, "YYYY-MM-DD". */
  value: string;
  onChange: (next: string) => void;
  /** First and last selectable day ("YYYY-MM-DD"), inclusive. */
  minimumDate?: string;
  maximumDate?: string;
  className?: string;
  testID?: string;
};

/** Glass day picker (same value contract as `DateField`: keys, never instants). */
export function GlassDateField({
  value,
  onChange,
  minimumDate,
  maximumDate,
  isDisabled = false,
  className,
  testID,
  ...frame
}: GlassDateFieldProps) {
  const shown = formatInProperty(value, null, { weekday: "short", day: "numeric", month: "short", year: "numeric" }, APP_LOCALE);
  return (
    <View className={className} testID={testID}>
      <FieldFrame {...frame}>
        <View style={styles.pair}>
          <GlassPickerButton
            mode="date"
            value={dateKeyToLocalDate(value, 12)}
            onChange={(next) => {
              const key = localDateToKey(next);
              if (key === value) return;
              if (minimumDate && key < minimumDate) return;
              if (maximumDate && key > maximumDate) return;
              onChange(key);
            }}
            minimumDate={minimumDate ? dateKeyToLocalDate(minimumDate, 0) : undefined}
            maximumDate={maximumDate ? dateKeyToLocalDate(maximumDate, 23, 59) : undefined}
            label={frame.label}
            isDisabled={isDisabled}
            isInvalid={!!frame.errorMessage}
            stepMinutes={1440}
            shownValue={shown}
          />
        </View>
      </FieldFrame>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  field: { gap: 10 },
  pair: { flexDirection: "row", gap: 12 },
  dateSlot: { flex: 1.15, minWidth: 0 },
  stepper: { paddingHorizontal: 6, gap: 4 },
  step: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  stepValue: { flex: 1, fontSize: 13.6, fontWeight: "600", textAlign: "center", fontVariant: ["tabular-nums"] },
  dim: { opacity: 0.4 },
});
