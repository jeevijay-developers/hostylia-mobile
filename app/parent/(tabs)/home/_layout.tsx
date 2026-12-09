/**
 * Parent Home tab Stack: native large-title header (avatar · Home · bell).
 * Complaints (a Home quick action on mobile: list, new, detail, help),
 * Notices (list + detail) and Leave (B15, list + detail) push inside the tab.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  useInlineScreenOptions,
  useParentTabRootOptions,
  useScrollEdgeScreenOptions,
} from "@/features/shell/header";

export const unstable_settings = { initialRouteName: "index" };

export default function ParentHomeStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useParentTabRootOptions(t("parent.nav.home"));
  const scrollEdge = useScrollEdgeScreenOptions();
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={root} />
      <Stack.Screen
        name="complaints"
        options={{ ...scrollEdge, title: t("parent.nav.complaints") }}
      />
      <Stack.Screen name="complaint-new" options={{ ...scrollEdge, title: t("parentComplaints.form.title") }} />
      <Stack.Screen name="complaint-detail" options={{ ...scrollEdge, title: t("complaints.detail.title") }} />
      <Stack.Screen name="complaint-help" options={{ ...scrollEdge, title: t("complaints.helpCta") }} />
      <Stack.Screen name="notices" options={{ ...scrollEdge, title: t("parentNotices.title") }} />
      <Stack.Screen name="notice-detail" options={{ ...scrollEdge, title: t("parentNotices.detailTitle") }} />
      <Stack.Screen name="leave" options={{ ...scrollEdge, title: t("parentLeave.title") }} />
      <Stack.Screen name="leave-detail" options={{ ...scrollEdge, title: t("parentLeave.detail.title") }} />
    </Stack>
  );
}
