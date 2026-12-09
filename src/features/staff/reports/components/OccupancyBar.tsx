/**
 * The occupancy visual (V2-PLAN §5: the one place besides the brand mark that
 * may use the bed palette as a visual): a stacked bar of occupied / vacant /
 * maintenance / blocked beds with a legend that pairs each colour with its
 * icon and count (never colour alone). Web BED_CHIP colours (bed-* tokens).
 */
import { Ban, Bed, BedDouble, Wrench, type LucideIcon } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { cx, Text } from "@/design";
import type { Formatters } from "@/lib/format";
import type { PaletteKey } from "@/theme/tokens";
import { useCSSColor } from "@/theme/use-theme-colors";

import type { OccupancyCounts } from "../model";

export type BedStatusKey = "OCCUPIED" | "VACANT" | "MAINTENANCE" | "BLOCKED";

export const BED_VISUAL: Readonly<Record<BedStatusKey, { icon: LucideIcon; bg: string; color: PaletteKey }>> = {
  OCCUPIED: { icon: BedDouble, bg: "bg-bed-occupied", color: "bedOccupied" },
  VACANT: { icon: Bed, bg: "bg-bed-vacant", color: "bedVacant" },
  MAINTENANCE: { icon: Wrench, bg: "bg-bed-maintenance", color: "bedMaintenance" },
  BLOCKED: { icon: Ban, bg: "bg-bed-blocked", color: "bedBlocked" },
};

export function BedStatusIcon({ status, size = 14 }: { status: BedStatusKey; size?: number }) {
  const visual = BED_VISUAL[status];
  const color = useCSSColor(visual.color);
  const Icon = visual.icon;
  return <Icon size={size} color={color} strokeWidth={2.2} />;
}

export function OccupancyBar({ counts, fmt, isCompact = false }: { counts: OccupancyCounts; fmt: Formatters; isCompact?: boolean }) {
  const { t } = useTranslation();
  const parts: Array<{ key: BedStatusKey; n: number }> = [
    { key: "OCCUPIED", n: counts.occupied_beds },
    { key: "VACANT", n: counts.vacant_beds },
    { key: "MAINTENANCE", n: counts.maintenance_beds },
    { key: "BLOCKED", n: counts.blocked_beds },
  ];
  const total = Math.max(counts.total_beds, parts.reduce((s, p) => s + p.n, 0));
  const summary = parts.map((p) => `${t(`staffVacancy.bed.${p.key}`)} ${fmt.count(p.n)}`).join(", ");
  return (
    <View className="gap-2" accessible accessibilityLabel={t("staffReports.occupancy.barA11y", { summary })}>
      <View className={cx("flex-row overflow-hidden rounded-full bg-surface-secondary", isCompact ? "h-2" : "h-3")}>
        {total > 0
          ? parts
              .filter((p) => p.n > 0)
              .map((p) => <View key={p.key} className={BED_VISUAL[p.key].bg} style={{ width: `${(p.n * 100) / total}%` }} />)
          : null}
      </View>
      {!isCompact ? (
        <View className="flex-row flex-wrap gap-x-4 gap-y-1">
          {parts.map((p) => (
            <View key={p.key} className="flex-row items-center gap-1.5">
              <BedStatusIcon status={p.key} size={13} />
              <Text variant="caption1" color="muted">
                {`${t(`staffVacancy.bed.${p.key}`)} · ${fmt.count(p.n)}`}
              </Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}
