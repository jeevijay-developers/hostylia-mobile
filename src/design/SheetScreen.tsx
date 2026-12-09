/**
 * SheetScreen: the body of a native form-sheet route (Profile & Settings,
 * Switch child, Emergency contact). One frame for all of them:
 * - On iOS 26 the sheet itself is Liquid Glass, so the body paints no ground
 *   (an opaque `bg-background` would flatten it); below iOS 26 and on
 *   Android it uses the app background.
 * - `contentInsetAdjustmentBehavior="never"` (the sheet has no bars) and
 *   bottom padding of the safe area + 32, so the last button clears the
 *   home indicator / Android 3-button navigation at the full detent.
 * - A `title2` header, an optional subtitle and an optional close button.
 */
import { X } from "lucide-react-native";
import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { IconButton } from "@/design/Button";
import { cx } from "@/design/cx";
import { hasLiquidGlass } from "@/design/GlassSurface";
import { Text } from "@/design/Text";

export type SheetScreenProps = {
  /** Already-translated. */
  title: string;
  subtitle?: string;
  /** Shows a close (X) button with this spoken label. */
  closeLabel?: string;
  onClose?: () => void;
  /** Overrides the default `gap-4` between sections. */
  contentClassName?: string;
  children: ReactNode;
};

export function SheetScreen({ title, subtitle, closeLabel, onClose, contentClassName, children }: SheetScreenProps) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      className={cx("flex-1", !hasLiquidGlass && "bg-background")}
      contentContainerClassName={cx("gap-4 px-4 pt-3", contentClassName)}
      contentContainerStyle={{ paddingBottom: insets.bottom + 32 }}
      contentInsetAdjustmentBehavior="never"
      nestedScrollEnabled
      showsVerticalScrollIndicator={false}
    >
      <View className="gap-1 pt-2">
        <View className="flex-row items-center justify-between gap-3">
          <Text variant="title2" accessibilityRole="header" className="min-w-0 flex-1">
            {title}
          </Text>
          {closeLabel && onClose ? (
            <IconButton icon={X} variant="tertiary" accessibilityLabel={closeLabel} onPress={onClose} />
          ) : null}
        </View>
        {subtitle ? (
          <Text variant="footnote" color="muted">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {children}
    </ScrollView>
  );
}
