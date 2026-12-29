/**
 * Screen: the scroll container for every tab and stack screen.
 *
 * Built for the v2 shell, where each tab has a native Stack with a large,
 * transparent title header:
 * - iOS: `contentInsetAdjustmentBehavior="automatic"` lets UIKit inset the
 *   content under the large-title header and above the glass tab bar, and
 *   drives the large-title collapse on scroll. Do NOT add `insets.top`.
 * - Android: NativeTabs already wraps each tab in a bottom safe-area view
 *   and Stack headers are opaque (Material top app bar), so only a small
 *   content gap is added.
 * - Pull to refresh via `refreshing` + `onRefresh`, tinted with the brand
 *   primary. The spinner shows only for a refresh the USER pulled (see
 *   `ScreenRefreshControl`), so callers may pass a query's `isRefetching`.
 *
 * For virtualised lists (FlashList / FlatList), spread
 * `useScreenListProps()` on the list instead, so it gets the same insets.
 */
import { NavigationContext, NavigationRouteContext } from "expo-router/react-navigation";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type Ref } from "react";
import {
  Platform,
  RefreshControl,
  ScrollView,
  type RefreshControlProps,
  View,
  type ScrollViewProps,
  type ViewProps,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { cx } from "@/design/cx";
import { useOnGlass } from "@/theme/glass-ground";
import { useCSSColor } from "@/theme/use-theme-colors";

/** Space below the last item, so content never ends flush on the bar. */
const CONTENT_BOTTOM_GAP = 24;

/**
 * - `tabs` (default): a tab root. iOS insets for the tab bar automatically;
 *   Android NativeTabs already pads the bottom.
 * - `safe`: a pushed or modal screen with no tab bar; adds the home
 *   indicator inset on Android / web (iOS adjusts automatically).
 * - `none`: no extra bottom space (e.g. a screen with its own footer).
 */
export type ScreenBottomInset = "tabs" | "safe" | "none";

/**
 * Height (dp, safe area included) a FLOATING tab bar covers at the bottom of
 * its tab ROOT screens (`GlassTabBar`). `null` outside such a shell. The bar
 * hides on pushed screens, so those get the plain safe-area inset instead.
 */
export const FloatingTabBarInsetContext = createContext<number | null>(null);

/** True when this screen is the first route of its Stack (a tab root). */
function useIsStackRoot(): boolean {
  const navigation = useContext(NavigationContext);
  const route = useContext(NavigationRouteContext);
  if (!navigation || !route) return true;
  const state = navigation.getState?.();
  return !state || state.routes[0]?.key === route.key;
}

/** Bottom padding for the screen's content for the given inset mode. */
export function useScreenBottomPadding(bottomInset: ScreenBottomInset = "tabs"): number {
  const insets = useSafeAreaInsets();
  const floatingBar = useContext(FloatingTabBarInsetContext);
  const isRoot = useIsStackRoot();
  if (bottomInset === "none") return 0;
  if (floatingBar !== null && bottomInset === "tabs") {
    return isRoot ? floatingBar + CONTENT_BOTTOM_GAP : insets.bottom + CONTENT_BOTTOM_GAP;
  }
  if (bottomInset === "safe" && Platform.OS !== "ios") {
    return insets.bottom + CONTENT_BOTTOM_GAP;
  }
  return CONTENT_BOTTOM_GAP;
}

/** A pull whose refetch never shows as `refreshing` (deduped, nothing to do) ends after this. */
const PULL_GRACE_MS = 1000;

/**
 * Themed pull-to-refresh control (brand tint, card-coloured Android disc).
 *
 * `refreshing` is "a refresh is in flight" (e.g. a query's `isRefetching`);
 * the spinner shows only while a refresh the USER pulled is in flight (QA
 * UX-2). A background refetch (realtime invalidation, a push, a polling
 * interval) flips `isRefetching` too, but never shows the spinner or, on iOS,
 * pushes the content down under the large title. The pull ends when
 * `refreshing` goes true → false, or after `PULL_GRACE_MS` when it never
 * turned true.
 *
 * Every other prop is forwarded: on Android, `ScrollView` clones its
 * `refreshControl` element and passes ITSELF in as `children` (plus a
 * `style`), so dropping them leaves the native refresh layout empty: a
 * blank screen and a Fabric mounting crash.
 */
export function ScreenRefreshControl({
  refreshing,
  onRefresh,
  ...forwarded
}: Omit<RefreshControlProps, "refreshing" | "onRefresh"> & {
  refreshing: boolean;
  onRefresh: () => void;
}) {
  const tint = useCSSColor("primary");
  const disc = useCSSColor("card");
  const [isPulling, setPulling] = useState(false);
  const sawRefreshing = useRef(false);

  useEffect(() => {
    if (!isPulling) return;
    if (refreshing) {
      sawRefreshing.current = true;
      return;
    }
    if (sawRefreshing.current) {
      setPulling(false);
      return;
    }
    const id = setTimeout(() => setPulling(false), PULL_GRACE_MS);
    return () => clearTimeout(id);
  }, [isPulling, refreshing]);

  const handleRefresh = () => {
    sawRefreshing.current = false;
    setPulling(true);
    onRefresh();
  };

  return (
    <RefreshControl
      {...forwarded}
      refreshing={isPulling}
      onRefresh={handleRefresh}
      tintColor={tint}
      colors={[tint]}
      progressBackgroundColor={disc}
    />
  );
}

export type ScreenProps = Omit<
  ScrollViewProps,
  "refreshControl" | "contentInsetAdjustmentBehavior" | "contentContainerStyle"
> & {
  children?: ReactNode;
  /** A refresh is in flight (e.g. `isRefetching`); the spinner shows only for a user pull. Requires `onRefresh`. */
  refreshing?: boolean;
  onRefresh?: () => void;
  bottomInset?: ScreenBottomInset;
  /** Horizontal page padding (16). Default true. */
  padded?: boolean;
  /** Classes for the content container (gap, extra padding). */
  contentClassName?: string;
  className?: string;
  ref?: Ref<ScrollView>;
};

export function Screen({
  children,
  refreshing = false,
  onRefresh,
  bottomInset = "tabs",
  padded = true,
  contentClassName,
  className,
  ref,
  ...rest
}: ScreenProps) {
  const paddingBottom = useScreenBottomPadding(bottomInset);
  const ground = useOnGlass() ? "bg-transparent" : "bg-background";
  return (
    <ScrollView
      ref={ref}
      className={cx("flex-1", ground, className)}
      contentInsetAdjustmentBehavior="automatic"
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
      contentContainerClassName={cx("gap-4 pt-3", padded && "px-4", contentClassName)}
      contentContainerStyle={{ paddingBottom }}
      refreshControl={
        onRefresh ? <ScreenRefreshControl refreshing={refreshing} onRefresh={onRefresh} /> : undefined
      }
      {...rest}
    >
      {children}
    </ScrollView>
  );
}

/**
 * Props to spread on a FlashList / FlatList that is the screen's scroller,
 * giving it the same header/tab insets and bottom gap as `Screen`.
 */
export function useScreenListProps(bottomInset: ScreenBottomInset = "tabs") {
  const paddingBottom = useScreenBottomPadding(bottomInset);
  return {
    contentInsetAdjustmentBehavior: "automatic" as const,
    keyboardShouldPersistTaps: "handled" as const,
    contentContainerStyle: { paddingBottom, paddingTop: 12 },
  };
}

/** Non-scrolling screen ground (e.g. a screen whose child is a list). */
export function ScreenView({ className, ...rest }: ViewProps & { className?: string }) {
  const ground = useOnGlass() ? "bg-transparent" : "bg-background";
  return <View className={cx("flex-1", ground, className)} {...rest} />;
}
