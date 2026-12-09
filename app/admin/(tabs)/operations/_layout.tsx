/**
 * Admin Operations tab Stack (V2-PLAN §4 "Admin Operations tab", V4). The hub
 * root has a fixed segmented control above the mounted module, so it uses the
 * opaque inline header (avatar · Operations · pill · bell). The hub's segments
 * (Brief, Complaints, Gate, Attendance, Mess, Visitors) live in the root; one
 * complaint, one gate pass, one notice, the notice composer and the Brief
 * quick links (Notices, Reports, Activity, Staff, Vacancy, Properties,
 * Property overview, Support, one support ticket) push inside the tab.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAdminTabRootOptions, useInlineScreenOptions } from "@/features/shell/header";

export const unstable_settings = { initialRouteName: "index" };

export default function AdminOperationsStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useAdminTabRootOptions(t("shell.admin.operations"), "inline");
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={root} />
      <Stack.Screen name="complaint-detail" options={{ title: t("staffComplaints.detail.title") }} />
      <Stack.Screen name="gate-pass" options={{ title: t("staffGate.detail.title") }} />
      <Stack.Screen name="notices" options={{ title: t("staffNotices.title") }} />
      <Stack.Screen name="notice-detail" options={{ title: t("staffNotices.detail.title") }} />
      <Stack.Screen name="notice-compose" options={{ title: t("staffNotices.compose.title") }} />
      <Stack.Screen name="reports" options={{ title: t("warden.reports.title") }} />
      <Stack.Screen name="activity" options={{ title: t("warden.activity.title") }} />
      <Stack.Screen name="staff" options={{ title: t("staffRoster.title") }} />
      <Stack.Screen name="vacancy" options={{ title: t("staffVacancy.title") }} />
      <Stack.Screen name="room" options={{ title: t("roomDetail.title") }} />
      <Stack.Screen name="property" options={{ title: t("propertyOverview.title") }} />
      <Stack.Screen name="properties" options={{ title: t("adminProperties.title") }} />
      <Stack.Screen name="support" options={{ title: t("support.title") }} />
      <Stack.Screen name="support-ticket" options={{ title: t("support.ticket.title") }} />
    </Stack>
  );
}
