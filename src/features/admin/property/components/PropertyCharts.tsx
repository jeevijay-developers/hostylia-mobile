/**
 * Property overview charts (web OverviewCharts: StudentTrendCard,
 * BlockwiseStudentsCard, StudentDistributionCard), phone layout.
 *
 * Flat primary tint only: the teal brand gradient is reserved for the brand
 * mark and the occupancy visual (V2-PLAN §5). Every chart is one
 * accessibility element with a spoken summary; each bar row reads its label,
 * count and share as text (never colour alone).
 */
import {
  CircleAlert,
  CircleHelp,
  CircleUserRound,
  Layers,
  Mars,
  Minus,
  TrendingDown,
  TrendingUp,
  Users,
  Venus,
  type LucideIcon,
} from "lucide-react-native";
import { Fragment, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View, type LayoutChangeEvent } from "react-native";
import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";

import { Card, EmptyState, IconWell, ListSeparator, SegmentedControl, Skeleton, Text, TonePill } from "@/design";
import type { Formatters } from "@/lib/format";
import type { StatusTone } from "@/theme/status";
import { useCSSColor } from "@/theme/use-theme-colors";

import { signedNumber } from "@/features/finance/money";
import { TooManyRowsError } from "@/features/staff/shared/read-all";

import {
  STUDENT_TREND_RANGES,
  trendDelta,
  type BlockStudents,
  type GenderSplit,
  type StudentTrendPoint,
  type StudentTrendRange,
} from "../model";

const CHART_H = 160;
const PAD_LEFT = 32;
const PAD_RIGHT = 10;
const PAD_TOP = 10;
const PAD_BOTTOM = 22;

function CardHeader({ icon, title, subtitle }: { icon: LucideIcon; title: string; subtitle: string }) {
  return (
    <View className="flex-row items-center gap-3">
      <IconWell icon={icon} tone="brand" size={36} />
      <View className="min-w-0 flex-1">
        <Text variant="headline" accessibilityRole="header">
          {title}
        </Text>
        <Text variant="footnote" color="muted">
          {subtitle}
        </Text>
      </View>
    </View>
  );
}

function LoadingBody() {
  const { t } = useTranslation();
  return (
    <View className="gap-3" accessible accessibilityLabel={t("common.loading")}>
      <Skeleton className="h-8 w-32 rounded-lg" />
      <Skeleton className="h-36 w-full rounded-xl" />
    </View>
  );
}

function ErrorBody({ error, onRetry, onOpenWeb }: { error: unknown; onRetry: () => void; onOpenWeb: () => void }) {
  const { t } = useTranslation();
  const tooMany = error instanceof TooManyRowsError;
  return (
    <EmptyState
      isCompact
      icon={CircleAlert}
      tone={tooMany ? "info" : "danger"}
      title={t(tooMany ? "propertyOverview.tooMany" : "propertyOverview.chartError")}
      action={tooMany ? { label: t("shell.continueOnWeb"), onPress: onOpenWeb } : { label: t("common.retry"), onPress: onRetry }}
    />
  );
}

