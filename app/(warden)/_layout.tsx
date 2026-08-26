import { View } from "react-native";
import { Tabs, useSegments } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { WardenHomeHeader } from "@/components/warden/WardenHomeHeader";
import { WardenTabBar } from "@/components/warden/WardenTabBar";

const MAIN_TABS = new Set(["brief", "students", "attendance", "complaints", "gate"]);

/**
 * Warden shell — global header on main tabs + custom raised Attendance center action.
 * Supporting screens (profile, mess, notices, …) are hidden from the tab bar.
 */
export default function WardenLayout() {
  const insets = useSafeAreaInsets();
  const segment = useSegments().at(-1) ?? "";
  const showHeader = MAIN_TABS.has(segment);

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      {showHeader ? <WardenHomeHeader /> : null}
      <Tabs
        tabBar={(props) => <WardenTabBar {...props} />}
        screenOptions={{
          headerShown: false,
        }}
      >
        <Tabs.Screen name="brief" options={{ title: "Brief" }} />
        <Tabs.Screen name="students" options={{ title: "Students" }} />
        <Tabs.Screen name="attendance" options={{ title: "Attendance" }} />
        <Tabs.Screen name="complaints" options={{ title: "Complaints" }} />
        <Tabs.Screen name="gate" options={{ title: "Gate" }} />
        <Tabs.Screen name="student-detail" options={{ href: null, title: "Student" }} />
        <Tabs.Screen name="profile" options={{ href: null, title: "Profile" }} />
        <Tabs.Screen name="profile-edit" options={{ href: null, title: "Edit Profile" }} />
        <Tabs.Screen name="change-password" options={{ href: null, title: "Change Password" }} />
        <Tabs.Screen name="mess" options={{ href: null, title: "Mess" }} />
        <Tabs.Screen name="notices" options={{ href: null, title: "Notices" }} />
        <Tabs.Screen name="activity" options={{ href: null, title: "Activity" }} />
        <Tabs.Screen name="reports" options={{ href: null, title: "Reports" }} />
      </Tabs>
    </View>
  );
}
