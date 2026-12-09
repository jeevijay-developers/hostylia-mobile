/**
 * Week planner strip (web MessDayStrip): Monday–Sunday day chips with how
 * many of the four meals are planned, previous / next week, Today, and a
 * jump-to-date sheet (native date picker). Days are "YYYY-MM-DD" calendar
 * keys on the property clock, formatted in UTC (no zone shift).
 */
import { CalendarSearch, ChevronLeft, ChevronRight, CircleCheck } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import { Button, Card, cx, DateField, haptics, IconButton, Sheet, Text } from "@/design";
import { addDaysIso } from "@/features/mess/model";
import { useFormatters } from "@/lib/format";
import { useCSSColor } from "@/theme/use-theme-colors";

import { MEAL_SLOTS, weekDays, weekStartIso } from "../model";

function weekdayShort(day: string, locale: string): string {
  try {
    return new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" }).format(new Date(`${day}T12:00:00Z`));
  } catch {
    return day;
  }
}

function dayNumber(day: string): string {
  return String(Number.parseInt(day.slice(8, 10), 10));
}

export function MessWeekStrip({
  value,
  today,
  onChange,
  coverage,
}: {
  value: string;
  today: string;
  onChange: (date: string) => void;
  /** date → standard meals planned (0..4); undefined while loading or on error. */
  coverage: ReadonlyMap<string, number> | undefined;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters("UTC");
  const success = useCSSColor("toneSuccess");
  const onPrimary = useCSSColor("primaryForeground");
  const [isJumpOpen, setJumpOpen] = useState(false);
  const [jumpDate, setJumpDate] = useState(value);
  const start = weekStartIso(value);
  const days = weekDays(start);
  const total = MEAL_SLOTS.length;
  const end = addDaysIso(start, 6);
  const rangeLabel = `${fmt.dayMonth(`${start}T12:00:00Z`)} – ${fmt.date(`${end}T12:00:00Z`)}`;

  const pick = (day: string) => {
    if (day === value) return;
    haptics.selection();
    onChange(day);
  };

  return (
    <Card className="gap-3">
      <View className="flex-row items-center gap-1">
        <Text variant="headline" className="min-w-0 flex-1" numberOfLines={1} accessibilityLiveRegion="polite">
          {rangeLabel}
        </Text>
        {value !== today ? (
          <Button label={t("staffMess.week.today")} variant="outline" size="sm" haptic="selection" onPress={() => onChange(today)} />
        ) : null}
        <IconButton
          icon={CalendarSearch}
          accessibilityLabel={t("staffMess.week.jump")}
          variant="ghost"
          onPress={() => {
            setJumpDate(value);
            setJumpOpen(true);
          }}
        />
        <IconButton
          icon={ChevronLeft}
          accessibilityLabel={t("staffMess.week.previous")}
          variant="ghost"
          haptic="selection"
          onPress={() => onChange(addDaysIso(value, -7))}
        />
        <IconButton
          icon={ChevronRight}
          accessibilityLabel={t("staffMess.week.next")}
          variant="ghost"
          haptic="selection"
          onPress={() => onChange(addDaysIso(value, 7))}
        />
      </View>
      <View className="flex-row gap-1" accessibilityRole="radiogroup" accessibilityLabel={t("staffMess.week.label")}>
        {days.map((day) => {
          const isSelected = day === value;
          const isToday = day === today;
          const planned = coverage?.get(day) ?? 0;
          const isComplete = coverage !== undefined && planned >= total;
          const a11y = [
            fmt.weekdayDayMonth(`${day}T12:00:00Z`),
            isToday ? t("staffMess.week.todaySuffix") : null,
            coverage ? t("staffMess.week.plannedA11y", { count: planned, total }) : null,
          ]
            .filter(Boolean)
            .join(", ");
          return (
            <Pressable
              key={day}
              onPress={() => pick(day)}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={a11y}
              className={cx(
                "flex-1 items-center justify-center gap-0.5 rounded-xl border py-2 active:opacity-70",
                isSelected
                  ? "border-primary bg-primary"
                  : isToday
                    ? "border-tone-brand-border bg-tone-brand-bg"
                    : "border-border bg-card",
              )}
              style={{ minHeight: 64, borderCurve: "continuous" }}
            >
              <Text
                variant="caption2"
                color={isSelected ? "onPrimary" : "muted"}
                className="font-medium uppercase"
                importantForAccessibility="no"
              >
                {weekdayShort(day, fmt.locale)}
              </Text>
              <Text variant="headline" color={isSelected ? "onPrimary" : "default"} importantForAccessibility="no">
                {dayNumber(day)}
              </Text>
              {coverage ? (
                isComplete ? (
                  <CircleCheck size={12} color={isSelected ? onPrimary : success} strokeWidth={2.4} />
                ) : (
                  <Text variant="caption2" color={isSelected ? "onPrimary" : "muted"} importantForAccessibility="no">
                    {`${planned}/${total}`}
                  </Text>
                )
              ) : (
                <View style={{ height: 14 }} />
              )}
            </Pressable>
          );
        })}
      </View>

      <Sheet
        isOpen={isJumpOpen}
        onOpenChange={setJumpOpen}
        title={t("staffMess.week.jumpTitle")}
        footer={
          <Button
            label={t("staffMess.week.go")}
            isFullWidth
            haptic="selection"
            onPress={() => {
              setJumpOpen(false);
              onChange(jumpDate);
            }}
          />
        }
      >
        <DateField label={t("staffMess.week.date")} value={jumpDate} onChange={setJumpDate} />
      </Sheet>
    </Card>
  );
}
