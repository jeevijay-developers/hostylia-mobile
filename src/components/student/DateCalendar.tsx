/**
 * Month grid matching HeroUI web Calendar anatomy (header + weekday row + cells),
 * built from HeroUI Native Button / Typography — Native has no Calendar component.
 */
import { Button, Typography } from "heroui-native";
import {
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
} from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  addMonths,
  calendarMonthGrid,
  defaultDobVisibleMonth,
  dobBounds,
  isSameDay,
  parseIsoDate,
  startOfDay,
  toIsoDate,
  type CalendarCell,
} from "@/lib/student-profile-dates";
import { useThemeColors } from "@/theme/use-theme-colors";

function weekdayLabels(locale: string): string[] {
  const formatter = new Intl.DateTimeFormat(locale, { weekday: "short" });
  return Array.from({ length: 7 }, (_, index) =>
    formatter.format(new Date(2024, 0, 1 + index)),
  );
}

function chunkWeeks(cells: CalendarCell[]): CalendarCell[][] {
  const weeks: CalendarCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    weeks.push(cells.slice(i, i + 7));
  }
  return weeks;
}

export function DateCalendar({
  value,
  onChange,
}: {
  value: string;
  onChange: (iso: string) => void;
}) {
  const { i18n, t } = useTranslation();
  const colors = useThemeColors();
  const locale = i18n.language === "hi" ? "hi-IN" : "en-IN";
  const { min, max } = useMemo(() => dobBounds(), []);
  const [visibleMonth, setVisibleMonth] = useState(() =>
    defaultDobVisibleMonth(value || null),
  );

  useEffect(() => {
    setVisibleMonth(defaultDobVisibleMonth(value || null));
  }, [value]);

  const selected = parseIsoDate(value);
  const today = startOfDay(new Date());
  const cells = calendarMonthGrid(visibleMonth);
  const weeks = chunkWeeks(cells);
  const labels = weekdayLabels(locale);
  const heading = new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
  }).format(visibleMonth);

  const minMonth = new Date(min.getFullYear(), min.getMonth(), 1);
  const maxMonth = new Date(max.getFullYear(), max.getMonth(), 1);
  const canPrevMonth = visibleMonth > minMonth;
  const canNextMonth = visibleMonth < maxMonth;
  const canPrevYear = addMonths(visibleMonth, -12) >= minMonth;
  const canNextYear = addMonths(visibleMonth, 12) <= maxMonth;

  function dayVariant(cell: CalendarCell) {
    if (selected && isSameDay(cell.date, selected)) return "primary" as const;
    if (isSameDay(cell.date, today)) return "outline" as const;
    return "ghost" as const;
  }

  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-1">
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          isDisabled={!canPrevYear}
          onPress={() => setVisibleMonth((current) => addMonths(current, -12))}
          accessibilityLabel={t("student.calendarPreviousYear")}
        >
          <ChevronsLeft size={18} color={colors.foreground} strokeWidth={2} />
        </Button>
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          isDisabled={!canPrevMonth}
          onPress={() => setVisibleMonth((current) => addMonths(current, -1))}
          accessibilityLabel={t("student.calendarPreviousMonth")}
        >
          <ChevronLeft size={18} color={colors.foreground} strokeWidth={2} />
        </Button>
        <Typography type="body" weight="semibold" className="flex-1 text-center">
          {heading}
        </Typography>
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          isDisabled={!canNextMonth}
          onPress={() => setVisibleMonth((current) => addMonths(current, 1))}
          accessibilityLabel={t("student.calendarNextMonth")}
        >
          <ChevronRight size={18} color={colors.foreground} strokeWidth={2} />
        </Button>
        <Button
          isIconOnly
          size="sm"
          variant="ghost"
          isDisabled={!canNextYear}
          onPress={() => setVisibleMonth((current) => addMonths(current, 12))}
          accessibilityLabel={t("student.calendarNextYear")}
        >
          <ChevronsRight size={18} color={colors.foreground} strokeWidth={2} />
        </Button>
      </View>

      <View className="flex-row">
        {labels.map((label, index) => (
          <View key={`${index}-${label}`} className="flex-1 items-center py-1">
            <Typography type="body-xs" color="muted">
              {label}
            </Typography>
          </View>
        ))}
      </View>

      <View className="gap-1">
        {weeks.map((week, weekIndex) => (
          <View key={`week-${weekIndex}`} className="flex-row">
            {week.map((cell) => {
              const iso = toIsoDate(cell.date);
              const disabled = cell.date < min || cell.date > max;
              return (
                <View key={iso} className="flex-1 items-center">
                  <Button
                    isIconOnly
                    size="sm"
                    variant={dayVariant(cell)}
                    isDisabled={disabled}
                    onPress={() => onChange(iso)}
                    accessibilityLabel={iso}
                    className={cell.inMonth ? undefined : "opacity-40"}
                  >
                    {cell.date.getDate()}
                  </Button>
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}
