/**
 * Occupancy tower (web OccupancyTowerCard): the active property's bed
 * occupancy as a building whose floors fill from the ground up, plus one
 * column per block. V2-PLAN §5: this "occupancy column" is the ONE place the
 * teal brand gradient is allowed besides the brand mark.
 *
 * Numbers come from `v_occupancy_summary` (shared with Reports / Vacancy):
 * occupied / (occupied + vacant), MAINTENANCE / BLOCKED beds excluded from
 * the % and called out separately (web). The legend pairs every swatch with
 * an icon and a count (never colour alone); the whole visual is one
 * accessibility element with the full sentence. "Rooms & beds" opens the
 * vacancy module.
 */
import { Bed, BedDouble, Building2, ChevronRight, CircleAlert } from "lucide-react-native";
import { useId } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, View } from "react-native";
import Svg, { ClipPath, Defs, Line, LinearGradient, Rect, Stop } from "react-native-svg";

import { Card, EmptyState, IconWell, Skeleton, Text } from "@/design";
import type { Formatters } from "@/lib/format";
import { useBrandGradient, useCSSColor } from "@/theme/use-theme-colors";

import type { OccupancyCounts, OccupancyRow } from "@/features/staff/reports/model";

const TOWER_W = 112;
const TOWER_H = 176;
const BODY_TOP = 22;
const FLOORS = 6;
const COLUMN_W = 30;
const COLUMN_H = 72;

function clampPct(pct: number): number {
  return Math.min(100, Math.max(0, Number.isFinite(pct) ? pct : 0));
}

/** One gradient-filled column (the property tower or a block). */
function GradientColumn({
  width,
  height,
  top,
  pct,
  floors,
  radius,
}: {
  width: number;
  height: number;
  top: number;
  pct: number;
  floors: number;
  radius: number;
}) {
  const [from, to] = useBrandGradient();
  const track = useCSSColor("surfaceSecondary");
  const border = useCSSColor("border");
  const slab = useCSSColor("card");
  const raw = useId().replace(/[^a-zA-Z0-9]/g, "");
  const gradientId = `occ-g-${raw}`;
  const clipId = `occ-c-${raw}`;
  const bodyH = height - top;
  const fillH = (bodyH * clampPct(pct)) / 100;
  const inset = width > 60 ? 8 : 2;
  return (
    <Svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      <Defs>
        {/* Bottom → top: the deep stop at ground level, the luminous stop at the roofline. */}
        <LinearGradient id={gradientId} x1="0" y1="1" x2="0" y2="0">
          <Stop offset="0" stopColor={from} />
          <Stop offset="1" stopColor={to} />
        </LinearGradient>
        <ClipPath id={clipId}>
          <Rect x={inset} y={top} width={width - inset * 2} height={bodyH - 1} rx={radius} />
        </ClipPath>
      </Defs>
      {top > 0 ? (
        // Roof cap of the tower.
        <Rect x={width * 0.28} y={2} width={width * 0.44} height={top - 8} rx={(top - 8) / 2} fill={track} stroke={border} />
      ) : null}
      <Rect x={inset} y={top} width={width - inset * 2} height={bodyH - 1} rx={radius} fill={track} stroke={border} />
      <Rect
        x={inset}
        y={top + bodyH - 1 - fillH}
        width={width - inset * 2}
        height={fillH}
        fill={`url(#${gradientId})`}
        clipPath={`url(#${clipId})`}
      />
      {Array.from({ length: floors - 1 }, (_, i) => {
        const y = top + ((bodyH - 1) * (i + 1)) / floors;
        return (
          <Line
            key={i}
            x1={inset}
            x2={width - inset}
            y1={y}
            y2={y}
            stroke={slab}
            strokeOpacity={0.55}
            strokeWidth={width > 60 ? 2 : 1.5}
            clipPath={`url(#${clipId})`}
          />
        );
      })}
    </Svg>
  );
}

function LegendRow({ icon: Icon, color, label, value }: { icon: typeof Bed; color: string; label: string; value: string }) {
  return (
    <View className="flex-row items-center justify-between gap-3">
      <View className="flex-row items-center gap-2">
        <Icon size={16} color={color} strokeWidth={2.2} />
        <Text variant="subhead" color="muted">
          {label}
        </Text>
      </View>
      <Text variant="subhead" className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
        {value}
      </Text>
    </View>
  );
}

