/**
 * Floating Liquid Glass tab bar (student shell redesign, 2026-12).
 *
 * A capsule of navigation-layer glass floating above the content, with the
 * selected tab in a tinted pill and one optional RAISED centre action (the
 * Gate Pass tab): a solid blue disc with a white QR glyph, always highlighted. Real Liquid Glass on iOS 26+, the frosted
 * recipe elsewhere (`GlassChrome`).
 *
 * - Shows on tab ROOT screens only: a pushed screen (detail, form) gets the
 *   full height, and the bar never covers a form footer. Also hides while
 *   the keyboard is up.
 * - Content clearance: wrap the navigator in `FloatingTabBarInsetContext`
 *   with `useFloatingTabBarInset()` so `Screen` pads tab roots by the bar.
 * - Badges come from each screen's `tabBarBadge` option.
 */
import type { BottomTabBarProps } from "expo-router/js-tabs";
import type { LucideIcon } from "lucide-react-native";
import { useState, type ComponentType } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useKeyboardVisible } from "@/design/ComposerBar";
import { haptics } from "@/design/haptics";
import { GlassChrome } from "@/design/LiquidGlass";
import { useGlassUi } from "@/theme/use-theme-colors";

/** Capsule height and the gap under it (above the system inset). */
const BAR_HEIGHT = 66;
const BAR_BOTTOM_GAP = 10;
const CENTER_SIZE = 74;
const CENTER_RAISE = 22;
const WRAP_PADDING = 14;
const ROW_PADDING = 6;

/** Space a tab root must leave at the bottom so its last item clears the bar. */
export function useFloatingTabBarInset(): number {
  const insets = useSafeAreaInsets();
  return insets.bottom + BAR_BOTTOM_GAP + BAR_HEIGHT;
}

type IconComponent = LucideIcon | ComponentType<{ size?: number; color: string; strokeWidth?: number }>;

export type GlassTabItem = {
  /** Route name (the tab folder). */
  name: string;
  label: string;
  icon: IconComponent;
  /** Render as the raised centre disc. */
  isCenter?: boolean;
};

