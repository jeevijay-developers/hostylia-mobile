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
 *
 * A closed sheet is not mounted at all: it mounts when it opens and unmounts
 * once its closing slide has ended. So no sheet can appear before it is asked
 * for, and one that was closed is always gone.
 */
import {
  BottomSheetScrollView,
  useBottomSheet,
  useBottomSheetInternal,
  type BottomSheetBackgroundProps,
} from "@gorhom/bottom-sheet";
import { BottomSheet } from "heroui-native";
import { X } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Dimensions, Platform, StyleSheet, View } from "react-native";
import Animated, {
  Easing,
  measure,
  useAnimatedKeyboard,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { cx } from "@/design/cx";
import { GlassCircleButton } from "@/design/glass/GlassCircleButton";
import { GlassSheetGround, SHEET_RADIUS } from "@/design/glass/GlassSheetGround";
import { GlassSurface, hasLiquidGlass } from "@/design/GlassSurface";
import { useOverlayPresence } from "@/design/overlay-presence";
import { GlassGroundContext, useOnGlass } from "@/theme/glass-ground";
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

/** Slide of the sheet: eased, never a spring, so it does not bounce. */
const SHEET_MOTION = { duration: 260, easing: Easing.out(Easing.cubic) };

/** A closed sheet unmounts after its closing slide (with some margin). */
const UNMOUNT_DELAY_MS = 450;

/**
 * Fixed-detent sheets hold a `SheetScrollView` inside HeroUI's content view.
 * That view registers itself as the sheet's (non-scrolling) content after the
 * scroll view did, and gorhom then treats an upward drag as over-dragging the
 * sheet, which locks the list: nothing scrolls. So the content view does not
 * register itself, and the sheet cannot be dragged past its detent.
 */
const NO_REGISTRATION = () => undefined;

/** Gap kept between the footer actions and the keyboard top. */
const KEYBOARD_GAP = 8;

/**
 * Fixed-detent sheets only: a bottom spacer that keeps the footer actions on
 * screen and above the keyboard (QA issue 10: New ticket's "Create ticket").
 * The content container is pinned to the sheet's content area (top and
 * bottom), so growing the spacer shrinks the scroll view: the focused field
 * scrolls into view and the footer sits right above the keyboard.
 *
 * Why not the OS or gorhom: on Android 15+ edge-to-edge (targetSdk 36) the
 * window is never resized for the keyboard (RN's keyboardDidShow, which waits
 * for that resize, never fires either), and a 92% sheet can only rise by its
 * small top gap. Reanimated's keyboard height comes from the IME inset
 * animation, so it is reliable here.
 *
 * Measured on the UI thread whenever the sheet moves or the keyboard changes,
 * so it also holds wherever gorhom moves the sheet itself (iOS). gorhom's
 * content area runs a little past the screen bottom at a fixed detent, so
 * with the keyboard closed the spacer keeps the usual home-indicator-safe
 * padding under the footer. The spacer's bottom edge does not move as it
 * grows (fixed container), so `pageY + height` is a stable anchor.
 */
function SheetKeyboardSpacer({ bottomPadding }: { bottomPadding: number }) {
  const ref = useAnimatedRef<Animated.View>();
  const keyboard = useAnimatedKeyboard();
  const { animatedPosition } = useBottomSheet();
  const height = useSharedValue(0);
  const screenHeight = Dimensions.get("screen").height;

  useAnimatedReaction(
    () => [keyboard.height.value, animatedPosition.value] as const,
    ([keyboardHeight]) => {
      const frame = measure(ref);
      if (frame === null) return;
      const anchor = frame.pageY + frame.height;
      const visibleBottom =
        keyboardHeight > 0 ? screenHeight - keyboardHeight - KEYBOARD_GAP : screenHeight - bottomPadding;
      height.value = Math.max(0, anchor - visibleBottom);
    },
  );

  const style = useAnimatedStyle(() => ({ height: height.value }));
  return <Animated.View ref={ref} pointerEvents="none" style={style} />;
}

/**
 * Opens a sheet that was mounted already open. HeroUI renders gorhom closed
 * (index -1) and calls snapToIndex once, on an isOpen false -> true change,
 * but gorhom drops a snap that arrives before its layout is measured. So a
 * sheet mounted and opened together (e.g. `{form ? <MenuFormSheet isOpen /> :
 * null}`) stayed closed: the mess "Add" / "Publish menu" buttons did nothing
 * (QA issue 07). This re-requests the first detent whenever gorhom's layout or
 * detents change while the sheet should be open but is still closed;
 * snapToIndex ignores it until the layout is ready, and it stops as soon as
 * the sheet starts opening.
 */
function SheetOpenOnLayout({ isOpen }: { isOpen: boolean }) {
  const { snapToIndex, animatedIndex } = useBottomSheet();
  const { animatedDetentsState, animatedLayoutState } = useBottomSheetInternal();

  useAnimatedReaction(
    () => [animatedDetentsState.get(), animatedLayoutState.get()] as const,
    () => {
      if (isOpen && animatedIndex.get() === -1) scheduleOnRN(snapToIndex, 0);
    },
    [isOpen],
  );
  return null;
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

/** True from the first open until the closing slide has ended. */
function useSheetMounted(isOpen: boolean): boolean {
  const [isMounted, setMounted] = useState(isOpen);
  // Mount in the same render as the open request.
  if (isOpen && !isMounted) setMounted(true);
  useEffect(() => {
    if (isOpen || !isMounted) return;
    const id = setTimeout(() => setMounted(false), UNMOUNT_DELAY_MS);
    return () => clearTimeout(id);
  }, [isOpen, isMounted]);
  return isOpen || isMounted;
}

export function Sheet(props: SheetProps) {
  const isMounted = useSheetMounted(props.isOpen);
  // While open, nothing else (the notification priming sheet) slides up over it.
  useOverlayPresence(props.isOpen);
  return isMounted ? <MountedSheet {...props} /> : null;
}

function MountedSheet({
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
  const bottomPadding = Math.max(insets.bottom, 16) + 8;
  const fixedDetents = snapPoints !== undefined;
  // The portal drops React context: hand the opener's look to the content.
  const isOnGlass = useOnGlass();

  return (
    <BottomSheet isOpen={isOpen} onOpenChange={onOpenChange}>
      <BottomSheet.Portal>
        <BottomSheet.Overlay
          variant={Platform.OS === "ios" ? "blur" : "default"}
          className={Platform.OS === "ios" ? undefined : "bg-scrim"}
        />
        <BottomSheet.Content
          snapPoints={snapPoints}
          animationConfigs={SHEET_MOTION}
          enableDynamicSizing={!fixedDetents}
          enableOverDrag={false}
          keyboardBehavior="interactive"
          keyboardBlurBehavior="restore"
          // Fixed detents: adjustResize, so gorhom leaves the sheet in place
          // and SheetKeyboardSpacer makes room above the keyboard (Android 15+
          // edge-to-edge never resizes the window). Content-sized sheets:
          // adjustPan, so gorhom lifts the (short) sheet above the keyboard.
          android_keyboardInputMode={fixedDetents ? "adjustResize" : "adjustPan"}
          backgroundComponent={hasLiquidGlass ? LiquidGlassSheetBackground : PaintedSheetBackground}
          backgroundClassName="bg-transparent"
          handleIndicatorStyle={[styles.grabber, { backgroundColor: c.sheetGrabber }]}
          contentContainerClassName={cx("gap-4", contentClassName)}
          // Fixed detents: the content container must FILL the sheet so a
          // `SheetScrollView` child shrinks and scrolls and the footer stays
          // on screen. gorhom's BottomSheetView is absolute with top: 0 only,
          // so it sized to its content and pushed the footer (e.g. the New
          // ticket "Create ticket" button, QA issue 10) below the sheet with
          // nothing able to scroll it back; bottom: 0 pins its height.
          // Dynamic sizing must NOT be pinned (it measures the natural
          // content height).
          contentContainerProps={{
            ...(fixedDetents ? { focusHook: NO_REGISTRATION } : null),
            style: [
              { paddingBottom: bottomPadding },
              fixedDetents ? styles.fill : null,
            ],
          }}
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
          <GlassGroundContext.Provider value={isOnGlass}>
            {children}
            {footer ? <View className="gap-2 pt-2">{footer}</View> : null}
          </GlassGroundContext.Provider>
          <SheetOpenOnLayout isOpen={isOpen} />
          {isOpen && fixedDetents ? (
            <SheetKeyboardSpacer bottomPadding={bottomPadding} />
          ) : null}
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  grabber: { width: 52, height: 5, borderRadius: 3 },
  /** Pins gorhom's absolutely positioned content view to the sheet bottom. */
  fill: { bottom: 0 },
  header: { flexDirection: "row", alignItems: "flex-start", gap: 12 },
  headerText: { flex: 1, minWidth: 0, gap: 4, paddingTop: 4 },
  title: { fontSize: 21.6, lineHeight: 26.4, fontWeight: "700", letterSpacing: -0.3 },
  description: { fontSize: 12.8, lineHeight: 17.6 },
});
