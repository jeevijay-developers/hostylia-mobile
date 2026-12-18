/**
 * Sheet: the app's one bottom sheet. It wraps HeroUI `BottomSheet` (which is
 * @gorhom/bottom-sheet underneath) so every sheet gets the same Liquid Glass
 * chrome (2026-12 mockups):
 * - iOS 26: a Liquid Glass background (`GlassSurface`), blurred backdrop.
 * - Older iOS / Android: the painted glass ground (`GlassSheetGround`: blue
 *   gradient, glowing top rim, corner streak) over a token scrim.
 * - A cyan grabber pill, a large bold title (announced as a header) with an
 *   optional description, a glass circle close button (labelled), a
 *   home-indicator-safe bottom inset, and interactive keyboard handling.
 *
 * Content sizes itself unless `snapPoints` are given. For long content use
 * `SheetScrollView` (gorhom's sheet-aware ScrollView) as the child.
 */
import { BottomSheetScrollView, type BottomSheetBackgroundProps } from "@gorhom/bottom-sheet";
import { BottomSheet } from "heroui-native";
import { X } from "lucide-react-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { cx } from "@/design/cx";
import { GlassCircleButton } from "@/design/glass/GlassCircleButton";
import { GlassSheetGround, SHEET_RADIUS } from "@/design/glass/GlassSheetGround";
import { GlassSurface, hasLiquidGlass } from "@/design/GlassSurface";
import { useOverlayPresence } from "@/design/overlay-presence";
import { useGlassUi } from "@/theme/use-theme-colors";

/** Gorhom sheet-aware ScrollView: use as the Sheet child for long content. */
export const SheetScrollView = BottomSheetScrollView;

/** Liquid Glass sheet background (iOS 26 only). */
function LiquidGlassSheetBackground({ style, pointerEvents }: BottomSheetBackgroundProps) {
  return (
    <GlassSurface
      pointerEvents={pointerEvents}
      radius={SHEET_RADIUS}
      style={[style, { backgroundColor: "transparent" }]}
    />
  );
}

/** Painted glass ground (Android, iOS < 26). */
function PaintedSheetBackground({ style, pointerEvents }: BottomSheetBackgroundProps) {
  return <GlassSheetGround hasRim style={style} pointerEvents={pointerEvents} />;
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
  const c = useGlassUi();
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
          backgroundComponent={hasLiquidGlass ? LiquidGlassSheetBackground : PaintedSheetBackground}
          backgroundClassName="bg-transparent"
          handleIndicatorStyle={[styles.grabber, { backgroundColor: c.sheetGrabber }]}
          contentContainerClassName={cx("gap-4", contentClassName)}
          contentContainerProps={{ style: { paddingBottom: Math.max(insets.bottom, 16) + 8 } }}
        >
          {title || hasCloseButton ? (
            <View style={styles.header}>
              <View style={styles.headerText}>
                {title ? (
                  <BottomSheet.Title style={[styles.title, { color: c.ink }]} maxFontSizeMultiplier={1.6}>
                    {title}
                  </BottomSheet.Title>
                ) : null}
                {description ? (
                  <BottomSheet.Description style={[styles.description, { color: c.inkSecondary }]}>
                    {description}
                  </BottomSheet.Description>
                ) : null}
              </View>
              {hasCloseButton ? (
                <GlassCircleButton
                  icon={X}
                  size={44}
                  onPress={() => onOpenChange(false)}
                  accessibilityLabel={t("common.close")}
                />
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

const styles = StyleSheet.create({
  grabber: { width: 52, height: 5, borderRadius: 3 },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  headerText: { flex: 1, minWidth: 0, gap: 4, paddingTop: 4 },
  title: { fontSize: 27, lineHeight: 33, fontWeight: "700", letterSpacing: -0.3 },
  description: { fontSize: 16, lineHeight: 22 },
});
