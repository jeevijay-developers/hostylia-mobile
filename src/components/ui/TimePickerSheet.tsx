import { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { useThemeColors } from "@/theme/use-theme-colors";

const HOURS_12 = Array.from({ length: 12 }, (_, i) => String(i + 1));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));
const PERIODS = ["AM", "PM"] as const;
type Period = (typeof PERIODS)[number];

type TimeParts12 = {
  hour12: string;
  minute: string;
  period: Period;
};

function snapMinute(minuteNum: number) {
  const snapped = Math.round(minuteNum / 5) * 5;
  return String(snapped === 60 ? 55 : snapped).padStart(2, "0");
}

/** Parse stored 24h `HH:MM` into 12h picker parts. */
function parseTo12h(value: string): TimeParts12 {
  const match = /^([01]?\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) return { hour12: "8", minute: "00", period: "AM" };

  const hour24 = Number(match[1]);
  const minute = snapMinute(Number(match[2]));
  const period: Period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = String(hour24 % 12 === 0 ? 12 : hour24 % 12);
  return { hour12, minute, period };
}

/** Convert 12h picker parts back to stored 24h `HH:MM`. */
function to24h(hour12: string, minute: string, period: Period) {
  let hour = Number(hour12) % 12;
  if (period === "PM") hour += 12;
  return `${String(hour).padStart(2, "0")}:${minute}`;
}

function TimeColumn({
  values,
  selected,
  onSelect,
}: {
  values: readonly string[];
  selected: string;
  onSelect: (value: string) => void;
}) {
  const colors = useThemeColors();
  return (
    <ScrollView
      className="max-h-56 flex-1"
      showsVerticalScrollIndicator={false}
      contentContainerStyle={{ paddingVertical: 8 }}
    >
      {values.map((value) => {
        const active = value === selected;
        return (
          <Pressable
            key={value}
            onPress={() => onSelect(value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            className="min-h-11 items-center justify-center rounded-xl px-3"
            style={{
              backgroundColor: active ? colors.primarySoft : "transparent",
            }}
          >
            <Text
              className="text-lg font-semibold"
              style={{ color: active ? colors.primary : colors.foreground }}
            >
              {value}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

/** Cross-platform 12-hour time sheet (AM/PM). Confirms as 24h `HH:MM` for storage. */
export function TimePickerSheet({
  visible,
  value,
  title,
  onClose,
  onConfirm,
}: {
  visible: boolean;
  value: string;
  title: string;
  onClose: () => void;
  onConfirm: (next: string) => void;
}) {
  const { t } = useTranslation();
  const initial = useMemo(() => parseTo12h(value || "08:00"), [value]);
  const [hour12, setHour12] = useState(initial.hour12);
  const [minute, setMinute] = useState(initial.minute);
  const [period, setPeriod] = useState<Period>(initial.period);

  useEffect(() => {
    if (!visible) return;
    const next = parseTo12h(value || "08:00");
    setHour12(next.hour12);
    setMinute(next.minute);
    setPeriod(next.period);
  }, [visible, value]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable className="flex-1 justify-end bg-black/40" onPress={onClose}>
        <Pressable
          className="rounded-t-3xl bg-card px-4 pb-8 pt-3"
          onPress={(event) => event.stopPropagation()}
        >
          <View className="mb-2 flex-row items-center justify-between">
            <Pressable onPress={onClose} className="min-h-11 justify-center px-2">
              <Text className="text-sm text-muted-foreground">{t("common.cancel")}</Text>
            </Pressable>
            <Text className="text-sm font-semibold text-foreground">{title}</Text>
            <Pressable
              onPress={() => {
                onConfirm(to24h(hour12, minute, period));
                onClose();
              }}
              className="min-h-11 justify-center px-2"
            >
              <Text className="text-sm font-semibold text-primary">{t("common.done")}</Text>
            </Pressable>
          </View>

          <View className="flex-row items-center gap-2">
            <TimeColumn values={HOURS_12} selected={hour12} onSelect={setHour12} />
            <Text className="text-2xl font-bold text-foreground">:</Text>
            <TimeColumn values={MINUTES} selected={minute} onSelect={setMinute} />
            <TimeColumn
              values={PERIODS}
              selected={period}
              onSelect={(next) => setPeriod(next as Period)}
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function displayTimeLabel(value: string, placeholder: string) {
  if (!value) return placeholder;
  const { hour12, minute, period } = parseTo12h(value);
  return `${hour12}:${minute} ${period}`;
}
