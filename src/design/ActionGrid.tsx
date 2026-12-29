/**
 * ActionGrid: quick-action tiles two per row (iOS widget grid / M3 filled
 * tonal cards). Each tile is a solid card with a tone icon well and a label;
 * an odd last tile spans the full row instead of leaving a hole (web
 * `ParentHomeStatTiles` rule), shown as a wide row. The optional subtitle
 * shows on every tile (two lines at most, footnote), so tile heights stay
 * deliberate.
 *
 * Tiles are buttons with a light selection haptic; the label (+ subtitle) is
 * the accessible name, `hint` the accessibility hint.
 */
import { ChevronRight, type LucideIcon } from "lucide-react-native";
import { View } from "react-native";

import { Card } from "@/design/Card";
import { IconWell } from "@/design/IconWell";
import { Text } from "@/design/Text";
import type { StatusTone } from "@/theme/status";
import { useCSSColor } from "@/theme/use-theme-colors";

export type ActionItem = {
  key: string;
  /** Already-translated. */
  label: string;
  /** Second line (footnote, two lines at most). */
  subtitle?: string;
  icon: LucideIcon;
  tone: StatusTone;
  onPress: () => void;
  hint?: string;
};

export type ActionGridProps = {
  actions: readonly ActionItem[];
  /** Spoken group label (e.g. "Quick actions"). */
  accessibilityLabel?: string;
};

function WideTile({ action }: { action: ActionItem }) {
  const chevron = useCSSColor("mutedForeground");
  return (
    <Card
      onPress={action.onPress}
      haptic="selection"
      accessibilityLabel={action.subtitle ? `${action.label}, ${action.subtitle}` : action.label}
      accessibilityHint={action.hint}
      className="min-h-16 flex-row items-center gap-3"
    >
      <IconWell icon={action.icon} tone={action.tone} size={40} />
      <View className="min-w-0 flex-1">
        <Text variant="subhead" className="font-semibold" numberOfLines={2}>
          {action.label}
        </Text>
        {action.subtitle ? (
          <Text variant="footnote" color="muted" numberOfLines={2}>
            {action.subtitle}
          </Text>
        ) : null}
      </View>
      <ChevronRight size={18} color={chevron} strokeWidth={2} />
    </Card>
  );
}

export function ActionGrid({ actions, accessibilityLabel }: ActionGridProps) {
  if (actions.length === 0) return null;
  const isOdd = actions.length % 2 === 1;
  return (
    <View
      className="flex-row flex-wrap"
      style={{ marginHorizontal: -6 }}
      accessibilityRole="list"
      accessibilityLabel={accessibilityLabel}
    >
      {actions.map((action, index) => {
        const isWide = isOdd && index === actions.length - 1;
        return (
          <View
            key={action.key}
            style={{ width: isWide ? "100%" : "50%", padding: 6 }}
          >
            {isWide ? (
              <WideTile action={action} />
            ) : (
              <Card
                onPress={action.onPress}
                haptic="selection"
                accessibilityLabel={action.subtitle ? `${action.label}, ${action.subtitle}` : action.label}
                accessibilityHint={action.hint}
                className="min-h-28 justify-between gap-3"
              >
                <IconWell icon={action.icon} tone={action.tone} size={44} />
                <View className="gap-0.5">
                  <Text variant="subhead" className="font-semibold" numberOfLines={2}>
                    {action.label}
                  </Text>
                  {action.subtitle ? (
                    <Text variant="footnote" color="muted" numberOfLines={2}>
                      {action.subtitle}
                    </Text>
                  ) : null}
                </View>
              </Card>
            )}
          </View>
        );
      })}
    </View>
  );
}
