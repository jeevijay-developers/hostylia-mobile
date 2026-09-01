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
const CENTER_ICON_SIZE = 26;
const CENTER_FAB_SIZE = 56;
const TAB_FLEX = 1;
const BAR_BORDER_RADIUS = 32;
const CENTER_ROUTE = "attendance";

const TAB_META: Record<
  string,
  {
    labelKey: string;
    Icon: React.ComponentType<{
      size: number;
      color: string;
      strokeWidth?: number;
    }>;
  }
> = {
  brief: { labelKey: "warden.brief", Icon: ClipboardList },
  students: { labelKey: "warden.students", Icon: Users },
  attendance: { labelKey: "warden.attendance", Icon: CalendarCheck },
  complaints: { labelKey: "warden.complaints", Icon: MessageSquareWarning },
  gate: { labelKey: "warden.gate", Icon: DoorOpen },
};

const PRIMARY_ORDER = ["brief", "students", "attendance", "complaints", "gate"];

/** Floating rounded tab bar with raised Attendance center action. */
export function WardenTabBar({
  state,
  descriptors,
  navigation,
}: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();
  const { t } = useTranslation();

  const routes = PRIMARY_ORDER.map((name) =>
    state.routes.find((r) => r.name === name),
  ).filter(Boolean) as typeof state.routes;

  const centerRoute = routes.find((route) => route.name === CENTER_ROUTE);
  const centerIndex = centerRoute
    ? state.routes.findIndex((r) => r.key === centerRoute.key)
    : -1;
  const centerFocused = centerIndex === state.index;
  const centerMeta = centerRoute ? TAB_META[centerRoute.name] : null;
  const centerLabel = centerMeta ? t(centerMeta.labelKey) : "";
  const centerOptions = centerRoute ? descriptors[centerRoute.key].options : null;

  const onCenterPress = () => {
    if (!centerRoute) return;
    const event = navigation.emit({
      type: "tabPress",
      target: centerRoute.key,
      canPreventDefault: true,
    });
    if (!centerFocused && !event.defaultPrevented) {
      navigation.navigate(centerRoute.name, centerRoute.params);
    }
  };

  const onCenterLongPress = () => {
    if (!centerRoute) return;
    navigation.emit({ type: "tabLongPress", target: centerRoute.key });
  };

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
      <View style={{ position: "relative", overflow: "visible" }}>
        <View
          accessibilityRole="tablist"
          className="overflow-hidden border border-border bg-card"
          style={{ borderRadius: BAR_BORDER_RADIUS }}
        >
          <View
            className="relative flex-row items-stretch"
            style={{ height: 72, paddingBottom: 4 }}
          >
            {routes.map((route) => {
              const meta = TAB_META[route.name];
              if (!meta) return null;

              const index = state.routes.findIndex((r) => r.key === route.key);
              const focused = state.index === index;
              const { options } = descriptors[route.key];
              const label = t(meta.labelKey);
              const isCenter = route.name === CENTER_ROUTE;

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
                    className="items-center justify-center gap-1 px-0.5"
                    style={{ flex: TAB_FLEX, minHeight: 44 }}
                  >
                    {/* Spacer matches side-tab icon + gap so label baseline aligns. */}
                    <View style={{ width: ICON_SIZE, height: ICON_SIZE }} />
                    <Text
                      className={`text-center text-[10px] font-medium ${
                        focused ? "text-primary" : "text-muted-foreground"
                      }`}
                      numberOfLines={2}
                      adjustsFontSizeToFit
                      minimumFontScale={0.8}
                      style={{
                        width: "100%",
                        paddingHorizontal: 2,
                        lineHeight: 12,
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
                  <meta.Icon
                    size={ICON_SIZE}
                    color={tint}
                    strokeWidth={focused ? 2.2 : 1.8}
                  />
                  <Text
                    className={`w-full text-center text-[10px] font-medium ${
                      focused ? "text-primary" : "text-muted-foreground"
                    }`}
                    numberOfLines={2}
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

        {centerRoute && centerMeta ? (
          <Pressable
            accessibilityRole="tab"
            accessibilityState={{ selected: centerFocused }}
            accessibilityLabel={
              centerOptions?.tabBarAccessibilityLabel ?? centerLabel
            }
            onPress={onCenterPress}
            onLongPress={onCenterLongPress}
            className="absolute items-center justify-center rounded-full"
            style={{
              alignSelf: "center",
              top: -22,
              width: CENTER_FAB_SIZE,
              height: CENTER_FAB_SIZE,
              backgroundColor: colors.primary,
              borderWidth: 5,
              borderColor: colors.card,
              zIndex: 2,
            }}
            hitSlop={8}
          >
            <centerMeta.Icon
              size={CENTER_ICON_SIZE}
              color={colors.primaryForeground}
              strokeWidth={2.2}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}
