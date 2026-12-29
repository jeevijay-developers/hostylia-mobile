/**
 * Student tabs (V2-PLAN §4): Home · Fees · Gate Pass · Mess · Complaints.
 *
 * 2026-12 Liquid Glass redesign: a floating glass capsule (`GlassTabBar`)
 * with Gate Pass as the raised centre action, on both platforms (real
 * Liquid Glass on iOS 26+, the frosted recipe elsewhere).
 *
 * - Each tab is a folder with its own Stack (`home/_layout.tsx`, …), so the
 *   tabs navigator shows no header of its own.
 * - Module flags come from the workspace snapshot resolved BEFORE this mounts
 *   (RoleShellGate). A module switched off for the student has `href: null`
 *   and no item in the bar; the set never changes while mounted. The
 *   navigator is keyed by the workspace, so a workspace switch starts from
 *   fresh tab stacks.
 * - `FloatingTabBarInsetContext` lets `Screen` pad tab roots by the bar.
 */
import { Tabs } from "expo-router";
import { House, MessageSquareText, Utensils, Wallet } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { FloatingTabBarInsetContext, QrGlyph } from "@/design";
import { GlassTabBar, useFloatingTabBarInset, type GlassTabItem } from "@/features/shell/GlassTabBar";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { useStudentTabBadges } from "@/features/shell/tabs";
import { useComplaintsRealtime } from "@/features/complaints/queries";
import { useGatePassesRealtime } from "@/features/gate-pass/queries";
import { useNoticesRealtime } from "@/features/notices/queries";
import { useNotificationsRealtime } from "@/lib/notifications";
import { useActiveStudentId, useStudentSelf } from "@/lib/student-queries";

export default function StudentTabsLayout() {
  const { t } = useTranslation();
  const shell = useShellWorkspace();
  const badges = useStudentTabBadges();
  const barInset = useFloatingTabBarInset();
  // One realtime channel for the header bells of every tab.
  useNotificationsRealtime();

  const can = shell.permissions.can;
  const showFees = can("finance_view");
  const showGatePass = can("gate_passes_view");
  const showMess = can("mess_view");
  const showComplaints = can("complaints_view");
  // One gate-pass channel for the Gate Pass tab, the pass detail and the Home card.
  const studentId = useActiveStudentId();
  useGatePassesRealtime(showGatePass ? studentId : null);
  // One complaints channel for the tab, the detail and the tab badge.
  useComplaintsRealtime(showComplaints ? studentId : null);
  // One notices channel for the Home notice board, the Notices list and the detail.
  const propertyId = useStudentSelf().data?.property_id ?? null;
  useNoticesRealtime(can("notices_view") ? propertyId : null);

  const items: GlassTabItem[] = [
    { name: "home", label: t("student.home"), icon: House },
    ...(showFees ? [{ name: "fees", label: t("student.fees"), icon: Wallet }] : []),
    ...(showGatePass ? [{ name: "gate-pass", label: t("student.gatePass"), icon: QrGlyph, isCenter: true }] : []),
    ...(showMess ? [{ name: "mess", label: t("student.mess"), icon: Utensils }] : []),
    ...(showComplaints ? [{ name: "complaints", label: t("student.complaints"), icon: MessageSquareText }] : []),
  ];

  return (
    <FloatingTabBarInsetContext.Provider value={barInset}>
      <Tabs
        key={shell.key}
        backBehavior="history"
        tabBar={(props) => <GlassTabBar {...props} items={items} />}
        screenOptions={{
          headerShown: false,
          // A short cross-fade between tabs; nothing moves.
          animation: "fade",
          sceneStyle: { backgroundColor: "transparent" },
        }}
      >
        <Tabs.Screen name="home" options={{ title: t("student.home") }} />
        <Tabs.Screen
          name="fees"
          options={{ title: t("student.fees"), href: showFees ? undefined : null, tabBarBadge: badges.fees }}
        />
        <Tabs.Screen
          name="gate-pass"
          options={{ title: t("student.gatePass"), href: showGatePass ? undefined : null }}
        />
        <Tabs.Screen name="mess" options={{ title: t("student.mess"), href: showMess ? undefined : null }} />
        <Tabs.Screen
          name="complaints"
          options={{
            title: t("student.complaints"),
            href: showComplaints ? undefined : null,
            tabBarBadge: badges.complaints,
          }}
        />
      </Tabs>
    </FloatingTabBarInsetContext.Provider>
  );
}
