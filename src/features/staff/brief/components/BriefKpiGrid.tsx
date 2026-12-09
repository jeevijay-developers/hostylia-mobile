/**
 * Brief KPI tiles (web BriefStatTile): two per row, each a tap-through.
 * Also used by the admin Dashboard's KPI grid (string values, trends).
 * Loading shows the tile skeleton; a failed read shows "—" with a
 * "Couldn't load · tap to retry" caption (web: "—" + Retry), never a
 * misleading 0.
 */
import type { LucideIcon } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { SkeletonStatTile, StatTile, type StatTrend } from "@/design";
import type { StatusTone } from "@/theme/status";

export interface BriefKpi {
  key: string;
  icon: LucideIcon;
  tone: StatusTone;
  label: string;
  /** A count, or preformatted text (₹ / %); null or "" renders "—". */
  value: number | string | null;
  caption: string;
  /** Optional change indicator (arrow icon + tone, never colour alone). */
  trend?: StatTrend;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onPress: () => void;
  hint: string;
}

export function BriefKpiGrid({ kpis }: { kpis: readonly BriefKpi[] }) {
  const { t } = useTranslation();
  return (
    <View
      className="flex-row flex-wrap"
      style={{ marginHorizontal: -6 }}
      accessibilityLabel={t("brief.glance")}
    >
      {kpis.map((k) => (
        <View key={k.key} className="w-1/2" style={{ padding: 6 }}>
          {k.isLoading ? (
            <SkeletonStatTile />
          ) : k.isError ? (
            <StatTile
              icon={k.icon}
              tone="danger"
              label={k.label}
              value={null}
              caption={t("staff.brief.kpiRetry")}
              onPress={k.onRetry}
              accessibilityHint={t("staff.brief.kpiRetryHint")}
            />
          ) : (
            <StatTile
              icon={k.icon}
              tone={k.tone}
              label={k.label}
              value={k.value}
              caption={k.caption}
              trend={k.trend}
              onPress={k.onPress}
              accessibilityHint={k.hint}
            />
          )}
        </View>
      ))}
    </View>
  );
}
