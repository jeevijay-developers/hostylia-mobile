/**
 * Sheet: the app's one bottom sheet. It wraps HeroUI `BottomSheet` (which is
 * @gorhom/bottom-sheet underneath, the library the existing sheets already
 * use) so every sheet gets the same chrome:
 * - iOS 26: a Liquid Glass background (`GlassSurface`), blurred backdrop.
 * - Older iOS / Android: HeroUI's solid overlay surface (Material 3 style
 *   modal sheet) over a token scrim.
 * - Title + description wired for accessibility, a labelled close button,
 *   a home-indicator-safe bottom inset, and interactive keyboard handling.
 *
 * Content sizes itself unless `snapPoints` are given. For long content use
 * `SheetScrollView` (gorhom's sheet-aware ScrollView) as the child.
 */
import { BottomSheetScrollView, type BottomSheetBackgroundProps } from "@gorhom/bottom-sheet";
import { BottomSheet } from "heroui-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Platform, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { cx } from "@/design/cx";
import { GlassSurface, hasLiquidGlass } from "@/design/GlassSurface";
import { useOverlayPresence } from "@/design/overlay-presence";
import { radius } from "@/theme/tokens";

/** Gorhom sheet-aware ScrollView: use as the Sheet child for long content. */
export const SheetScrollView = BottomSheetScrollView;

/** Liquid Glass sheet background (iOS 26 only). */
function GlassSheetBackground({ style, pointerEvents }: BottomSheetBackgroundProps) {
  return (
    <GlassSurface
      pointerEvents={pointerEvents}
      radius={radius.sheet}
      style={[style, { backgroundColor: "transparent" }]}
    />
  );
}

export type SheetProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  /** Already-translated title (announced as a header). */
  title?: string;
  description?: string;
  children?: ReactNode;
  /** Fixed detents, e.g. `["50%", "90%"]`. Omit to size to content. */
  snapPoints?: Array<string | number>;
  /** Pinned under the content (primary action row). */
  footer?: ReactNode;
  hasCloseButton?: boolean;
  /** Extra classes for the content container. */
  contentClassName?: string;
};

export function Sheet({
  isOpen,
  onOpenChange,
  title,
  description,
  children,
  snapPoints,
  footer,
  hasCloseButton = true,
  contentClassName,
}: SheetProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // While open, nothing else (the notification priming sheet) slides up over it.
  useOverlayPresence(isOpen);

  return (
    <BottomSheet isOpen={isOpen} onOpenChange={onOpenChange}>
      <BottomSheet.Portal>
        <BottomSheet.Overlay
          variant={Platform.OS === "ios" ? "blur" : "default"}
          className={Platform.OS === "ios" ? undefined : "bg-scrim"}
        />
        <BottomSheet.Content
          snapPoints={snapPoints}
          enableDynamicSizing={snapPoints === undefined}
          keyboardBehavior="interactive"
          keyboardBlurBehavior="restore"
          android_keyboardInputMode="adjustResize"
          backgroundComponent={hasLiquidGlass ? GlassSheetBackground : undefined}
          backgroundClassName={hasLiquidGlass ? "bg-transparent" : undefined}
          contentContainerClassName={cx("gap-4", contentClassName)}
          contentContainerProps={{ style: { paddingBottom: Math.max(insets.bottom, 16) + 8 } }}
        >
          {title || hasCloseButton ? (
            <View className="flex-row items-start gap-3">
              <View className="min-w-0 flex-1 gap-1">
                {title ? <BottomSheet.Title maxFontSizeMultiplier={1.8}>{title}</BottomSheet.Title> : null}
                {description ? <BottomSheet.Description>{description}</BottomSheet.Description> : null}
              </View>
              {hasCloseButton ? (
                <BottomSheet.Close accessibilityLabel={t("common.close")} hitSlop={8} />
              ) : null}
            </View>
          ) : null}
          {children}
          {footer ? <View className="gap-2 pt-2">{footer}</View> : null}
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}
