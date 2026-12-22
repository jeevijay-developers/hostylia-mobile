/**
 * Plan-end reminder (web PlanExpiryBanner): shown when the tenant's
 * subscription is inside the 7-day "ending soon" window or has ended. There
 * is no self-serve renewal (Hostylia changes plans). Billing hands off to the
 * web (settings → billing tab: subscription details exist only there);
 * Contact support opens the app's own support tickets (the same tickets as
 * web /admin/support), so the admin never leaves the app to raise a ticket.
 *
 * Dismissal lasts for the app session and is tied to the period end and the
 * reminder state (web: sessionStorage), so a new period or a later state
 * (ends today → ended) shows again. Status = colour + icon (Clock / alert).
 */
import { useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { CircleAlert, Clock, LifeBuoy, X } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import { cx, haptics, Text, useNotify } from "@/design";
import { formatInProperty } from "@/lib/property-time";
import { APP_LOCALE } from "@/lib/format";
import { adminStack } from "@/lib/routes";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { toneSpecs } from "@/theme/status";
import { useThemeColors, useToneColors } from "@/theme/use-theme-colors";

import { planDismissKey, planExpiryMessageKey, type PlanExpiry } from "../model";

/** Session-only (module memory): cleared when the app process ends, like web sessionStorage. */
const dismissed = new Set<string>();

export function PlanExpiryBanner({ expiry }: { expiry: PlanExpiry }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const router = useRouter();
  const key = planDismissKey(expiry);
  const [isDismissed, setDismissed] = useState(() => dismissed.has(key));
  const isEnded = expiry.indicator === "ENDED";
  const tone = isEnded ? "danger" : "warning";
  const spec = toneSpecs[tone];
  const toneColors = useToneColors(tone);
  const colors = useThemeColors();

  if (isDismissed || dismissed.has(key)) return null;

  // Web formats the end on the IST calendar (formatIstDate).
  const date = formatInProperty(
    expiry.endDate,
    "Asia/Kolkata",
    { day: "numeric", month: "short", year: "numeric" },
    APP_LOCALE,
  );
  const message = t(planExpiryMessageKey(expiry), { date, count: expiry.days });
  const hint = t(isEnded ? "adminDashboard.plan.endedHint" : "adminDashboard.plan.soonHint");
  const StatusIcon = isEnded ? CircleAlert : Clock;

  const openWeb = (path: string) => {
    void WebBrowser.openBrowserAsync(`${WEB_APP_ORIGIN}${path}`).catch(() => notify.error(t("adminDashboard.webFailed")));
  };
  const dismiss = () => {
    haptics.selection();
    dismissed.add(key);
    setDismissed(true);
  };

  return (
    <View
      className={cx("rounded-2xl border px-4 py-3", spec.className.bg, spec.className.border)}
      style={{ borderCurve: "continuous" }}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <View className="flex-row items-start gap-3">
        <View className="pt-0.5" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <StatusIcon size={20} color={toneColors.fg} strokeWidth={2.1} />
        </View>
        <View className="min-w-0 flex-1 gap-0.5" accessible accessibilityLabel={`${message} ${hint}`}>
          <Text variant="subhead" className={cx("font-semibold", spec.className.text)}>
            {message}
          </Text>
          <Text variant="footnote" color="muted">
            {hint}
          </Text>
        </View>
        <Pressable
          onPress={dismiss}
          accessibilityRole="button"
          accessibilityLabel={t("adminDashboard.plan.dismiss")}
          hitSlop={8}
          className="-mr-2 -mt-1 items-center justify-center rounded-full active:opacity-60"
          style={{ width: 44, height: 44 }}
        >
          <X size={18} color={colors.mutedForeground} strokeWidth={2.2} />
        </Pressable>
      </View>
      <View className="mt-1 flex-row flex-wrap items-center justify-end gap-x-2">
        <Pressable
          onPress={() => openWeb("/admin/settings?tab=billing")}
          accessibilityRole="link"
          accessibilityLabel={t("adminDashboard.plan.billing")}
          accessibilityHint={t("adminDashboard.opensWeb")}
          className="justify-center rounded-lg px-2 active:opacity-60"
          style={{ minHeight: 44 }}
        >
          <Text variant="subhead" color="muted" className="font-medium">
            {t("adminDashboard.plan.billing")}
          </Text>
        </Pressable>
        <Pressable
          onPress={() => router.push(adminStack.support)}
          accessibilityRole="button"
          accessibilityLabel={t("adminDashboard.plan.support")}
          className="flex-row items-center gap-1.5 rounded-lg px-2 active:opacity-60"
          style={{ minHeight: 44 }}
        >
          <LifeBuoy size={16} color={colors.primary} strokeWidth={2.2} />
          <Text variant="subhead" color="primary" className="font-semibold">
            {t("adminDashboard.plan.support")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}