export function OccupancyTowerCard({
  total,
  blocks,
  isLoading,
  isError,
  onRetry,
  onOpen,
  onSetUpOnWeb,
  fmt,
}: {
  total: OccupancyCounts | null;
  blocks: readonly OccupancyRow[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  /** Rooms & beds (vacancy). */
  onOpen: () => void;
  /** No beds yet: the structure builder lives on web. */
  onSetUpOnWeb: () => void;
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  const primary = useCSSColor("primary");
  const muted = useCSSColor("mutedForeground");

  const header = (
    <View className="flex-row items-center gap-3">
      <IconWell icon={Building2} tone="brand" size={36} />
      <View className="min-w-0 flex-1">
        <Text variant="headline" accessibilityRole="header">
          {t("adminDashboard.occupancy.title")}
        </Text>
        <Text variant="footnote" color="muted">
          {t("adminDashboard.occupancy.subtitle")}
        </Text>
      </View>
      {!isLoading && !isError && total && total.total_beds > 0 ? (
        <Pressable
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={t("adminDashboard.occupancy.open")}
          accessibilityHint={t("adminDashboard.occupancy.openHint")}
          hitSlop={6}
          className="flex-row items-center justify-center rounded-lg pl-2 active:opacity-60"
          style={{ minHeight: 44 }}
        >
          <Text variant="subhead" color="primary" className="font-semibold">
            {t("adminDashboard.occupancy.open")}
          </Text>
          <ChevronRight size={16} color={primary} strokeWidth={2.4} />
        </Pressable>
      ) : null}
    </View>
  );

  if (isLoading) {
    return (
      <Card className="gap-4" accessible accessibilityLabel={t("common.loading")}>
        {header}
        <View className="flex-row items-center gap-5">
          <View style={{ width: TOWER_W, height: TOWER_H }}>
            <Skeleton className="h-full w-full rounded-2xl" />
          </View>
          <View className="flex-1 gap-3">
            <Skeleton className="h-10 w-24 rounded-lg" />
            <Skeleton className="h-4 w-3/4 rounded-md" />
            <Skeleton className="h-4 w-2/3 rounded-md" />
          </View>
        </View>
      </Card>
    );
  }

  if (isError || !total) {
    return (
      <Card className="gap-2">
        {header}
        <EmptyState
          isCompact
          icon={CircleAlert}
          tone="danger"
          title={t("adminDashboard.occupancy.error")}
          action={{ label: t("common.retry"), onPress: onRetry }}
        />
      </Card>
    );
  }

  const occupied = total.occupied_beds;
  const vacant = total.vacant_beds;
  const occupiable = occupied + vacant;
  const unavailable = Math.max(0, total.total_beds - occupied - vacant);
  const pct = Math.round(total.occupancy_pct);
  const a11y = t("adminDashboard.occupancy.a11y", {
    occupied: fmt.count(occupied),
    total: fmt.count(occupiable),
    vacant: fmt.count(vacant),
    pct,
  });
  // A block column row only says something when the property has blocks.
  const showBlocks = blocks.length > 1 || blocks.some((b) => b.block_id !== null);

  if (total.total_beds === 0) {
    return (
      <Card className="gap-2">
        {header}
        <EmptyState
          isCompact
          icon={BedDouble}
          tone="neutral"
          title={t("adminDashboard.occupancy.noBeds")}
          description={t("adminDashboard.occupancy.noBedsBody")}
          action={{ label: t("shell.continueOnWeb"), onPress: onSetUpOnWeb }}
        />
      </Card>
    );
  }

  return (
    <Card className="gap-4">
      {header}
      <View className="flex-row items-center gap-5" accessible accessibilityRole="image" accessibilityLabel={a11y}>
        <GradientColumn width={TOWER_W} height={TOWER_H} top={BODY_TOP} pct={pct} floors={FLOORS} radius={16} />
        <View className="min-w-0 flex-1">
          <Text variant="largeTitle" className="tracking-tight" style={{ fontVariant: ["tabular-nums"] }}>
            {`${pct}%`}
          </Text>
          <Text variant="subhead" color="muted">
            {t("adminDashboard.occupancy.occupiedLabel")}
          </Text>
          <View className="mt-4 gap-2.5">
            <LegendRow icon={BedDouble} color={primary} label={t("adminDashboard.occupancy.occupied")} value={fmt.count(occupied)} />
            <LegendRow icon={Bed} color={muted} label={t("adminDashboard.occupancy.available")} value={fmt.count(vacant)} />
          </View>
          {unavailable > 0 ? (
            <Text variant="caption1" color="muted" className="mt-3">
              {t("adminDashboard.occupancy.unavailable", { count: unavailable })}
            </Text>
          ) : null}
        </View>
      </View>

      {showBlocks ? (
        <View className="gap-2">
          <Text variant="footnote" color="muted" className="font-semibold uppercase">
            {t("adminDashboard.occupancy.byBlock")}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-3 pr-2">
            {blocks.map((b) => {
              const name = b.block_name ?? t("adminDashboard.occupancy.noBlock");
              const blockPct = Math.round(b.occupancy_pct);
              return (
                <View
                  key={b.block_id ?? "none"}
                  className="items-center gap-1"
                  style={{ width: 64 }}
                  accessible
                  accessibilityRole="image"
                  accessibilityLabel={t("adminDashboard.occupancy.blockA11y", {
                    name,
                    pct: blockPct,
                    occupied: fmt.count(b.occupied_beds),
                    total: fmt.count(b.occupied_beds + b.vacant_beds),
                  })}
                >
                  <GradientColumn width={COLUMN_W} height={COLUMN_H} top={0} pct={blockPct} floors={4} radius={8} />
                  <Text variant="caption1" className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
                    {`${blockPct}%`}
                  </Text>
                  <Text variant="caption2" color="muted" numberOfLines={1}>
                    {name}
                  </Text>
                </View>
              );
            })}
          </ScrollView>
        </View>
      ) : null}
    </Card>
  );
}