export function GlassTabBar({
  state,
  descriptors,
  navigation,
  items,
}: BottomTabBarProps & { items: readonly GlassTabItem[] }) {
  const c = useGlassUi();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardVisible();
  const [width, setWidth] = useState(0);

  const focused = state.routes[state.index];
  const nestedIndex = (focused?.state as { index?: number } | undefined)?.index ?? 0;
  if (keyboardVisible || nestedIndex > 0) return null;

  const byName = new Map(items.map((i) => [i.name, i]));
  const routes = state.routes.filter((r) => byName.has(r.name));

  const press = (routeKey: string, routeName: string, isFocused: boolean) => {
    const event = navigation.emit({ type: "tabPress", target: routeKey, canPreventDefault: true });
    if (event.defaultPrevented) return;
    haptics.selection();
    if (!isFocused) {
      navigation.navigate(routeName);
      return;
    }
    // Re-tap: back to the tab's root screen.
    const nested = state.routes.find((r) => r.key === routeKey)?.state as { key?: string; index?: number } | undefined;
    if (nested?.key && (nested.index ?? 0) > 0) {
      navigation.dispatch({ type: "POP_TO_TOP", target: nested.key });
    }
  };

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { paddingBottom: insets.bottom + BAR_BOTTOM_GAP }]}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
    >
      <GlassChrome radius={BAR_HEIGHT / 2} shadow={false} style={styles.bar}>
        <View style={styles.row} accessibilityRole="tablist">
          {routes.map((route) => {
            const item = byName.get(route.name)!;
            const isFocused = focused?.key === route.key;
            const options = descriptors[route.key]?.options;
            const badge = options?.tabBarBadge;
            const Icon = item.icon;

            if (item.isCenter) {
              // Slot in the row; the disc itself floats above the capsule.
              return <View key={route.key} style={styles.item} />;
            }

            const ink = isFocused ? c.tabActiveInk : c.tabInk;
            return (
              <Pressable
                key={route.key}
                onPress={() => press(route.key, route.name, isFocused)}
                onLongPress={() => navigation.emit({ type: "tabLongPress", target: route.key })}
                accessibilityRole="tab"
                accessibilityState={{ selected: isFocused }}
                accessibilityLabel={badge ? `${item.label}, ${badge}` : item.label}
                style={styles.item}
              >
                <View style={styles.itemInner}>
                  {/* Its own view, mounted on focus: Fabric Android drops the
                      radius when a mounted view's background changes (square pill). */}
                  {isFocused ? (
                    <View pointerEvents="none" style={[styles.activePill, { backgroundColor: c.tabActiveFill }]} />
                  ) : null}
                  <View>
                    <Icon size={23} color={ink} strokeWidth={isFocused ? 2.3 : 1.9} />
                    {badge !== undefined && badge !== null && badge !== "" ? (
                      <View style={[styles.badge, { backgroundColor: c.tabBadge }]}>
                        <Text style={[styles.badgeText, { color: c.tabBadgeInk }]} maxFontSizeMultiplier={1.2}>
                          {String(badge)}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                    maxFontSizeMultiplier={1.2}
                    style={[styles.label, { color: ink, fontWeight: isFocused ? "700" : "500" }]}
                  >
                    {item.label}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </GlassChrome>

      {routes.map((route, index) => {
        const item = byName.get(route.name)!;
        if (!item.isCenter || width === 0) return null;
        const isFocused = focused?.key === route.key;
        const Icon = item.icon;
        // Centre of this slot inside the row (wrap padding + rim + row padding).
        const inset = WRAP_PADDING + 1 + ROW_PADDING;
        const left = inset + ((index + 0.5) / routes.length) * (width - 2 * inset) - CENTER_SIZE / 2;
        return (
          <View
            key={`${route.key}-disc`}
            pointerEvents="box-none"
            style={[
              styles.centerHost,
              { bottom: insets.bottom + BAR_BOTTOM_GAP + BAR_HEIGHT - CENTER_SIZE + CENTER_RAISE, left },
            ]}
          >
            <Pressable
              onPress={() => press(route.key, route.name, isFocused)}
              accessibilityRole="tab"
              accessibilityState={{ selected: isFocused }}
              accessibilityLabel={item.label}
              style={({ pressed }) => [pressed && styles.pressed]}
            >
              <GlassChrome flat radius={CENTER_SIZE / 2} style={styles.center}>
                <View
                  pointerEvents="none"
                  style={[
                    StyleSheet.absoluteFill,
                    { borderRadius: CENTER_SIZE / 2, backgroundColor: c.tabCenterFill },
                  ]}
                />
                <Icon size={26} color={c.tabCenterInk} strokeWidth={2} />
                <Text numberOfLines={1} maxFontSizeMultiplier={1.1} style={[styles.centerLabel, { color: c.tabCenterInk }]}>
                  {item.label}
                </Text>
              </GlassChrome>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: WRAP_PADDING,
  },
  bar: {
    height: BAR_HEIGHT,
    justifyContent: "center",
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: ROW_PADDING,
    gap: 0,
  },
  item: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    minHeight: 54,
  },
  itemInner: {
    minWidth: 60,
    maxWidth: "100%",
    height: 54,
    paddingHorizontal: 6,
    borderRadius: 27,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
  },
  activePill: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 27,
  },
  label: {
    fontSize: 9.6,
    lineHeight: 12.8,
  },
  badge: {
    position: "absolute",
    top: -5,
    right: -10,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeText: {
    fontSize: 8.4,
    fontWeight: "700",
  },
  centerHost: {
    position: "absolute",
    width: CENTER_SIZE,
    alignItems: "center",
  },
  center: {
    width: CENTER_SIZE,
    height: CENTER_SIZE,
    alignItems: "center",
    justifyContent: "center",
    gap: 1,
  },
  centerLabel: {
    fontSize: 9.2,
    fontWeight: "600",
  },
  pressed: { opacity: 0.9, transform: [{ scale: 0.96 }] },
});
