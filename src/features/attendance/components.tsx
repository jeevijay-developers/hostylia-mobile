/**
 * Attendance UI pieces (Phase 2 student; reusable by the Phase 5 parent
 * screen, which reads the same view and table under `att_parent_read`).
 *
 * - `MonthSwitcher`: previous / next month (never past the property's current
 *   month, web `max={currentMonth}`), month name in the app language.
 * - `AttendanceSummaryCard`: attendance % (from the view, never recomputed
 *   from a single row) and the per-state day counts.
 * - `AttendanceCalendar`: Monday-first month grid; every marked day is a
 *   tinted cell with the state's icon (colour + icon), today ringed,
 *   tapping a day selects it.
 * - `AttendanceLegend`: what each colour / icon means.
 * - `AttendanceDayCard`: the selected day's sessions, status and the
 *   warden's reason for Absent / Late / On leave (web AttendanceHistoryList).
 * - `AttendanceHomeCard`: Home "Attendance & Leave" (web AttendanceLeaveSummary).
 */
import { CalendarDays, CalendarPlus, ChartNoAxesColumn, ChevronLeft, ChevronRight, CircleAlert } from "lucide-react-native";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import { Button, Card, cx, EmptyState, IconButton, IconWell, Skeleton, Text, TonePill } from "@/design";
import { APP_LOCALE } from "@/lib/format";
import { formatInProperty } from "@/lib/property-time";
import { resolveToneColors, toneSpecs } from "@/theme/status";
import { useColorSchemeName, useCSSColor } from "@/theme/use-theme-colors";

import {
  attendanceVisual,
  formatPct,
  LEGEND_STATUSES,
  monthGrid,
  REASON_STATUSES,
  sessionKey,
  weekdayLabels,
  type AttendanceDay,
  type AttendanceMonthSummary,
} from "./model";

export function monthLabel(month: string, locale: string): string {
  return formatInProperty(`${month}-01`, null, { month: "long", year: "numeric" }, locale);
}

// ─── Month switcher ─────────────────────────────────────────────────────────

export function MonthSwitcher({
  month,
  maxMonth,
  onChange,
  shift,
}: {
  month: string;
  /** Latest month that can be shown (the property's current month). */
  maxMonth: string;
  onChange: (month: string) => void;
  shift: (month: string, delta: number) => string;
}) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const label = monthLabel(month, locale);
  const isLatest = month >= maxMonth;
  return (
    <View className="flex-row items-center gap-2" accessibilityRole="toolbar">
      <IconButton
        icon={ChevronLeft}
        variant="tertiary"
        accessibilityLabel={t("attendance.month.previous")}
        haptic="selection"
        onPress={() => onChange(shift(month, -1))}
      />
      <View className="min-w-0 flex-1 items-center">
        <Text variant="headline" numberOfLines={1} accessibilityRole="header" accessibilityLiveRegion="polite">
          {label}
        </Text>
        {!isLatest ? (
          <Pressable
            onPress={() => onChange(maxMonth)}
            accessibilityRole="button"
            accessibilityLabel={t("attendance.month.thisMonthA11y")}
            hitSlop={12}
          >
            <Text variant="footnote" color="primary" className="font-semibold">
              {t("attendance.month.thisMonth")}
            </Text>
          </Pressable>
        ) : null}
      </View>
      <IconButton
        icon={ChevronRight}
        variant="tertiary"
        accessibilityLabel={t("attendance.month.next")}
        haptic="selection"
        isDisabled={isLatest}
        onPress={() => onChange(shift(month, 1))}
      />
    </View>
  );
}

// ─── Summary ────────────────────────────────────────────────────────────────

function CountCell({ status, value }: { status: (typeof LEGEND_STATUSES)[number]; value: number }) {
  const { t } = useTranslation();
  const scheme = useColorSchemeName();
  const visual = attendanceVisual(status);
  const colors = resolveToneColors(visual.tone, scheme);
  const Icon = visual.icon;
  const label = t(visual.labelKey);
  return (
    <View
      accessible
      accessibilityLabel={t("attendance.summary.countA11y", { label, count: value })}
      className={cx("min-w-0 flex-1 gap-1 rounded-2xl border p-3", toneSpecs[visual.tone].className.bg, toneSpecs[visual.tone].className.border)}
      style={{ borderCurve: "continuous" }}
    >
      <View className="flex-row items-center gap-1.5">
        <Icon size={14} color={colors.fg} strokeWidth={2.25} />
        <Text variant="caption1" className={cx("font-semibold", toneSpecs[visual.tone].className.text)} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Text variant="title3" style={{ fontVariant: ["tabular-nums"] }}>
        {value}
      </Text>
    </View>
  );
}

