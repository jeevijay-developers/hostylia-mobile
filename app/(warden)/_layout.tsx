import { Tabs, useRouter } from "expo-router";
import {
  CalendarCheck,
  ClipboardList,
  DoorOpen,
  MessageSquareWarning,
  Users,
} from "lucide-react-native";
import { Alert, Pressable } from "react-native";

import { BrandLockup } from "@/components/BrandLockup";
import { supabase } from "@/lib/supabase";
import { colors } from "@/theme/colors";

const TAB_ICON_SIZE = 22;

function TabIcon(
  Icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>,
  focused: boolean,
) {
  return (
    <Icon
      size={TAB_ICON_SIZE}
      color={focused ? colors.primary : colors.mutedForeground}
      strokeWidth={focused ? 2.2 : 1.8}
    />
  );
}

function SignOutButton() {
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Sign out"
      className="mr-4 px-2 py-1"
      onPress={() =>
        Alert.alert("Sign out", "Are you sure you want to sign out?", [
          { text: "Cancel", style: "cancel" },
          {
            text: "Sign out",
            style: "destructive",
            onPress: async () => {
              await supabase.auth.signOut();
              router.replace("/login");
            },
          },
        ])
      }
    >
    </Pressable>
  );
}

export default function WardenLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.card },
        headerShadowVisible: false,
        headerTintColor: colors.foreground,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 60,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: "500",
        },
        headerTitle: () => <BrandLockup variant="lockup" height={24} isDecorative />,
        headerRight: () => <SignOutButton />,
      }}
    >
      <Tabs.Screen
        name="brief"
        options={{
          title: "Brief",
          tabBarIcon: ({ focused }) => TabIcon(ClipboardList, focused),
        }}
      />
      <Tabs.Screen
        name="students"
        options={{
          title: "Students",
          tabBarIcon: ({ focused }) => TabIcon(Users, focused),
        }}
      />
      <Tabs.Screen
        name="attendance"
        options={{
          title: "Attendance",
          tabBarIcon: ({ focused }) => TabIcon(CalendarCheck, focused),
        }}
      />
      <Tabs.Screen
        name="complaints"
        options={{
          title: "Complaints",
          tabBarIcon: ({ focused }) => TabIcon(MessageSquareWarning, focused),
        }}
      />
      <Tabs.Screen
        name="gate"
        options={{
          title: "Gate",
          tabBarIcon: ({ focused }) => TabIcon(DoorOpen, focused),
        }}
      />
      {/* Hidden screens — reachable via router.push but not in tab bar */}
      <Tabs.Screen name="student-detail" options={{ href: null, title: "Student" }} />
    </Tabs>
  );
}
