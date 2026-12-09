/**
 * EmptyState: nothing to show (no data yet, filter matched nothing, error,
 * or a Phase 2-5 placeholder). An icon in a soft tone well (or a custom
 * illustration), a title, an optional description and an optional action.
 *
 * Pass `tone="danger"` with an error icon for load failures, together with
 * a retry action. `isCompact` fits inside a card section.
 */
import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { View } from "react-native";

import { Button } from "@/design/Button";
import { cx } from "@/design/cx";
import { Text } from "@/design/Text";
import { toneSpecs, type StatusTone } from "@/theme/status";
import { useToneColors } from "@/theme/use-theme-colors";

export type EmptyStateAction = { label: string; onPress: () => void };

export type EmptyStateProps = {
  title: string;
  description?: string;
  icon?: LucideIcon;
  /** Replaces the icon well (e.g. an SVG illustration). */
  illustration?: ReactNode;
  tone?: StatusTone;
  action?: EmptyStateAction;
  isCompact?: boolean;
  className?: string;
};

function IconWell({ icon: Icon, tone, isCompact }: { icon: LucideIcon; tone: StatusTone; isCompact: boolean }) {
  const colors = useToneColors(tone);
  const size = isCompact ? 44 : 64;
  return (
    <View
      className={cx("items-center justify-center rounded-full", toneSpecs[tone].className.bg)}
      style={{ width: size, height: size }}
    >
      <Icon size={isCompact ? 22 : 30} color={colors.fg} strokeWidth={1.9} />
    </View>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  illustration,
  tone = "neutral",
  action,
  isCompact = false,
  className,
}: EmptyStateProps) {
  return (
    <View
      className={cx(
        "items-center justify-center",
        isCompact ? "gap-2 px-4 py-6" : "flex-1 gap-3 px-8 py-12",
        className,
      )}
    >
      {illustration ? (
        <View className="mb-3 opacity-90">{illustration}</View>
      ) : icon ? (
        <IconWell icon={icon} tone={tone} isCompact={isCompact} />
      ) : null}
      <Text variant={isCompact ? "headline" : "title3"} className="text-center" accessibilityRole="header">
        {title}
      </Text>
      {description ? (
        <Text variant={isCompact ? "footnote" : "subhead"} color="muted" className="text-center">
          {description}
        </Text>
      ) : null}
      {action ? (
        <Button
          label={action.label}
          onPress={action.onPress}
          variant={tone === "danger" ? "secondary" : "primary"}
          size={isCompact ? "sm" : "md"}
          className="mt-3"
        />
      ) : null}
    </View>
  );
}
