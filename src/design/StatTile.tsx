/**
 * StatTile: a KPI on a solid card (mirrors the web `KpiCard`): label,
 * tone icon well, big tabular value, optional caption or trend, optional
 * press-through to the detail screen. Lay tiles out two per row.
 *
 * The icon well uses the tone's soft fill and colour; the value is always
 * the foreground colour. A trend carries an arrow icon plus its tone, so
 * direction is never colour-only.
 */
import { ArrowDownRight, ArrowUpRight, type LucideIcon } from "lucide-react-native";
import { View } from "react-native";

import { Card } from "@/design/Card";
import { cx } from "@/design/cx";
import { Skeleton } from "@/design/Skeleton";
import { Text } from "@/design/Text";
import { toneSpecs, type StatusTone } from "@/theme/status";
import { useToneColors } from "@/theme/use-theme-colors";

export type StatTrend = {
  direction: "up" | "down";
  /** Already-translated text, e.g. "12% vs last month". */
  label: string;
  /** Whether this direction is good news. Default: up = good. */
  isPositive?: boolean;
};

export type StatTileProps = {
  icon: LucideIcon;
  label: string;
  value?: string | number | null;
  tone?: StatusTone;
  isLoading?: boolean;
  caption?: string;
  trend?: StatTrend;
  onPress?: () => void;
  /** Accessible hint for the press target, e.g. "Opens overdue invoices". */
  accessibilityHint?: string;
  className?: string;
};

function TrendRow({ trend }: { trend: StatTrend }) {
  const isPositive = trend.isPositive ?? trend.direction === "up";
  const tone: StatusTone = isPositive ? "success" : "danger";
  const colors = useToneColors(tone);
  const Arrow = trend.direction === "up" ? ArrowUpRight : ArrowDownRight;
  return (
    <View className="mt-1.5 flex-row items-center gap-1">
      <Arrow size={14} color={colors.fg} strokeWidth={2.25} />
      <Text variant="caption1" className={cx("font-medium", toneSpecs[tone].className.text)}>
        {trend.label}
      </Text>
    </View>
  );
}

export function StatTile({
  icon: Icon,
  label,
  value,
  tone = "brand",
  isLoading = false,
  caption,
  trend,
  onPress,
  accessibilityHint,
  className,
}: StatTileProps) {
  const spec = toneSpecs[tone];
  const colors = useToneColors(tone);
  const display = value === null || value === undefined || value === "" ? "—" : String(value);

  return (
    <Card
      onPress={onPress}
      className={cx("min-h-24 justify-between", className)}
      accessible
      accessibilityLabel={isLoading ? label : `${label}, ${display}`}
      accessibilityHint={accessibilityHint}
      accessibilityRole={onPress ? "button" : "summary"}
    >
      <View className="flex-row items-start justify-between gap-2">
        <Text variant="subhead" color="muted" className="min-w-0 flex-1 font-medium" numberOfLines={2}>
          {label}
        </Text>
        <View
          className={cx("h-9 w-9 items-center justify-center rounded-xl", spec.className.bg)}
          style={{ borderCurve: "continuous" }}
        >
          <Icon size={18} color={colors.fg} strokeWidth={2} />
        </View>
      </View>
      <View className="mt-3">
        {isLoading ? (
          <Skeleton className="h-7 w-16 rounded-lg" />
        ) : (
          <Text
            variant="title1"
            className="font-semibold tracking-tight"
            style={{ fontVariant: ["tabular-nums"] }}
            numberOfLines={1}
            adjustsFontSizeToFit
            accessibilityRole="text"
          >
            {display}
          </Text>
        )}
        {caption && !isLoading ? (
          <Text variant="caption1" color="muted" className="mt-1" numberOfLines={2}>
            {caption}
          </Text>
        ) : null}
        {trend && !isLoading ? <TrendRow trend={trend} /> : null}
      </View>
    </Card>
  );
}
