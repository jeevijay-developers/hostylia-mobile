/**
 * Parent tab shell — matches web BOTTOM_NAV.PARENT (latest):
 * Home · Attendance · Gate Pass · Payments · Complaints
 * Messages stays a header screen (web dropped it from the tab bar).
 */
import { useState } from "react";
import { Pressable, Alert, View } from "react-native";
import { Tabs, useRouter } from "expo-router";
import {
  CalendarCheck,
  Home,
  MessageSquare,
  MessageSquareWarning,
  Receipt,
  Ticket,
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
            fontSize: 10,
            fontWeight: "500",
          },
          headerRight: () => (
            <View className="mr-4 flex-row items-center gap-1">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("parent.nav.messages")}
                className="h-8 w-8 items-center justify-center rounded-full bg-default"
                onPress={() => router.push("/(parent)/messages")}
              >
                <MessageSquare size={18} color={colors.mutedForeground} strokeWidth={1.8} />
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("common.signOut")}
                className="h-8 w-8 items-center justify-center rounded-full bg-default"
                onPress={handleSignOut}
              >
                <LogOut size={18} color={colors.mutedForeground} strokeWidth={1.8} />
              </Pressable>
            </View>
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
            tabBarIcon: ({ focused }) => TabIcon(Ticket, focused),
          }}
        />
        <Tabs.Screen
          name="payments"
          options={{
            title: t("parent.nav.payments"),
            tabBarIcon: ({ focused }) => TabIcon(Receipt, focused),
          }}
        />
        <Tabs.Screen
          name="complaints"
          options={{
            title: t("parent.nav.complaints"),
            tabBarIcon: ({ focused }) => TabIcon(MessageSquareWarning, focused),
          }}
        />
        <Tabs.Screen
          name="messages"
          options={{
            href: null,
            title: t("parent.nav.messages"),
          }}
        />
      </Tabs>
    </ParentContextProvider>
  );
}
