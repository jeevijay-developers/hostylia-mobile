/**
 * Collections trend (web CollectionsTrendCard): the running total of
 * captured payments (test payments excluded, same rule as the KPI) across
 * this month or last month on the property clock, with the change against
 * the comparison window. Labelled "collections only, not P&L": no expense
 * data is involved (CLAUDE.md money rules).
 *
 * Phone adaptation: a native segmented control instead of the select; the
 * area chart is a react-native-svg path in the primary colour (a flat tint,
 * not the brand gradient, which is reserved for the occupancy visual); the
 * exact total, the comparison and the best day are spoken, because a chart
 * tooltip is not reachable with a screen reader.
 */
import { CircleAlert, IndianRupee, Minus, TrendingDown, TrendingUp } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";

import { Card, EmptyState, IconWell, SegmentedControl, Skeleton, Text, TonePill } from "@/design";
import type { Formatters } from "@/lib/format";
import type { StatusTone } from "@/theme/status";
import { useCSSColor } from "@/theme/use-theme-colors";

import { COMPACT_AXIS_PAD_LEFT, formatInrCompact, signedNumber } from "../money";
import { TooManyRowsError } from "@/features/staff/shared/read-all";

import { COLLECTIONS_RANGES, type CollectionsRange, type CollectionsSummary } from "../collections";

const CHART_H = 168;
const PAD_RIGHT = 10;
const PAD_TOP = 10;
const PAD_BOTTOM = 22;
/** Empty scale: a flat line on ₹0–10K (web). */
const EMPTY_MAX_PAISE = 1_000_000;

function deltaVisual(delta: number): { tone: StatusTone; icon: typeof TrendingUp } {
  if (delta > 0) return { tone: "success", icon: TrendingUp };
  if (delta < 0) return { tone: "danger", icon: TrendingDown };
  return { tone: "neutral", icon: Minus };
}

