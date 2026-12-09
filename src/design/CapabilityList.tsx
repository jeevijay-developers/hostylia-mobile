/**
 * CapabilityList: a read-only "what you can see / do" list (iOS Settings
 * privacy rows, M3 list with trailing state). One row per capability: a
 * quiet icon, its name, and an Allowed / Off pill on the right.
 *
 * - Allowed = success tone + check icon; Off = neutral tone + minus icon, and
 *   both say it in words (status is colour + icon + text, never colour only).
 *   Off rows also dim their label, so the allowed set reads at a glance.
 * - Each row is one accessibility element: "Attendance, Allowed".
 * - Rows sit on the quieter secondary surface inside a parent card and are
 *   hairline-separated; labels wrap (long labels, large text).
 */
import { CircleCheck, CircleMinus, type LucideIcon } from "lucide-react-native";
import { View } from "react-native";

import { cx } from "@/design/cx";
import { Text } from "@/design/Text";
import { TonePill } from "@/design/TonePill";
import { useCSSColor } from "@/theme/use-theme-colors";

export type CapabilityItem = {
  key: string;
  icon: LucideIcon;
  /** Already-translated. */
  label: string;
  isOn: boolean;
};

export type CapabilityListProps = {
  items: readonly CapabilityItem[];
  /** Already-translated pill labels ("Allowed" / "Off"). */
  onLabel: string;
  offLabel: string;
  className?: string;
};

function CapabilityRow({ item, onLabel, offLabel }: { item: CapabilityItem; onLabel: string; offLabel: string }) {
  const muted = useCSSColor("mutedForeground");
  const primary = useCSSColor("primary");
  const state = item.isOn ? onLabel : offLabel;
  return (
    <View
      className="min-h-12 flex-row items-center gap-3 px-3 py-2.5"
      accessible
      accessibilityLabel={`${item.label}, ${state}`}
    >
      <item.icon size={18} color={item.isOn ? primary : muted} strokeWidth={2} />
      <Text variant="subhead" color={item.isOn ? undefined : "muted"} className="min-w-0 flex-1">
        {item.label}
      </Text>
      <TonePill
        tone={item.isOn ? "success" : "neutral"}
        icon={item.isOn ? CircleCheck : CircleMinus}
        label={state}
        size="sm"
      />
    </View>
  );
}

export function CapabilityList({ items, onLabel, offLabel, className }: CapabilityListProps) {
  if (items.length === 0) return null;
  return (
    <View
      className={cx("overflow-hidden rounded-2xl border border-border bg-surface-secondary", className)}
      style={{ borderCurve: "continuous" }}
      accessibilityRole="list"
    >
      {items.map((item, index) => (
        <View key={item.key} className={index > 0 ? "border-t border-border" : undefined}>
          <CapabilityRow item={item} onLabel={onLabel} offLabel={offLabel} />
        </View>
      ))}
    </View>
  );
}
