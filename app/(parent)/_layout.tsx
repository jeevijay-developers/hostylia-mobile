/**
 * Parent tab shell — 6 tabs matching the web parent bottom nav.
 * Home · Attendance · Gate Pass · Payments · Complaints · Messages
 */
import { useState } from "react";
import { Pressable, Text, View, Alert } from "react-native";
import { Tabs, useRouter } from "expo-router";
import {
  Bell,
  CalendarCheck,
  DoorOpen,
  Home,
  IndianRupee,
  MessageSquare,
  TriangleAlert,
  LogOut,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { BrandLockup } from "@/components/BrandLockup";
import { ParentChildContext, useLinkedChildren, type ParentChildCtx } from "@/lib/parent";
import { useResolvedRole } from "@/lib/user-role";
import { supabase } from "@/lib/supabase";
import { colors } from "@/theme/colors";

const TAB_ICON_SIZE = 20;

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

/**
 * Wraps all parent tabs so child-switcher context is available across screens.
 * Context update propagates without navigation; state lives here at the
 * layout level to survive tab switches.
 */
function ParentContextProvider({ children }: { children: React.ReactNode }) {
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const childrenQ = useLinkedChildren(userId);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const list = childrenQ.data ?? [];
  const current =
    list.find((c) => c.student_id === selectedId) ??
    list.find((c) => c.is_primary) ??
    list[0] ??
    null;

  const ctx: ParentChildCtx | null =
    current && userId
      ? { child: current, children: list, userId, setChildId: setSelectedId }
      : null;

  return (
    <ParentChildContext.Provider value={ctx}>
      {children}
    </ParentChildContext.Provider>
  );
}

export default function ParentLayout() {
  const { t } = useTranslation();
  const router = useRouter();

  async function handleSignOut() {
    Alert.alert(t("common.signOut"), t("common.signOutConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.signOut"),
        style: "destructive",
        onPress: async () => {
          await supabase.auth.signOut();
          router.replace("/login");
        },
      },
    ]);
  }

  return (
    <ParentContextProvider>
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
            fontSize: 9,
            fontWeight: "500",
          },
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("common.signOut")}
              className="mr-4 h-8 w-8 items-center justify-center rounded-full bg-muted"
              onPress={handleSignOut}
            >
              <LogOut size={18} color={colors.mutedForeground} strokeWidth={1.8} />
            </Pressable>
          ),
        }}
      >
        <Tabs.Screen
          name="index"
          options={{
            title: t("parent.nav.home"),
            tabBarIcon: ({ focused }) => TabIcon(Home, focused),
            headerTitle: () => <BrandLockup variant="lockup" height={24} isDecorative />,
          }}
        />
        <Tabs.Screen
          name="attendance"
          options={{
            title: t("parent.nav.attendance"),
            tabBarIcon: ({ focused }) => TabIcon(CalendarCheck, focused),
          }}
        />
        <Tabs.Screen
          name="gate-pass"
          options={{
            title: t("parent.nav.gatePass"),
            tabBarIcon: ({ focused }) => TabIcon(DoorOpen, focused),
          }}
        />
        <Tabs.Screen
          name="payments"
          options={{
            title: t("parent.nav.payments"),
            tabBarIcon: ({ focused }) => TabIcon(IndianRupee, focused),
          }}
        />
        <Tabs.Screen
          name="complaints"
          options={{
            title: t("parent.nav.complaints"),
            tabBarIcon: ({ focused }) => TabIcon(TriangleAlert, focused),
          }}
        />
        <Tabs.Screen
          name="messages"
          options={{
            title: t("parent.nav.messages"),
            tabBarIcon: ({ focused }) => TabIcon(MessageSquare, focused),
          }}
        />
      </Tabs>
    </ParentContextProvider>
  );
}
