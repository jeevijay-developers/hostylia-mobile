/**
 * Admin Approvals tab Stack. The hub root has a fixed segmented control
 * (KYC · Refunds · Leave) above the active queue, so it uses the opaque
 * inline header (avatar · Approvals · property pill · bell), like the
 * Operations hub. One refund pushes inside the tab (`refund-detail?id=`).
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAdminTabRootOptions, useInlineScreenOptions } from "@/features/shell/header";

export const unstable_settings = { initialRouteName: "index" };

export default function AdminApprovalsStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useAdminTabRootOptions(t("shell.admin.approvals"), "inline");
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={root} />
      <Stack.Screen name="refund-detail" options={{ title: t("refundsAdmin.detail.title") }} />
    </Stack>
  );
}
