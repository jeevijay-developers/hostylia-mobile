/**
 * Notification priming sheet (`/push-priming`, root full-height form sheet,
 * presented by PushPrimingHost; V2-PLAN Phase 6). Explains what alerts bring
 * for the signed-in role BEFORE the OS dialog:
 *
 * - "Turn on notifications" shows the OS prompt (Android 13+ runtime
 *   permission, iOS alert / badge / sound), then registers the device.
 * - When the OS will not prompt any more (iOS after a refusal, Android after
 *   two), the primary action is "Open settings" instead.
 * - "Not now" (or swiping the sheet away) snoozes: the policy in
 *   src/features/push/priming.ts decides when, if ever, it comes back.
 * - `?trigger=gatePass|payment` tailors the headline to the moment that
 *   brought it up; `launch` (after sign-in) uses the role headline.
 * - The rows are the alerts this workspace really gets (its permissions,
 *   value.ts). The role headline is used only when it promises nothing that
 *   was filtered out; otherwise a neutral headline. A parent with several
 *   linked children in this hostel gets the plural headline.
 */
import { Redirect, useLocalSearchParams } from "expo-router";
import { BellRing, Settings } from "lucide-react-native";
import { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, Card, IconWell, Text, hasLiquidGlass, haptics, useNotify } from "@/design";
import { useWorkspaceState } from "@/features/auth/use-workspace";
import { useRootOverlay } from "@/features/shell/root-overlay";
import {
  askForPushPermission,
  canPromptForPush,
  isPushAllowed,
  openPushSettings,
  usePushPermission,
} from "@/features/push/permission";
import { pushValueItems } from "@/features/push/value";

type Trigger = "launch" | "gatePass" | "payment";

function toTrigger(value: string | string[] | undefined): Trigger {
  return value === "gatePass" || value === "payment" ? value : "launch";
}

export default function PushPrimingScreen() {
  const { t } = useTranslation();
  const overlay = useRootOverlay();
  const notify = useNotify();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{ trigger?: string }>();
  const trigger = toTrigger(params.trigger);
  const ws = useWorkspaceState();
  const active = ws.status === "ready" ? ws.active : null;
  const role = active?.role ?? null;
  const permission = usePushPermission();
  const [isAsking, setIsAsking] = useState(false);

  const canPrompt = permission ? canPromptForPush(permission) : true;
  const can = ws.status === "ready" ? ws.permissions.can : () => false;
  const items = pushValueItems(role, can);
  const isComplete = items.length > 0 && items.length === pushValueItems(role).length;
  const has = (key: string) => items.some((entry) => entry.key === key);
  const children =
    ws.status === "ready" && active
      ? new Set(
          ws.workspaces
            .filter((w) => w.role === "PARENT" && w.tenantId === active.tenantId && w.studentId)
            .map((w) => w.studentId),
        ).size
      : 0;

  /** Back to the shell; with nothing underneath (cold deep link) the role's home. */
  const close = overlay.exit;

  let title: string;
  let body: string;
  if (trigger === "gatePass") {
    title = t("push.priming.gatePass.title");
    body = t("push.priming.gatePass.body");
  } else if (trigger === "payment") {
    title = t("push.priming.payment.title");
    body = t("push.priming.payment.body");
  } else if (role === "PARENT" && has("childInOut")) {
    // Alerts come for every linked child (B1.2 fans out per child).
    title =
      children > 1
        ? t("push.priming.parent.titleChildren")
        : active?.studentName
          ? t("push.priming.parent.title", { name: active.studentName })
          : t("push.priming.parent.titleNoName");
    body = isComplete ? t("push.priming.parent.body") : t("push.priming.generic.body");
  } else if (role === "STUDENT" && has("passDecision")) {
    title = t("push.priming.student.title");
    body = isComplete ? t("push.priming.student.body") : t("push.priming.generic.body");
  } else if (role === "ACCOUNTANT" && has("refunds")) {
    title = t("push.priming.accountant.title");
    body = t("push.priming.accountant.body");
  } else if (role === "HOSTEL_ADMIN") {
    title = t("push.priming.admin.title");
    body = t("push.priming.admin.body");
  } else if (role === "WARDEN" && isComplete) {
    title = t("push.priming.staff.title");
    body = t("push.priming.staff.body");
  } else {
    title = t("push.priming.generic.title");
    body = t("push.priming.generic.body");
  }

  async function onTurnOn() {
    if (isAsking) return;
    if (!canPrompt) {
      await openPushSettings();
      close();
      return;
    }
    setIsAsking(true);
    try {
      const next = await askForPushPermission();
      if (isPushAllowed(next)) {
        haptics.success();
        notify.success(t("push.priming.onTitle"), t("push.priming.onBody"));
      } else {
        notify.info(t("push.priming.laterTitle"), t("push.priming.laterBody"));
      }
    } finally {
      setIsAsking(false);
      close();
    }
  }

  if (overlay.redirect) return <Redirect href={overlay.redirect} />;

  return (
    <View className={hasLiquidGlass ? "flex-1" : "flex-1 bg-background"}>
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-6 px-5 pt-8"
        contentContainerStyle={{ paddingBottom: 24 }}
        contentInsetAdjustmentBehavior="never"
        showsVerticalScrollIndicator={false}
      >
        <View className="items-center gap-4">
          <IconWell icon={BellRing} tone="brand" size={72} shape="circle" />
          <View className="gap-2">
            <Text variant="title1" className="text-center" accessibilityRole="header">
              {title}
            </Text>
            <Text variant="body" color="muted" className="text-center">
              {body}
            </Text>
          </View>
        </View>

        {items.length > 0 ? (
          <Card padded={false} accessibilityRole="list">
            {items.map((item, index) => (
              <Fragment key={item.key}>
                {index > 0 ? (
                  <View className="bg-separator" style={{ height: StyleSheet.hairlineWidth, marginLeft: 64 }} />
                ) : null}
                <View
                  className="flex-row items-start gap-3 px-4 py-3.5"
                  accessible
                  accessibilityLabel={`${t(item.titleKey)}. ${t(item.bodyKey)}`}
                >
                  <IconWell icon={item.icon} tone={item.tone} size={36} />
                  <View className="min-w-0 flex-1 gap-0.5">
                    <Text variant="headline">{t(item.titleKey)}</Text>
                    <Text variant="subhead" color="muted">
                      {t(item.bodyKey)}
                    </Text>
                  </View>
                </View>
              </Fragment>
            ))}
          </Card>
        ) : null}

        <Text variant="footnote" color="muted" className="px-2 text-center">
          {canPrompt ? t("push.priming.footer") : t("push.priming.blockedFooter")}
        </Text>
      </ScrollView>

      <View className="gap-2 px-5 pt-3" style={{ paddingBottom: insets.bottom + 16 }}>
        <Button
          label={canPrompt ? t("push.priming.turnOn") : t("push.priming.openSettings")}
          icon={canPrompt ? BellRing : Settings}
          size="lg"
          isFullWidth
          isLoading={isAsking}
          accessibilityHint={canPrompt ? t("push.priming.turnOnHint") : t("push.priming.openSettingsHint")}
          onPress={() => void onTurnOn()}
        />
        <Button
          label={t("push.priming.notNow")}
          variant="ghost"
          size="lg"
          isFullWidth
          isDisabled={isAsking}
          onPress={close}
        />
      </View>
    </View>
  );
}
