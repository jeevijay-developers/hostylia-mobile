/**
 * StatusHero: the glanceable "where things stand" card at the top of a
 * screen (parent Complaints, and any summary that is one state + one line
 * + actions). A large tonal icon well, a title, one line of context and an
 * optional action row underneath.
 *
 * - Solid tonal content surface (`Card`), never glass.
 * - Status is colour + icon + words: the tone tints the well and, for
 *   `danger`, the title.
 * - When the state changes (`stateKey`), the content cross-fades and the
 *   card resizes with the shared spring (Reduce Motion respected).
 * - One accessibility element for title + description, so VoiceOver reads
 *   the state in one swipe; actions stay separately focusable.
 * - Titles and descriptions wrap (long copy, large text); nothing truncates.
 * - `isCritical` tints the whole surface with the danger tone (an overdue
 *   return), not just the border.
 * - `onPress` makes the card one button; its label is the title, the
 *   description and `accessibilityExtra` (words of pills in `children`).
 * - `header` sits above the state row (e.g. a "Live" marker).
 */
import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { View } from "react-native";
import Animated from "react-native-reanimated";

import { Card } from "@/design/Card";
import { cx } from "@/design/cx";
import { IconWell } from "@/design/IconWell";
import { fadeIn, layoutTransition } from "@/design/Reveal";
import { Skeleton } from "@/design/Skeleton";
import { Text } from "@/design/Text";
import type { StatusTone } from "@/theme/status";

export type StatusHeroProps = {
  tone: StatusTone;
  icon: LucideIcon;
  /** Already-translated. */
  title: string;
  /** Already-translated, one or two lines. */
  description?: string;
  /** A short line above the title (e.g. whose data this is). */
  eyebrow?: string;
  /** Changes when the state changes, to cross-fade the content. */
  stateKey?: string;
  /** Shows a skeleton in the same shape. */
  isLoading?: boolean;
  /** Action row (buttons) under the text. */
  children?: ReactNode;
  loadingLabel?: string;
  /** Danger-tinted surface for a critical state. */
  isCritical?: boolean;
  /** Row above the state (e.g. a title + live marker). */
  header?: ReactNode;
  /** Makes the whole card a button. */
  onPress?: () => void;
  accessibilityHint?: string;
  /** Spoken after title + description (the words of pills in `children`). */
  accessibilityExtra?: string;
};

export function StatusHero({
  tone,
  icon,
  title,
  description,
  eyebrow,
  stateKey,
  isLoading,
  children,
  loadingLabel,
  isCritical = false,
  header,
  onPress,
  accessibilityHint,
  accessibilityExtra,
}: StatusHeroProps) {
  if (isLoading) {
    return (
      <Card className="gap-4 p-5" accessibilityRole="progressbar" accessibilityLabel={loadingLabel}>
        <View className="flex-row items-center gap-4">
          <Skeleton className="h-14 w-14 rounded-2xl" />
          <View className="flex-1 gap-2">
            <Skeleton className="h-5 w-44 rounded-lg" />
            <Skeleton className="h-3.5 w-56" />
          </View>
        </View>
        {children ? <Skeleton className="h-12 w-full rounded-xl" /> : null}
      </Card>
    );
  }
  const label = [eyebrow, title, description, accessibilityExtra].filter(Boolean).join(". ");
  const isPressable = !!onPress;
  return (
    <Card
      className={cx("gap-4 p-5", isCritical && "border-tone-danger-border bg-tone-danger-bg")}
      onPress={onPress}
      accessibilityLabel={isPressable ? label : undefined}
      accessibilityHint={isPressable ? accessibilityHint : undefined}
    >
      {header}
      <Animated.View key={stateKey ?? `${tone}-${title}`} entering={fadeIn} layout={layoutTransition}>
        <View
          className="flex-row items-center gap-4"
          accessible={!isPressable}
          accessibilityLabel={isPressable ? undefined : label}
        >
          <IconWell icon={icon} tone={tone} size={56} />
          <View className="min-w-0 flex-1 gap-1">
            {eyebrow ? (
              <Text variant="footnote" color="muted">
                {eyebrow}
              </Text>
            ) : null}
            <Text variant="title3" className={tone === "danger" ? "text-tone-danger" : undefined}>
              {title}
            </Text>
            {description ? (
              <Text variant="subhead" color="muted">
                {description}
              </Text>
            ) : null}
          </View>
        </View>
      </Animated.View>
      {children ? <View className="gap-3">{children}</View> : null}
    </Card>
  );
}
