/**
 * Parent Gate Pass tab Stack: large-title header (avatar · Gate Pass · bell)
 * on the list; one pass of the selected child pushes inside the tab
 * (`/parent/gate-pass/detail?id=`), so the tab bar stays.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  useInlineScreenOptions,
  useParentTabRootOptions,
  useScrollEdgeScreenOptions,
} from "@/features/shell/header";

/** A notification straight to a pass still gets the list underneath (Back). */
export const unstable_settings = { initialRouteName: "index" };

export default function ParentGatePassStack() {
  const { t } = useTranslation();
  const pushed = useInlineScreenOptions();
  const root = useParentTabRootOptions(t("parent.nav.gatePass"));
  const scrollEdge = useScrollEdgeScreenOptions();
  return (
    <Stack screenOptions={pushed}>
      <Stack.Screen name="index" options={root} />
      <Stack.Screen name="detail" options={{ ...scrollEdge, title: t("gatePass.detail.title") }} />
    </Stack>
  );
}
