import { Pressable, Text, View } from "react-native";
import type { BottomTabBarProps } from "expo-router/build/react-navigation/bottom-tabs/types";
import {
  CalendarCheck,
  ClipboardList,
  DoorOpen,
  MessageSquareWarning,
  Users,
} from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { useThemeColors } from "@/theme/use-theme-colors";

const ICON_SIZE = 20;
const CENTER_SIZE = 56;

const TAB_META: Record<
  string,
  {
    labelKey: string;
    Icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>;
  }
> = {
  brief: { labelKey: "warden.brief", Icon: ClipboardList },
  students: { labelKey: "warden.students", Icon: Users },
  attendance: { labelKey: "warden.attendance", Icon: CalendarCheck },
  complaints: { labelKey: "warden.complaints", Icon: MessageSquareWarning },
  gate: { labelKey: "warden.gate", Icon: DoorOpen },
};

const PRIMARY_ORDER = ["brief", "students", "attendance", "complaints", "gate"];

/** Mirrors web `BottomNav` — fixed bar, raised center Attendance FAB, gold primary in dark mode. */
export function WardenTabBar({ state, descriptors, navigation }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { t } = useTranslation();

  const routes = PRIMARY_ORDER.map((name) =>
    state.routes.find((r) => r.name === name),
  ).filter(Boolean) as typeof state.routes;

  return (
    <View
      accessibilityRole="tablist"
      className="border-t border-border/80 bg-card"
      style={{
        overflow: "visible",
        paddingBottom: Math.max(insets.bottom, 8),
        shadowColor: colors.foreground,
        shadowOpacity: 0.08,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: -4 },
        elevation: 8,
      }}
    >
      <View
        className="relative mx-auto h-16 max-w-md flex-row items-stretch"
        style={{ overflow: "visible" }}
      >
        {routes.map((route) => {
          const meta = TAB_META[route.name];
          if (!meta) return null;

          const index = state.routes.findIndex((r) => r.key === route.key);
          const focused = state.index === index;
          const { options } = descriptors[route.key];
          const label = t(meta.labelKey);
          const isCenter = route.name === "attendance";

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
                className="relative min-w-0 flex-1 items-center justify-center"
                style={{ overflow: "visible" }}
              >
                <Pressable
                  accessibilityRole="tab"
                  accessibilityState={{ selected: focused }}
                  accessibilityLabel={options.tabBarAccessibilityLabel ?? label}
                  onPress={onPress}
                  onLongPress={onLongPress}
                  className="absolute items-center justify-center rounded-full"
                  style={{
                    top: -24,
                    width: CENTER_SIZE,
                    height: CENTER_SIZE,
                    backgroundColor: colors.primary,
                    borderWidth: 6,
                    borderColor: colors.card,
                    shadowColor: colors.primary,
                    shadowOpacity: focused ? 0.4 : 0.3,
                    shadowRadius: focused ? 10 : 8,
                    shadowOffset: { width: 0, height: 4 },
                    elevation: 6,
                  }}
                  hitSlop={8}
                >
                  <meta.Icon size={24} color={colors.primaryForeground} strokeWidth={2.2} />
                </Pressable>
                <Text
                  className="absolute bottom-1.5 w-full text-center text-[10px] font-medium text-muted-foreground"
                  numberOfLines={1}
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
              className="min-h-11 min-w-0 flex-1 items-center justify-center gap-1 px-1"
              style={{ minWidth: 44 }}
            >
              <View className="relative">
                <meta.Icon size={ICON_SIZE} color={tint} strokeWidth={focused ? 2.2 : 1.8} />
                {focused ? (
                  <View
                    className="absolute -top-1 left-1/2 h-1 w-1 -translate-x-1/2 rounded-full"
                    style={{ backgroundColor: colors.primary, marginLeft: -2 }}
                  />
                ) : null}
              </View>
              <Text
                className={`w-full text-center text-[10px] font-medium ${
                  focused ? "text-primary" : "text-muted-foreground"
                }`}
                numberOfLines={1}
              >
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