function TrendChart({ points, width, dayFmt }: { points: readonly StudentTrendPoint[]; width: number; dayFmt: Formatters }) {
  const primary = useCSSColor("primary");
  const grid = useCSSColor("border");
  const label = useCSSColor("mutedForeground");
  const card = useCSSColor("card");
  const max = Math.max(0, ...points.map((p) => p.students));
  const top = max > 0 ? Math.ceil(max * 1.15) : 10;
  const plotW = Math.max(1, width - PAD_LEFT - PAD_RIGHT);
  const plotH = CHART_H - PAD_TOP - PAD_BOTTOM;
  const x = (i: number) => PAD_LEFT + (points.length <= 1 ? plotW / 2 : (plotW * i) / (points.length - 1));
  const y = (v: number) => PAD_TOP + plotH - (plotH * v) / top;
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.students).toFixed(1)}`).join(" ");
  const first = points[0];
  const last = points[points.length - 1];
  const area = first && last ? `${line} L${x(points.length - 1).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z` : "";
  const ticks = [0, 0.5, 1];
  return (
    <Svg width={width} height={CHART_H}>
      {ticks.map((f) => (
        <Line key={f} x1={PAD_LEFT} x2={width - PAD_RIGHT} y1={y(top * f)} y2={y(top * f)} stroke={grid} strokeOpacity={0.8} strokeWidth={1} />
      ))}
      {ticks.map((f) => (
        <SvgText key={`l${f}`} x={PAD_LEFT - 6} y={y(top * f) + 4} fontSize={10} fill={label} textAnchor="end">
          {String(Math.round(top * f))}
        </SvgText>
      ))}
      {area ? <Path d={area} fill={primary} fillOpacity={0.12} /> : null}
      {line ? <Path d={line} stroke={primary} strokeWidth={2} fill="none" strokeLinejoin="round" strokeLinecap="round" /> : null}
      {last ? <Circle cx={x(points.length - 1)} cy={y(last.students)} r={4.5} fill={card} stroke={primary} strokeWidth={2} /> : null}
      {first ? (
        <SvgText x={x(0)} y={CHART_H - 6} fontSize={10} fill={label} textAnchor="start">
          {dayFmt.dayMonth(`${first.date}T12:00:00Z`)}
        </SvgText>
      ) : null}
      {last && points.length > 1 ? (
        <SvgText x={x(points.length - 1)} y={CHART_H - 6} fontSize={10} fill={label} textAnchor="end">
          {dayFmt.dayMonth(`${last.date}T12:00:00Z`)}
        </SvgText>
      ) : null}
    </Svg>
  );
}

function deltaVisual(delta: number): { tone: StatusTone; icon: LucideIcon } {
  if (delta > 0) return { tone: "success", icon: TrendingUp };
  if (delta < 0) return { tone: "danger", icon: TrendingDown };
  return { tone: "neutral", icon: Minus };
}

export function StudentTrendCard({
  range,
  onRangeChange,
  points,
  isLoading,
  error,
  onRetry,
  onOpenWeb,
  fmt,
}: {
  range: StudentTrendRange;
  onRangeChange: (r: StudentTrendRange) => void;
  points: readonly StudentTrendPoint[] | undefined;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  onOpenWeb: () => void;
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  const [width, setWidth] = useState(0);
  const onLayout = (e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width));
  const rangeLabel = t(`propertyOverview.trend.range.${range}`);

  let body;
  if (isLoading) body = <LoadingBody />;
  else if (error || !points) body = <ErrorBody error={error} onRetry={onRetry} onOpenWeb={onOpenWeb} />;
  else {
    const last = points[points.length - 1];
    const delta = trendDelta(points);
    const visual = delta !== null ? deltaVisual(delta) : null;
    const peak = points.reduce<StudentTrendPoint | null>((acc, p) => (p.students > (acc?.students ?? -1) ? p : acc), null);
    const deltaText = delta !== null ? t("propertyOverview.trend.delta", { delta: signedNumber(delta), range: rangeLabel }) : null;
    const summary = [
      t("propertyOverview.trend.chartA11y", { range: rangeLabel, count: last?.students ?? 0 }),
      deltaText,
      peak ? t("propertyOverview.trend.peak", { count: peak.students, date: fmt.dayMonth(`${peak.date}T12:00:00Z`) }) : null,
    ]
      .filter(Boolean)
      .join(". ");
    body = (
      <View className="gap-3">
        <View className="flex-row flex-wrap items-center gap-2">
          <Text variant="title1" className="tracking-tight" style={{ fontVariant: ["tabular-nums"] }}>
            {fmt.count(last?.students ?? 0)}
          </Text>
          {visual && delta !== null ? (
            <TonePill tone={visual.tone} icon={visual.icon} label={signedNumber(delta)} accessibilityLabel={deltaText ?? undefined} />
          ) : null}
        </View>
        <Text variant="footnote" color="muted">
          {t("propertyOverview.trend.today")}
        </Text>
        <View onLayout={onLayout} accessible accessibilityRole="image" accessibilityLabel={summary}>
          {width > 0 ? <TrendChart points={points} width={width} dayFmt={fmt} /> : <View style={{ height: CHART_H }} />}
        </View>
      </View>
    );
  }

  return (
    <Card className="gap-4">
      <CardHeader icon={TrendingUp} title={t("propertyOverview.trend.title")} subtitle={t("propertyOverview.trend.subtitle")} />
      <SegmentedControl
        options={STUDENT_TREND_RANGES.map((r) => ({ value: r, label: t(`propertyOverview.trend.range.${r}`) }))}
        value={range}
        onChange={onRangeChange}
        accessibilityLabel={t("propertyOverview.trend.rangeA11y")}
      />
      {body}
    </Card>
  );
}

/** One labelled bar: label, count, share; the bar is decorative (the text says it all). */
function ShareRow({ icon, label, count, total, fmt }: { icon: LucideIcon; label: string; count: number; total: number; fmt: Formatters }) {
  const { t } = useTranslation();
  const muted = useCSSColor("mutedForeground");
  const share = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <View
      className="gap-2 px-4 py-3"
      accessible
      accessibilityLabel={t("propertyOverview.shareA11y", { label, count, share })}
    >
      <View className="flex-row items-center gap-2">
        <IconWell icon={icon} tone="neutral" size={28} />
        <Text variant="body" className="min-w-0 flex-1 font-semibold" numberOfLines={1}>
          {label}
        </Text>
        <Text variant="subhead" className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
          {fmt.count(count)}
        </Text>
        <Text variant="footnote" style={{ color: muted, fontVariant: ["tabular-nums"], minWidth: 40, textAlign: "right" }}>
          {`${share}%`}
        </Text>
      </View>
      <View className="h-2 overflow-hidden rounded-full bg-surface-secondary">
        <View className="h-2 rounded-full bg-primary" style={{ width: `${Math.max(0, Math.min(100, share))}%` }} />
      </View>
    </View>
  );
}

/** A titled overview card with loading / error / empty bodies (shared by the charts and Staff on duty). */
export function StateCard({
  icon,
  title,
  subtitle,
  isLoading,
  error,
  onRetry,
  onOpenWeb,
  isEmpty,
  emptyTitle,
  children,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  onOpenWeb: () => void;
  isEmpty: boolean;
  emptyTitle: string;
  children: ReactNode;
}) {
  return (
    <Card padded={false}>
      <View className="p-4 pb-2">
        <CardHeader icon={icon} title={title} subtitle={subtitle} />
      </View>
      {isLoading ? (
        <View className="p-4">
          <LoadingBody />
        </View>
      ) : error ? (
        <View className="p-4">
          <ErrorBody error={error} onRetry={onRetry} onOpenWeb={onOpenWeb} />
        </View>
      ) : isEmpty ? (
        <EmptyState icon={icon} title={emptyTitle} isCompact />
      ) : (
        <View className="pb-2">{children}</View>
      )}
    </Card>
  );
}

export function BlockwiseStudentsCard({
  rows,
  isLoading,
  error,
  onRetry,
  onOpenWeb,
  fmt,
}: {
  rows: readonly BlockStudents[] | undefined;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  onOpenWeb: () => void;
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  const list = rows ?? [];
  const total = list.reduce((s, r) => s + r.students, 0);
  const onlyNone = list.length === 1 && list[0]?.id === "none";
  return (
    <StateCard
      icon={Layers}
      title={t("propertyOverview.blocks.title")}
      subtitle={t("propertyOverview.blocks.subtitle", { count: total, value: fmt.count(total) })}
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      onOpenWeb={onOpenWeb}
      isEmpty={list.length === 0}
      emptyTitle={t("propertyOverview.blocks.empty")}
    >
      {list.map((r, i) => (
        <Fragment key={r.id}>
          {i > 0 ? <ListSeparator isInset /> : null}
          <ShareRow
            icon={Layers}
            label={r.id === "none" ? (onlyNone ? t("propertyOverview.blocks.allRooms") : t("propertyOverview.blocks.noBlock")) : (r.name ?? t("propertyOverview.blocks.unnamed"))}
            count={r.students}
            total={total}
            fmt={fmt}
          />
        </Fragment>
      ))}
    </StateCard>
  );
}

export function StudentDistributionCard({
  gender,
  isLoading,
  error,
  onRetry,
  onOpenWeb,
  fmt,
}: {
  gender: GenderSplit | undefined;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  onOpenWeb: () => void;
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  const g = gender ?? { boys: 0, girls: 0, others: 0, notSpecified: 0 };
  const total = g.boys + g.girls + g.others + g.notSpecified;
  const rows: Array<{ key: keyof GenderSplit; icon: LucideIcon }> = [
    { key: "boys", icon: Mars },
    { key: "girls", icon: Venus },
    { key: "others", icon: CircleUserRound },
    { key: "notSpecified", icon: CircleHelp },
  ];
  return (
    <StateCard
      icon={Users}
      title={t("propertyOverview.gender.title")}
      subtitle={t("propertyOverview.gender.subtitle", { count: total, value: fmt.count(total) })}
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      onOpenWeb={onOpenWeb}
      isEmpty={total === 0}
      emptyTitle={t("propertyOverview.gender.empty")}
    >
      {rows
        .filter((r) => r.key !== "others" || g.others > 0)
        .filter((r) => r.key !== "notSpecified" || g.notSpecified > 0)
        .map((r, i) => (
          <Fragment key={r.key}>
            {i > 0 ? <ListSeparator isInset /> : null}
            <ShareRow icon={r.icon} label={t(`propertyOverview.gender.${r.key}`)} count={g[r.key]} total={total} fmt={fmt} />
          </Fragment>
        ))}
    </StateCard>
  );
}
