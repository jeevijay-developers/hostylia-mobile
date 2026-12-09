import { Redirect } from "expo-router";
import { Typography } from "heroui-native";
import { Hourglass, LogOut, RefreshCw, ShieldCheck } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, Pressable, View } from "react-native";

import { Banner, MIN_TOUCH_TARGET, useNotify } from "@/design";
import { Button } from "@/design/Button";
import { AuthStatusScreen, AuthSteps } from "@/features/auth/components/AuthStatusScreen";
import { authRoutes, destinationForWorkspace, runPostLoginPipeline } from "@/features/auth/post-login";
import { useSignOut } from "@/features/auth/sign-out";
import { useWorkspace, useWorkspaceState } from "@/features/auth/use-workspace";
import { ShellError, ShellLoading } from "@/features/shell/RoleShellGate";
import { SUPPORT_EMAIL } from "@/lib/legal";

/**
 * Signed in, but no role, guardian link or student link resolved (V6).
 * Copy mirrors web src/routes/access-pending.tsx; mobile cannot infer
 * student-vs-parent (that needs the service role), so both paths are shown.
 * D-TAKEOVER (B24): when `post-login-link` reports an OPEN guardian-link
 * review for this user, a banner says the hostel is reviewing the sign-in
 * (Refresh picks up the admin's RELINK).
 *
 * Guarded (UX only; RLS is the boundary): signed out → login; a resolved
 * workspace (a pending run that finished late, a deep link, stale history)
 * → that workspace's home; still resolving → loading; failed → Retry.
 */
export default function AccessPendingScreen() {
  const { t } = useTranslation();
  const notify = useNotify();
  const signOut = useSignOut();
  // Starts the pipeline on a cold deep link straight to this screen.
  const { refresh } = useWorkspace();
  const state = useWorkspaceState();
  const [refreshing, setRefreshing] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [stillPending, setStillPending] = useState(false);
  const linkSkipped = state.status === "ready" && state.linkSkipped;
  const guardianReviewPending = state.status === "ready" && state.guardianReviewPending;

  async function onRefresh() {
    setRefreshing(true);
    setStillPending(false);
    try {
      const result = await runPostLoginPipeline({ force: true });
      // A resolved workspace or a lost session is published to the store, and
      // the guard below redirects; only a still-unlinked account stays here.
      if (!result.workspace && result.href !== authRoutes.login) setStillPending(true);
    } catch {
      setStillPending(true);
    } finally {
      setRefreshing(false);
    }
  }

  if (state.status === "signed_out") return <Redirect href={authRoutes.login} />;
  if (state.status === "ready" && state.active) {
    return <Redirect href={destinationForWorkspace(state.active)} />;
  }
  // While Refresh runs (state "resolving"), keep this page and its button spinner.
  if (state.status === "error" && !refreshing) return <ShellError onRetry={() => void refresh()} />;
  if ((state.status === "idle" || state.status === "resolving") && !refreshing) return <ShellLoading />;

  const studentSteps = [
    t("auth.accessPending.studentStep1"),
    t("auth.accessPending.studentStep2"),
    t("auth.accessPending.studentStep3"),
  ];
  const parentSteps = [
    t("auth.accessPending.parentStep1"),
    t("auth.accessPending.parentStep2"),
    t("auth.accessPending.parentStep3"),
  ];

  return (
    <AuthStatusScreen
      icon={Hourglass}
      title={t("auth.accessPending.title")}
      subtitle={t("auth.accessPending.subtitle")}
    >
      <View className="gap-5">
        {guardianReviewPending ? (
          <Banner
            tone="info"
            icon={ShieldCheck}
            title={t("auth.accessPending.reviewTitle")}
            description={t("auth.accessPending.reviewBody")}
          />
        ) : null}
        <View className="gap-3">
          <Typography type="body-sm" className="font-semibold">
            {t("auth.accessPending.studentHeading")}
          </Typography>
          <AuthSteps steps={studentSteps} />
        </View>
        <View className="gap-3">
          <Typography type="body-sm" className="font-semibold">
            {t("auth.accessPending.parentHeading")}
          </Typography>
          <AuthSteps steps={parentSteps} />
        </View>

        {linkSkipped ? (
          <Typography type="body-xs" color="muted" className="text-center">
            {t("auth.accessPending.webLinkHint")}
          </Typography>
        ) : null}
        {stillPending ? (
          <Typography type="body-xs" color="muted" className="text-center" accessibilityRole="alert">
            {t("auth.accessPending.stillPending")}
          </Typography>
        ) : null}

        <View className="gap-3">
          <Button
            label={t("auth.accessPending.refresh")}
            icon={RefreshCw}
            variant="primary"
            isFullWidth
            className="rounded-full"
            isLoading={refreshing}
            isDisabled={signingOut}
            onPress={() => void onRefresh()}
          />
          <Button
            label={t("common.signOut")}
            icon={LogOut}
            variant="outline"
            isFullWidth
            className="rounded-full"
            isLoading={signingOut}
            isDisabled={refreshing}
            onPress={() => {
              setSigningOut(true);
              void signOut().finally(() => setSigningOut(false));
            }}
          />
        </View>

        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t("auth.accessPending.needHelp", { email: SUPPORT_EMAIL })}
          hitSlop={8}
          style={{ minHeight: MIN_TOUCH_TARGET }}
          onPress={() =>
            void Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() =>
              notify.error(t("auth.accessPending.mailFailed", { email: SUPPORT_EMAIL })),
            )
          }
          className="items-center justify-center py-2"
        >
          <Typography type="body-xs" color="muted">
            {t("auth.accessPending.needHelp", { email: SUPPORT_EMAIL })}
          </Typography>
        </Pressable>
      </View>
    </AuthStatusScreen>
  );
}
