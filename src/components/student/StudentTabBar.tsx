import { Pressable, Text, View } from "react-native";
import type { BottomTabBarProps } from "expo-router/build/react-navigation/bottom-tabs/types";
import {
  DoorOpen,
  Home,
  IndianRupee,
  MessageSquare,
  UtensilsCrossed,
} from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { useThemeColors } from "@/theme/use-theme-colors";

const ICON_SIZE = 20;
const CENTER_SIZE = 56;
/** Equal share of the pill for all 5 tabs (reserved center for Gate Pass FAB). */
const TAB_FLEX = 1;

const TAB_META: Record<
  string,
  {
    labelKey: string;
    Icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  }
> = {
  home: { labelKey: "student.home", Icon: Home },
  fees: { labelKey: "student.fees", Icon: IndianRupee },
  "gate-pass": { labelKey: "student.gatePass", Icon: DoorOpen },
  mess: { labelKey: "student.mess", Icon: UtensilsCrossed },
  complaints: { labelKey: "student.complaints", Icon: MessageSquare },
};

const PRIMARY_ORDER = ["home", "fees", "gate-pass", "mess", "complaints"];

/** Floating rounded tab bar with raised Gate Pass center action. */
export function StudentTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { t } = useTranslation();

  const routes = PRIMARY_ORDER.map((name) =>
    state.routes.find((r) => r.name === name),
  ).filter(Boolean) as typeof state.routes;

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        paddingHorizontal: 16,
        paddingBottom: Math.max(insets.bottom, 10),
        overflow: "visible",
      }}
    >
      <View
        accessibilityRole="tablist"
        className="overflow-visible rounded-3xl border border-border bg-card"
        style={{
          shadowColor: colors.foreground,
          shadowOpacity: 0.12,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 6 },
          elevation: 10,
        }}
      >
        <View
          className="relative flex-row items-stretch"
          style={{ height: 72, overflow: "visible", paddingBottom: 4 }}
        >
          {routes.map((route) => {
            const meta = TAB_META[route.name];
            if (!meta) return null;

            const index = state.routes.findIndex((r) => r.key === route.key);
            const focused = state.index === index;
            const { options } = descriptors[route.key];
            const label = t(meta.labelKey);
            const isCenter = route.name === "gate-pass";

            const onPress = () => {
              const event = navigation.emit({
                type: "tabPress",
                target: route.key,
                canPreventDefault: true,
              });
              if (!focused && !event.defaultPrevented) {
                navigation.navigate(route.name, route.params);
              }
            };

            const onLongPress = () => {
              navigation.emit({ type: "tabLongPress", target: route.key });
            };

            if (isCenter) {
              return (
                <View
                  key={route.key}
                  className="relative items-center justify-center"
                  style={{ flex: TAB_FLEX, overflow: "visible", zIndex: 2 }}
                >
                  <Pressable
                    accessibilityRole="tab"
                    accessibilityState={{ selected: focused }}
                    accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                    onPress={onPress}
                    onLongPress={onLongPress}
                    className="absolute items-center justify-center rounded-full"
                    style={{
                      top: -22,
                      width: CENTER_SIZE,
                      height: CENTER_SIZE,
                      backgroundColor: colors.primary,
                      borderWidth: 5,
                      borderColor: colors.card,
                      shadowColor: colors.primary,
                      shadowOpacity: focused ? 0.4 : 0.28,
                      shadowRadius: focused ? 10 : 8,
                      shadowOffset: { width: 0, height: 4 },
                      elevation: 6,
                    }}
                    hitSlop={8}
                  >
                    <meta.Icon size={24} color={colors.primaryForeground} strokeWidth={2.2} />
                  </Pressable>
                  <Text
                    className={`absolute text-center text-[10px] font-medium ${
                      focused ? "text-primary" : "text-muted-foreground"
                    }`}
                    numberOfLines={1}
                    style={{
                      bottom: 8,
                      width: "100%",
                      paddingHorizontal: 2,
                    }}
                  >
                    {label}
                  </Text>
                </View>
              );
            }

            const tint = focused ? colors.primary : colors.mutedForeground;

            return (
              <Pressable
                key={route.key}
                accessibilityRole="tab"
                accessibilityState={{ selected: focused }}
                accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                onPress={onPress}
                onLongPress={onLongPress}
                className="items-center justify-center gap-1 px-0.5"
                style={{ flex: TAB_FLEX, minHeight: 44 }}
              >
                <View className="relative">
                  <meta.Icon size={ICON_SIZE} color={tint} strokeWidth={focused ? 2.2 : 1.8} />
                  {focused ? (
                    <View
                      className="absolute -top-1 left-1/2 h-1 w-1 rounded-full"
                      style={{ backgroundColor: colors.primary, marginLeft: -2 }}
                    />
                  ) : null}
                </View>
                <Text
                  className={`w-full text-center text-[10px] font-medium ${
                    focused ? "text-primary" : "text-muted-foreground"
                  }`}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}
