/**
 * A notice time (schedule / expiry) picked on the property's clock: the
 * native DateTimeField shows the property's wall-clock time (shifted with
 * toPropertyWallClock) and hands back the real instant
 * (fromPropertyWallClock), so a warden travelling in another zone still
 * schedules in hostel time. Optional fields start empty ("No expiry") with
 * a Set button and can be cleared again.
 */
import { CalendarPlus, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, DateTimeField, IconButton, Text } from "@/design";
import { fromPropertyWallClock, toPropertyWallClock } from "@/lib/property-time";

export function NoticeTimeField({
  label,
  valueMs,
  onChange,
  tz,
  emptyText,
  seedMs,
  minimumMs,
  isClearable = false,
  description,
  errorMessage,
  isDisabled = false,
}: {
  label: string;
  valueMs: number | null;
  onChange: (next: number | null) => void;
  tz: string;
  /** Shown while no time is set ("No expiry", "Not picked yet"). */
  emptyText: string;
  /** The instant Set starts from. */
  seedMs: () => number;
  minimumMs?: number;
  isClearable?: boolean;
  description?: string;
  errorMessage?: string | null;
  isDisabled?: boolean;
}) {
  const { t } = useTranslation();

  if (valueMs === null) {
    return (
      <View className="flex-row items-center gap-3" style={{ minHeight: 44 }}>
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="subhead" className="font-medium">
            {label}
          </Text>
          {errorMessage ? (
            <Text variant="footnote" className="text-tone-danger" accessibilityRole="alert">
              {errorMessage}
            </Text>
          ) : (
            <Text variant="footnote" color="muted">
              {description ? `${emptyText} · ${description}` : emptyText}
            </Text>
          )}
        </View>
        <Button
          label={t("staffNotices.form.setTime")}
          icon={CalendarPlus}
          variant="outline"
          size="sm"
          haptic="selection"
          isDisabled={isDisabled}
          accessibilityLabel={t("picker.setTime", { label })}
          onPress={() => onChange(seedMs())}
        />
      </View>
    );
  }

  return (
    <View className="flex-row items-start gap-2">
      <View className="min-w-0 flex-1">
        <DateTimeField
          label={label}
          value={toPropertyWallClock(valueMs, tz)}
          onChange={(wall) => onChange(fromPropertyWallClock(wall, tz))}
          minimumDate={minimumMs !== undefined ? toPropertyWallClock(minimumMs, tz) : undefined}
          description={description}
          errorMessage={errorMessage}
          isDisabled={isDisabled}
        />
      </View>
      {isClearable ? (
        <IconButton
          icon={X}
          variant="ghost"
          accessibilityLabel={t("picker.clearTime", { label })}
          isDisabled={isDisabled}
          onPress={() => onChange(null)}
        />
      ) : null}
    </View>
  );
}
