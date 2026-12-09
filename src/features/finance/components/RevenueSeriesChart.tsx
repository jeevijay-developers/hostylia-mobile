/**
 * Collected per day / month for Revenue & Collections (web RevenueWorkspace
 * series, fn_collection_series): net collected on invoices issued in each
 * period. Bars in the primary colour (a flat tint; the brand gradient is
 * reserved for the brand mark and the occupancy visual). A screen reader hears
 * the total, the best period and the period count, since bars are not
 * individually reachable.
 */
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View, type LayoutChangeEvent } from "react-native";
import Svg, { Line, Rect, Text as SvgText } from "react-native-svg";

import type { Formatters } from "@/lib/format";
import { useCSSColor } from "@/theme/use-theme-colors";

import { COMPACT_AXIS_PAD_LEFT, formatInrCompact } from "../money";
import type { SeriesPoint } from "../queries";

const CHART_H = 168;
const PAD_RIGHT = 8;
const PAD_TOP = 10;
const PAD_BOTTOM = 22;
const EMPTY_MAX_PAISE = 1_000_000;

export function RevenueSeriesChart({
  points,
  granularity,
  fmt,
}: {
  points: readonly SeriesPoint[];
  granularity: "day" | "month";
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  const PAD_LEFT = COMPACT_AXIS_PAD_LEFT;
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const primary = useCSSColor("primary");
  const grid = useCSSColor("border");
  const label = useCSSColor("mutedForeground");

  // Period keys are calendar dates: read at noon UTC so the label never shifts a day.
  const monthFmt = new Intl.DateTimeFormat(fmt.locale, { month: "short", year: "2-digit", timeZone: "UTC" });
  const periodLabel = (period: string) =>
    granularity === "month" ? monthFmt.format(new Date(`${period}T12:00:00Z`)) : fmt.dayMonth(`${period}T12:00:00Z`);
  const total = points.reduce((s, p) => s + p.collectedPaise, 0);
  const best = points.reduce<SeriesPoint | null>((acc, p) => (p.collectedPaise > (acc?.collectedPaise ?? 0) ? p : acc), null);
  const a11y = [
    t("finance.revenue.chartA11y", { total: fmt.money(total), count: points.length }),
    best ? t("finance.revenue.best", { period: periodLabel(best.period), amount: fmt.money(best.collectedPaise) }) : null,
  ]
    .filter(Boolean)
    .join(". ");

  const max = Math.max(0, ...points.map((p) => p.collectedPaise));
  const top = max > 0 ? Math.ceil(max * 1.1) : EMPTY_MAX_PAISE;
  const plotW = Math.max(1, width - PAD_LEFT - PAD_RIGHT);
  const plotH = CHART_H - PAD_TOP - PAD_BOTTOM;
  const slot = points.length > 0 ? plotW / points.length : plotW;
  const barW = Math.max(1, Math.min(24, slot * 0.7));
  const y = (v: number) => PAD_TOP + plotH - (plotH * Math.max(0, v)) / top;
  const ticks = [0, 0.5, 1];
  const first = points[0];
  const last = points[points.length - 1];

  return (
    <View className="gap-1">
      <View onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={a11y}>
        {width > 0 ? (
          <Svg width={width} height={CHART_H}>
            {ticks.map((f) => (
              <Line
                key={f}
                x1={PAD_LEFT}
                x2={width - PAD_RIGHT}
                y1={y(top * f)}
                y2={y(top * f)}
                stroke={grid}
                strokeOpacity={0.8}
                strokeWidth={1}
              />
            ))}
            {ticks.map((f) => (
              <SvgText key={`l${f}`} x={PAD_LEFT - 6} y={y(top * f) + 4} fontSize={10} fill={label} textAnchor="end">
                {formatInrCompact(top * f, { symbol: false })}
              </SvgText>
            ))}
            {points.map((p, i) => {
              const h = Math.max(0, y(0) - y(p.collectedPaise));
              return (
                <Rect
                  key={p.period}
                  x={PAD_LEFT + slot * i + (slot - barW) / 2}
                  y={y(0) - h}
                  width={barW}
                  height={h}
                  rx={Math.min(3, barW / 2)}
                  fill={primary}
                  fillOpacity={p === best ? 1 : 0.55}
                />
              );
            })}
            {first ? (
              <SvgText x={PAD_LEFT} y={CHART_H - 6} fontSize={10} fill={label} textAnchor="start">
                {periodLabel(first.period)}
              </SvgText>
            ) : null}
            {last && points.length > 1 ? (
              <SvgText x={width - PAD_RIGHT} y={CHART_H - 6} fontSize={10} fill={label} textAnchor="end">
                {periodLabel(last.period)}
              </SvgText>
            ) : null}
          </Svg>
        ) : (
          <View style={{ height: CHART_H }} />
        )}
      </View>
    </View>
  );
}
