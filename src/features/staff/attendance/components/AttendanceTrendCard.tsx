/**
 * Attendance trend (web AttendanceTrendWindowCard, shown on phones too): the
 * daily attendance rate — (Present + Late) / (Present + Late + Absent) — for
 * the last 7 days, the last 30 days or this month, as a bar chart with 0 / 50
 * / 100% guides, the pooled rate for the period and the best / lowest day.
 * A day nobody was marked on shows a hollow stub, never a 0% bar.
 *
 * The chart is one accessibility element announcing the period summary; the
 * per-day values are in the roster / monthly report.
 *
 * Web's donut of today's split is not repeated: on phones web hides it too
 * (the day summary chips show the same split).
 */
import { ChartColumnIncreasing, CircleAlert } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";
import Svg, { Line, Rect } from "react-native-svg";

import { Button, Card, ChoiceChip, IconWell, Skeleton, Text } from "@/design";
import { useFormatters } from "@/lib/format";
import { useCSSColor, useToneColors } from "@/theme/use-theme-colors";

import { TooManyRowsError } from "../../shared/read-all";
import { pooledTrendPct, TREND_WINDOWS, type TrendPoint, type TrendWindow } from "../model";

const CHART_HEIGHT = 120;

export function AttendanceTrendCard({
  window,
  onWindowChange,
  points,
  isLoading,
  error,
  onRetry,
  onOpenWeb,
}: {
  window: TrendWindow;
  onWindowChange: (next: TrendWindow) => void;
  points: readonly TrendPoint[] | undefined;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  onOpenWeb: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters("UTC");
  const [width, setWidth] = useState(0);
  const bar = useToneColors("info");
  const grid = useCSSColor("separator");
  const muted = useCSSColor("mutedForeground");

  const data = points ?? [];
  const marked = data.filter((p): p is TrendPoint & { pct: number } => p.pct !== null);
  const pooled = pooledTrendPct(data);
  const best = marked.reduce<(TrendPoint & { pct: number }) | null>((b, p) => (!b || p.pct > b.pct ? p : b), null);
  const lowest = marked.reduce<(TrendPoint & { pct: number }) | null>((b, p) => (!b || p.pct < b.pct ? p : b), null);
  const day = (date: string) => fmt.dayMonth(`${date}T12:00:00Z`);
  const first = data[0];
  const last = data[data.length - 1];
  const period = first && last ? `${day(first.date)} – ${day(last.date)}` : "";

  const gap = data.length > 14 ? 2 : 6;
  const barWidth = data.length > 0 && width > 0 ? Math.max(2, (width - gap * (data.length - 1)) / data.length) : 0;
  const summary =
    pooled === null
      ? t("staffAttendance.trend.noneMarked")
      : [
          t("staffAttendance.trend.pooled", { pct: pooled }),
          best ? t("staffAttendance.trend.best", { day: day(best.date), pct: best.pct }) : null,
          lowest ? t("staffAttendance.trend.lowest", { day: day(lowest.date), pct: lowest.pct }) : null,
        ]
          .filter(Boolean)
          .join(" · ");

  return (
    <Card className="gap-3">
      <View className="flex-row items-center gap-2.5">
        <IconWell icon={ChartColumnIncreasing} tone="info" size={32} />
        <View className="min-w-0 flex-1">
          <Text variant="headline" accessibilityRole="header">
            {t("staffAttendance.trend.title")}
          </Text>
          {period ? (
            <Text variant="caption1" color="muted">
              {period}
            </Text>
          ) : null}
        </View>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2"
        accessibilityRole="radiogroup"
        accessibilityLabel={t("staffAttendance.trend.windowLabel")}
      >
        {TREND_WINDOWS.map((w) => (
          <ChoiceChip
            key={w}
            label={t(`staffAttendance.trend.window.${w}`)}
            isSelected={window === w}
            onPress={() => onWindowChange(w)}
          />
        ))}
      </ScrollView>

      {isLoading ? (
        <Skeleton className="h-32 w-full rounded-xl" />
      ) : error instanceof TooManyRowsError ? (
        <View className="items-start gap-2">
          <Text variant="footnote" color="muted">
            {t("staffAttendance.trend.tooLarge")}
          </Text>
          <Button label={t("shell.continueOnWeb")} variant="secondary" size="sm" onPress={onOpenWeb} />
        </View>
      ) : error ? (
        <View className="items-start gap-2">
          <Text variant="footnote" color="muted" accessibilityRole="alert">
            {t("staffAttendance.trend.error")}
          </Text>
          <Button label={t("common.retry")} icon={CircleAlert} variant="secondary" size="sm" onPress={onRetry} />
        </View>
      ) : (
        <>
          <View className="flex-row gap-2">
            <View className="justify-between" style={{ height: CHART_HEIGHT }} importantForAccessibility="no-hide-descendants">
              {["100%", "50%", "0%"].map((label) => (
                <Text key={label} variant="caption2" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
                  {label}
                </Text>
              ))}
            </View>
            <View
              className="flex-1"
              onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
              accessible
              accessibilityRole="image"
              accessibilityLabel={t("staffAttendance.trend.a11y", { period, summary })}
            >
              {width > 0 ? (
                <Svg width={width} height={CHART_HEIGHT}>
                  {[0, 0.5, 1].map((f) => (
                    <Line key={f} x1={0} x2={width} y1={f * (CHART_HEIGHT - 1) + 0.5} y2={f * (CHART_HEIGHT - 1) + 0.5} stroke={grid} strokeWidth={1} />
                  ))}
                  {data.map((p, i) => {
                    const x = i * (barWidth + gap);
                    if (p.pct === null) {
                      return (
                        <Rect key={p.date} x={x} y={CHART_HEIGHT - 4} width={barWidth} height={3} rx={1.5} fill="none" stroke={muted} strokeWidth={1} />
                      );
                    }
                    const h = Math.max(3, (p.pct / 100) * (CHART_HEIGHT - 2));
                    return <Rect key={p.date} x={x} y={CHART_HEIGHT - h} width={barWidth} height={h} rx={Math.min(4, barWidth / 2)} fill={bar.fg} />;
                  })}
                </Svg>
              ) : (
                <View style={{ height: CHART_HEIGHT }} />
              )}
            </View>
          </View>
          {first && last ? (
            <View className="flex-row justify-between" style={{ marginLeft: 36 }} importantForAccessibility="no-hide-descendants">
              <Text variant="caption2" color="muted">
                {day(first.date)}
              </Text>
              <Text variant="caption2" color="muted">
                {day(last.date)}
              </Text>
            </View>
          ) : null}
          <Text variant="footnote" color="muted">
            {summary}
          </Text>
        </>
      )}
    </Card>
  );
}
