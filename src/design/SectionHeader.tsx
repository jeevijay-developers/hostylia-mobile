/**
 * SectionHeader: the title above a group of cards or list rows, with an
 * optional trailing action ("See all") and optional count pill.
 * Announced as a header; the action is a 44pt text button.
 */
import { Pressable, View } from "react-native";

import { cx } from "@/design/cx";
import { Text } from "@/design/Text";

export type SectionHeaderProps = {
  title: string;
  /** Secondary line under the title. */
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Spoken action label when `actionLabel` alone is ambiguous ("See all complaints"). */
  actionAccessibilityLabel?: string;
  className?: string;
};

export function SectionHeader({
  title,
  subtitle,
  actionLabel,
  onAction,
  actionAccessibilityLabel,
  className,
}: SectionHeaderProps) {
  return (
    <View className={cx("flex-row items-end justify-between gap-3 px-1", className)}>
      <View className="min-w-0 flex-1">
        <Text variant="title3" accessibilityRole="header" numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" color="muted" numberOfLines={2}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {actionLabel && onAction ? (
        <Pressable
          onPress={onAction}
          accessibilityRole="button"
          accessibilityLabel={actionAccessibilityLabel ?? actionLabel}
          hitSlop={8}
          className="justify-center active:opacity-60"
          style={{ minHeight: 44 }}
        >
          <Text variant="subhead" color="primary" className="font-semibold">
            {actionLabel}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}