export function AttendanceSummaryCard({
  summary,
  isLoading,
  isError,
  onRetry,
}: {
  summary: AttendanceMonthSummary | null | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;

  if (isLoading) {
    return (
      <Card className="gap-4" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
        <Skeleton className="h-8 w-24" />
        <View className="flex-row gap-2">
          <Skeleton className="h-16 flex-1 rounded-2xl" />
          <Skeleton className="h-16 flex-1 rounded-2xl" />
          <Skeleton className="h-16 flex-1 rounded-2xl" />
        </View>
      </Card>
    );
  }
  if (isError) {
    return (
      <Card>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("attendance.summary.loadError")}
          action={{ label: t("common.retry"), onPress: onRetry }}
          isCompact
        />
      </Card>
    );
  }
  const pct = summary?.attendancePct ?? null;
  const hasMarks = !!summary && summary.markedDays > 0;
  return (
    <Card className="gap-4">
      <View className="flex-row items-center gap-3">
        <IconWell icon={ChartNoAxesColumn} tone="brand" size={44} />
        <View className="min-w-0 flex-1">
          <Text variant="footnote" color="muted">
            {t("attendance.summary.pctLabel")}
          </Text>
          <Text
            variant="title1"
            style={{ fontVariant: ["tabular-nums"] }}
            accessibilityLabel={
              pct === null ? t("attendance.summary.pctNone") : t("attendance.summary.pctA11y", { pct: formatPct(pct, locale) })
            }
          >
            {pct === null ? "—" : formatPct(pct, locale)}
          </Text>
        </View>
        {summary ? (
          <TonePill
            tone="neutral"
            icon={CalendarDays}
            label={t("attendance.summary.marked", { count: summary.markedDays })}
          />
        ) : null}
      </View>
      <Text variant="footnote" color="muted">
        {!hasMarks
          ? t("attendance.summary.noneThisMonth")
          : pct === null
            ? t("attendance.summary.noCountedDays")
            : t("attendance.summary.rule")}
      </Text>
      {hasMarks && summary ? (
        <View className="gap-2">
          <View className="flex-row gap-2">
            <CountCell status="PRESENT" value={summary.presentDays} />
            <CountCell status="LATE" value={summary.lateDays} />
            <CountCell status="ABSENT" value={summary.absentDays} />
          </View>
          <View className="flex-row gap-2">
            <CountCell status="ON_LEAVE" value={summary.leaveDays} />
            <CountCell status="OUT_PASS" value={summary.outPassDays} />
          </View>
        </View>
      ) : null}
    </Card>
  );
}

// ─── Calendar ───────────────────────────────────────────────────────────────

export function AttendanceCalendar({
  month,
  days,
  today,
  selected,
  onSelect,
  isLoading,
}: {
  month: string;
  days: ReadonlyMap<string, AttendanceDay>;
  today: string;
  selected: string | null;
  onSelect: (date: string) => void;
  isLoading: boolean;
}) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const scheme = useColorSchemeName();
  // Selection / today rings as inline styles, so they always win over the tone border class.
  const selectedRing = useCSSColor("foreground");
  const todayRing = useCSSColor("primary");
  const weeks = useMemo(() => monthGrid(month), [month]);
  const weekdays = useMemo(() => weekdayLabels(locale), [locale]);

  return (
    <Card className="gap-2" accessibilityLabel={t("attendance.calendar.a11y", { month: monthLabel(month, locale) })}>
      <View className="flex-row" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {weekdays.map((w) => (
          <View key={w.long} className="flex-1 items-center py-1">
            <Text variant="caption1" color="muted" className="font-semibold">
              {w.narrow}
            </Text>
          </View>
        ))}
      </View>
      {weeks.map((week, wi) => (
        <View key={wi} className="flex-row gap-1">
          {week.map((date, di) => {
            if (!date) return <View key={`pad-${wi}-${di}`} className="flex-1" style={{ aspectRatio: 1 }} />;
            const day = days.get(date);
            const status = day?.status ?? null;
            const visual = status ? attendanceVisual(status) : null;
            const spec = visual ? toneSpecs[visual.tone] : null;
            const colors = visual ? resolveToneColors(visual.tone, scheme) : null;
            const Icon = visual?.icon;
            const isFuture = date > today;
            const isToday = date === today;
            const isSelected = date === selected;
            const dayNumber = Number(date.slice(8));
            const dateLabel = formatInProperty(date, null, { weekday: "long", day: "numeric", month: "long" }, locale);
            const stateLabel = visual
              ? t(visual.labelKey)
              : isFuture
                ? t("attendance.calendar.upcoming")
                : t("attendance.calendar.noRecord");
            const sessions = day && day.records.length > 1 ? t("attendance.calendar.sessions", { count: day.records.length }) : "";
            return (
              <Pressable
                key={date}
                onPress={() => onSelect(date)}
                disabled={isLoading}
                accessibilityRole="button"
                accessibilityLabel={[dateLabel, stateLabel, sessions, isToday ? t("attendance.calendar.today") : ""]
                  .filter(Boolean)
                  .join(", ")}
                accessibilityState={{ selected: isSelected }}
                className={cx(
                  "flex-1 items-center justify-center rounded-xl border active:opacity-70",
                  spec ? cx(spec.className.bg, spec.className.border) : "border-transparent",
                )}
                style={[
                  { aspectRatio: 1, minHeight: 44, borderCurve: "continuous" },
                  isSelected
                    ? { borderWidth: 2, borderColor: selectedRing }
                    : isToday
                      ? { borderWidth: 1.5, borderColor: todayRing }
                      : null,
                ]}
              >
                <Text
                  variant="footnote"
                  className={cx(
                    "font-semibold",
                    spec ? spec.className.text : isFuture ? "text-muted-foreground opacity-60" : "text-foreground",
                  )}
                  style={{ fontVariant: ["tabular-nums"] }}
                  maxFontSizeMultiplier={1.3}
                >
                  {dayNumber}
                </Text>
                {Icon && colors ? (
                  <Icon size={12} color={colors.fg} strokeWidth={2.4} />
                ) : (
                  <View style={{ height: 12 }} />
                )}
              </Pressable>
            );
          })}
        </View>
      ))}
    </Card>
  );
}

