/**
 * Student primary tabs only. Secondary screens (profile, notices, …) live on the
 * parent Stack so router.back() returns to the previous screen.
 */
import { Tabs } from "expo-router";
import { useTranslation } from "react-i18next";

import { StudentTabBar } from "@/components/student/StudentTabBar";

export default function StudentTabsLayout() {
  const { t } = useTranslation();

  return (
    <Tabs
      tabBar={(props) => <StudentTabBar {...props} />}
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
      <Tabs.Screen name="home" options={{ title: t("student.home") }} />
      <Tabs.Screen name="fees" options={{ title: t("student.fees") }} />
      <Tabs.Screen name="gate-pass" options={{ title: t("student.gatePass") }} />
      <Tabs.Screen name="mess" options={{ title: t("student.mess") }} />
      <Tabs.Screen name="complaints" options={{ title: t("student.complaints") }} />
    </Tabs>
  );
}
