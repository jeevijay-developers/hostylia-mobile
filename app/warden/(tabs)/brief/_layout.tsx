/**
 * Brief tab Stack: native large-title header (avatar · Daily brief · bell).
 * The Brief quick links (Mess, Notices, Reports, Activity, Staff, Vacancy,
 * Messages) push inside the tab, and so do one notice, the notice composer and
 * one parent chat.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useInlineScreenOptions, useWardenTabRootOptions } from "@/features/shell/header";

export const unstable_settings = { initialRouteName: "index" };

export default function WardenBriefStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useWardenTabRootOptions(t("shell.dailyBrief"));
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={root} />
      <Stack.Screen name="mess" options={{ title: t("staffMess.title") }} />
      <Stack.Screen name="notices" options={{ title: t("staffNotices.title") }} />
      <Stack.Screen name="notice-detail" options={{ title: t("staffNotices.detail.title") }} />
      <Stack.Screen name="notice-compose" options={{ title: t("staffNotices.compose.title") }} />
      <Stack.Screen name="reports" options={{ title: t("warden.reports.title") }} />
      <Stack.Screen name="activity" options={{ title: t("warden.activity.title") }} />
      <Stack.Screen name="vacancy" options={{ title: t("staffVacancy.title") }} />
      <Stack.Screen name="room" options={{ title: t("roomDetail.title") }} />
      <Stack.Screen name="messages" options={{ title: t("staffMessages.title") }} />
      <Stack.Screen name="conversation" options={{ title: t("staffMessages.thread.title") }} />
    </Stack>
  );
}
