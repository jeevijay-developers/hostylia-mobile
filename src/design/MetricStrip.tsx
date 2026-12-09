/**
 * MetricStrip: two to four labelled facts side by side on a quiet inset
 * surface (web `ChildHeaderCard` Building | Block | Room strip). Each cell
 * is an icon, a small label and a value that wraps (never truncated, so
 * long values and large text stay readable); cells are separated by hairlines.
 * A missing value shows "—" and is read as `emptyLabel`.
 */
import type { LucideIcon } from "lucide-react-native";
import { View } from "react-native";

import { cx } from "@/design/cx";
import { Text } from "@/design/Text";
import { useCSSColor } from "@/theme/use-theme-colors";

export type MetricStripItem = {
  key: string;
  icon: LucideIcon;
  /** Already-translated label. */
  label: string;
  value: string | null;
};

export type MetricStripProps = {
  items: readonly MetricStripItem[];
  /** Spoken for a missing value (e.g. "Not allocated"). */
  emptyLabel: string;
  className?: string;
};

export function MetricStrip({ items, emptyLabel, className }: MetricStripProps) {
  const primary = useCSSColor("primary");
  if (items.length === 0) return null;
  return (
    <View
      className={cx("flex-row rounded-2xl bg-surface-secondary py-3", className)}
      style={{ borderCurve: "continuous" }}
    >
      {items.map((item, index) => (
        <View
          key={item.key}
          className={cx("min-w-0 flex-1 gap-1 px-3", index > 0 && "border-l border-border")}
          accessible
          accessibilityLabel={`${item.label}, ${item.value ?? emptyLabel}`}
        >
          <View className="flex-row items-center gap-1.5">
            <item.icon size={14} color={primary} strokeWidth={2} />
            <Text variant="caption1" color="muted" className="min-w-0 flex-1" numberOfLines={1}>
              {item.label}
            </Text>
          </View>
          <Text variant="subhead" className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
            {item.value ?? "—"}
          </Text>
        </View>
      ))}
    </View>
  );
}
