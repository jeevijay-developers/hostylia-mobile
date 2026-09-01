/**
 * Warden primary tabs. Secondary screens live on the parent Stack.
 */
import { View } from "react-native";
import { Tabs, useSegments } from "expo-router";

import { WardenHomeHeader } from "@/components/warden/WardenHomeHeader";
import { WardenTabBar } from "@/components/warden/WardenTabBar";

const MAIN_TABS = new Set([
  "brief",
  "students",
  "attendance",
  "complaints",
  "gate",
]);

export default function WardenTabsLayout() {
  const segment = useSegments().at(-1) ?? "";
  const showHeader = MAIN_TABS.has(segment);

  return (
    <View className="flex-1 bg-background">
      {showHeader ? <WardenHomeHeader /> : null}
      <Tabs
        tabBar={(props) => <WardenTabBar {...props} />}
        screenOptions={{
          headerShown: false,
          tabBarStyle: {
            position: "absolute",
            backgroundColor: "transparent",
            borderTopWidth: 0,
            elevation: 0,
          },
        }}
      >
        <Tabs.Screen name="brief" options={{ title: "Brief" }} />
        <Tabs.Screen name="students" options={{ title: "Students" }} />
        <Tabs.Screen name="attendance" options={{ title: "Attendance" }} />
        <Tabs.Screen name="complaints" options={{ title: "Complaints" }} />
        <Tabs.Screen name="gate" options={{ title: "Gate" }} />
      </Tabs>
    </View>
  );
}