export function AttendanceLegend() {
  const { t } = useTranslation();
  return (
    <View className="flex-row flex-wrap gap-2" accessibilityLabel={t("attendance.legend.a11y")}>
      {LEGEND_STATUSES.map((status) => {
        const v = attendanceVisual(status);
        return <TonePill key={status} tone={v.tone} icon={v.icon} label={t(v.labelKey)} />;
      })}
    </View>
  );
}

// ─── Selected day ───────────────────────────────────────────────────────────

export function AttendanceDayCard({ date, day, today }: { date: string; day: AttendanceDay | undefined; today: string }) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const title = formatInProperty(date, null, { weekday: "long", day: "numeric", month: "long" }, locale);
  return (
    <Card className="gap-3">
      <Text variant="headline" accessibilityRole="header">
        {title}
      </Text>
      {!day || day.records.length === 0 ? (
        <Text variant="subhead" color="muted">
          {date > today ? t("attendance.day.upcoming") : t("attendance.day.noRecord")}
        </Text>
      ) : (
        day.records.map((r) => {
          const v = attendanceVisual(r.status);
          const sKey = sessionKey(r.session);
          const hasReason = REASON_STATUSES.has(r.status);
          const reason = r.notes?.trim() ? r.notes.trim() : null;
          return (
            <View key={r.id} className="gap-1.5">
              <View className="flex-row items-center justify-between gap-3">
                <Text variant="subhead" className="font-medium">
                  {sKey ? t(sKey) : r.session}
                </Text>
                <TonePill tone={v.tone} icon={v.icon} label={t(v.labelKey)} size="md" />
              </View>
              {hasReason ? (
                <Text variant="footnote" color="muted">
                  {reason ? t("attendance.day.reason", { reason }) : t("attendance.day.noReason")}
                </Text>
              ) : reason ? (
                <Text variant="footnote" color="muted">
                  {reason}
                </Text>
              ) : null}
            </View>
          );
        })
      )}
    </Card>
  );
}

// ─── Home card ──────────────────────────────────────────────────────────────

export function AttendanceHomeCard({
  summary,
  isLoading,
  isError,
  onRetry,
  onRequestLeave,
  onOpen,
}: {
  summary: AttendanceMonthSummary | null | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  /** Absent when leave cannot be requested (module off). */
  onRequestLeave?: () => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const pct = summary?.attendancePct ?? null;
  // Web AttendanceLeaveSummary hint wording.
  let hint = t("attendance.home.rule");
  if (isError) hint = t("attendance.home.unavailable");
  else if (!isLoading && !summary) hint = t("attendance.home.none");
  else if (!isLoading && pct === null) hint = t("attendance.home.noCounted");
  return (
    <Card className="gap-4">
      <View className="flex-row items-center gap-3">
        <IconWell icon={ChartNoAxesColumn} tone="brand" size={36} />
        <Text variant="headline" className="min-w-0 flex-1" numberOfLines={2}>
          {t("attendance.home.title")}
        </Text>
      </View>
      {isLoading ? (
        <View className="gap-2" accessibilityLabel={t("common.loading")}>
          <Skeleton className="h-8 w-20" />
          <Skeleton className="h-4 w-44" />
        </View>
      ) : (
        <View className="gap-1">
          {!isError && pct !== null ? (
            <Text variant="title1" style={{ fontVariant: ["tabular-nums"] }}>
              {formatPct(pct, locale)}
            </Text>
          ) : null}
          <Text variant="footnote" color="muted">
            {hint}
          </Text>
          {isError ? (
            <Button label={t("common.retry")} variant="danger-soft" size="sm" onPress={onRetry} className="mt-2 self-start" />
          ) : null}
        </View>
      )}
      <View className="flex-row flex-wrap gap-3">
        {onRequestLeave ? (
          <View className="min-w-36 flex-1">
            <Button label={t("attendance.home.requestLeave")} icon={CalendarPlus} isFullWidth onPress={onRequestLeave} />
          </View>
        ) : null}
        <View className="min-w-36 flex-1">
          <Button label={t("attendance.home.view")} icon={ChartNoAxesColumn} variant="secondary" isFullWidth onPress={onOpen} />
        </View>
      </View>
    </Card>
  );
}