function Chart({ data, width, fmt }: { data: CollectionsSummary; width: number; fmt: Formatters }) {
  const PAD_LEFT = COMPACT_AXIS_PAD_LEFT;
  const primary = useCSSColor("primary");
  const grid = useCSSColor("border");
  const label = useCSSColor("mutedForeground");
  const card = useCSSColor("card");
  const points = data.points;
  const max = Math.max(0, ...points.map((p) => p.cumulativePaise));
  const top = max > 0 ? Math.ceil(max * 1.1) : EMPTY_MAX_PAISE;
  const plotW = Math.max(1, width - PAD_LEFT - PAD_RIGHT);
  const plotH = CHART_H - PAD_TOP - PAD_BOTTOM;
  const x = (i: number) => PAD_LEFT + (points.length <= 1 ? plotW / 2 : (plotW * i) / (points.length - 1));
  const y = (v: number) => PAD_TOP + plotH - (plotH * v) / top;
  const baseY = y(0);

  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.cumulativePaise).toFixed(1)}`).join(" ");
  const first = points[0];
  const last = points[points.length - 1];
  const area =
    first && last ? `${line} L${x(points.length - 1).toFixed(1)},${baseY.toFixed(1)} L${x(0).toFixed(1)},${baseY.toFixed(1)} Z` : "";
  const ticks = [0, 0.5, 1];

  return (
    <Svg width={width} height={CHART_H}>
      {ticks.map((f) => {
        const yy = y(top * f);
        return (
          <Line key={f} x1={PAD_LEFT} x2={width - PAD_RIGHT} y1={yy} y2={yy} stroke={grid} strokeOpacity={0.8} strokeWidth={1} />
        );
      })}
      {ticks.map((f) => (
        <SvgText key={`l${f}`} x={PAD_LEFT - 6} y={y(top * f) + 4} fontSize={10} fill={label} textAnchor="end">
          {formatInrCompact(top * f, { symbol: false })}
        </SvgText>
      ))}
      {area ? <Path d={area} fill={primary} fillOpacity={0.12} /> : null}
      {line ? <Path d={line} stroke={primary} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null}
      {last ? (
        <Circle cx={x(points.length - 1)} cy={y(last.cumulativePaise)} r={4.5} fill={card} stroke={primary} strokeWidth={2} />
      ) : null}
      {first ? (
        <SvgText x={x(0)} y={CHART_H - 6} fontSize={10} fill={label} textAnchor="start">
          {fmt.dayMonth(`${first.date}T12:00:00Z`)}
        </SvgText>
      ) : null}
      {last && points.length > 1 ? (
        <SvgText x={x(points.length - 1)} y={CHART_H - 6} fontSize={10} fill={label} textAnchor="end">
          {fmt.dayMonth(`${last.date}T12:00:00Z`)}
        </SvgText>
      ) : null}
    </Svg>
  );
}

export function CollectionsTrendCard({
  range,
  onRangeChange,
  data,
  isLoading,
  error,
  onRetry,
  onOpenWeb,
  fmt,
}: {
  range: CollectionsRange;
  onRangeChange: (range: CollectionsRange) => void;
  data: CollectionsSummary | undefined;
  isLoading: boolean;
  error: Error | null;
  onRetry: () => void;
  /** Hand-off when the window is too large for the phone. */
  onOpenWeb: () => void;
  /** Property formatters (date keys are read at noon UTC, so the day never shifts). */
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const comparison = t(range === "this-month" ? "adminDashboard.collections.vsThis" : "adminDashboard.collections.vsLast");
  const rangeLabel = t(`adminDashboard.collections.range.${range}`);

  let body;
  if (isLoading) {
    body = (
      <View className="gap-3" accessible accessibilityLabel={t("common.loading")}>
        <Skeleton className="h-9 w-40 rounded-lg" />
        <Skeleton className="h-40 w-full rounded-xl" />
      </View>
    );
  } else if (error || !data) {
    const tooMany = error instanceof TooManyRowsError;
    body = (
      <EmptyState
        isCompact
        icon={CircleAlert}
        tone={tooMany ? "info" : "danger"}
        title={t(tooMany ? "adminDashboard.collections.tooMany" : "adminDashboard.collections.error")}
        action={
          tooMany
            ? { label: t("shell.continueOnWeb"), onPress: onOpenWeb }
            : { label: t("common.retry"), onPress: onRetry }
        }
      />
    );
  } else {
    const total = data.totalPaise;
    const best = data.points.reduce<{ date: string; dailyPaise: number } | null>(
      (acc, p) => (p.dailyPaise > (acc?.dailyPaise ?? 0) ? p : acc),
      null,
    );
    const note =
      total === 0
        ? t(range === "this-month" ? "adminDashboard.collections.noneThis" : "adminDashboard.collections.noneLast")
        : data.deltaPct !== null
          ? t("adminDashboard.collections.compare", { comparison, previous: fmt.money(data.previousPaise) })
          : t("adminDashboard.collections.captured");
    const delta = data.deltaPct;
    const visual = delta !== null ? deltaVisual(delta) : null;
    const deltaLabel = delta !== null ? `${signedNumber(delta)}%` : null;
    const chartA11y = [
      t("adminDashboard.collections.chartA11y", { range: rangeLabel, total: fmt.money(total) }),
      deltaLabel ? `${deltaLabel} ${comparison}` : null,
      best ? t("adminDashboard.collections.bestDay", { date: fmt.dayMonth(`${best.date}T12:00:00Z`), amount: fmt.money(best.dailyPaise) }) : null,
    ]
      .filter(Boolean)
      .join(". ");

    body = (
      <View className="gap-3">
        <View className="gap-0.5">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text
              variant="title1"
              className="tracking-tight"
              style={{ fontVariant: ["tabular-nums"] }}
              accessibilityLabel={fmt.money(total)}
            >
              {formatInrCompact(total)}
            </Text>
            {visual && deltaLabel ? (
              <TonePill tone={visual.tone} icon={visual.icon} label={deltaLabel} accessibilityLabel={`${deltaLabel} ${comparison}`} />
            ) : null}
          </View>
          <Text variant="footnote" color="muted">
            {note}
          </Text>
        </View>
        <View onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={chartA11y}>
          {width > 0 ? <Chart data={data} width={width} fmt={fmt} /> : <View style={{ height: CHART_H }} />}
        </View>
        {best ? (
          <Text variant="caption1" color="muted" importantForAccessibility="no" accessibilityElementsHidden>
            {t("adminDashboard.collections.bestDay", { date: fmt.dayMonth(`${best.date}T12:00:00Z`), amount: fmt.money(best.dailyPaise) })}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <Card className="gap-4">
      <View className="flex-row items-center gap-3">
        <IconWell icon={IndianRupee} tone="brand" size={36} />
        <View className="min-w-0 flex-1">
          <Text variant="headline" accessibilityRole="header">
            {t("adminDashboard.collections.title")}
          </Text>
          <Text variant="footnote" color="muted">
            {t("adminDashboard.collections.note")}
          </Text>
        </View>
      </View>
      <SegmentedControl
        options={COLLECTIONS_RANGES.map((r) => ({ value: r, label: t(`adminDashboard.collections.range.${r}`) }))}
        value={range}
        onChange={onRangeChange}
        accessibilityLabel={t("adminDashboard.collections.rangeA11y")}
      />
      {body}
    </Card>
  );
}
