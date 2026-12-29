import { Redirect } from "expo-router";
import { Typography } from "heroui-native";
import { Hourglass, LogOut, RefreshCw, Share2, ShieldCheck } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { AppState, Linking, Pressable, Share, View } from "react-native";

import { Banner, MIN_TOUCH_TARGET, SegmentedControl, useNotify } from "@/design";
import { Button } from "@/design/Button";
import { AuthStatusScreen, AuthSteps } from "@/features/auth/components/AuthStatusScreen";
import { authRoutes, destinationForWorkspace, runPostLoginPipeline } from "@/features/auth/post-login";
import { useSignOut } from "@/features/auth/sign-out";
import { useWorkspace, useWorkspaceState } from "@/features/auth/use-workspace";
import { formatIndianMobile } from "@/features/profile/model";
import { ShellError, ShellLoading } from "@/features/shell/RoleShellGate";
import { SUPPORT_EMAIL } from "@/lib/legal";
import { supabase } from "@/lib/supabase";

type Who = "student" | "parent" | "staff";

/** Automatic re-checks (app back in the foreground) run at most this often. */
const AUTO_CHECK_GAP_MS = 15_000;

/**
 * Signed in, but no role, guardian link or student link resolved (V6).
 * Mobile cannot infer student-vs-parent (that needs the service role), so the
 * user picks who they are and sees only those steps. The phone / email they
 * signed in with is shown with a Share button, because that is what the hostel
 * needs to link the account. Coming back to the app re-checks by itself.
 * D-TAKEOVER (B24): when `post-login-link` reports an OPEN guardian-link
 * review for this user, a banner says the hostel is reviewing the sign-in
 * (Check again picks up the admin's RELINK).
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
  const [who, setWho] = useState<Who>("student");
  const [contact, setContact] = useState<string | null>(null);
  const checkingRef = useRef(false);
  const lastCheckRef = useRef(0);
  const linkSkipped = state.status === "ready" && state.linkSkipped;
  const guardianReviewPending = state.status === "ready" && state.guardianReviewPending;

  useEffect(() => {
    let isMounted = true;
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        const user = data.session?.user;
        if (isMounted && user) setContact(formatIndianMobile(user.phone) ?? user.email ?? null);
      })
      .catch(() => undefined);
    return () => {
      isMounted = false;
    };
  }, []);

  /** `isSilent`: an automatic check, which says nothing when still pending. */
  async function check(isSilent: boolean) {
    if (checkingRef.current || signingOut) return;
    checkingRef.current = true;
    lastCheckRef.current = Date.now();
    setRefreshing(true);
    let isStillPending = false;
    try {
      const result = await runPostLoginPipeline({ force: true });
      // A resolved workspace or a lost session is published to the store, and
      // the guard below redirects; only a still-unlinked account stays here.
      isStillPending = !result.workspace && result.href !== authRoutes.login;
    } catch {
      isStillPending = true;
    } finally {
      checkingRef.current = false;
      setRefreshing(false);
    }
    if (isStillPending && !isSilent) notify.info(t("auth.accessPending.stillPending"));
  }

  const checkRef = useRef(check);
  useEffect(() => {
    checkRef.current = check;
  });
  useEffect(() => {
    lastCheckRef.current = Date.now();
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active" && Date.now() - lastCheckRef.current >= AUTO_CHECK_GAP_MS) void checkRef.current(true);
    });
    return () => sub.remove();
  }, []);

  if (state.status === "signed_out") return <Redirect href={authRoutes.login} />;
  if (state.status === "ready" && state.active) {
    return <Redirect href={destinationForWorkspace(state.active)} />;
  }
  // While Refresh runs (state "resolving"), keep this page and its button spinner.
  if (state.status === "error" && !refreshing) return <ShellError onRetry={() => void refresh()} />;
  if ((state.status === "idle" || state.status === "resolving") && !refreshing) return <ShellLoading />;

  const steps: Record<Who, string[]> = {
    student: [
      t("auth.accessPending.studentStep1"),
      t("auth.accessPending.studentStep2"),
      t("auth.accessPending.studentStep3"),
    ],
    parent: [
      t("auth.accessPending.parentStep1"),
      t("auth.accessPending.parentStep2"),
      t("auth.accessPending.parentStep3"),
    ],
    staff: [
      t("auth.accessPending.staffStep1"),
      t("auth.accessPending.staffStep2"),
      t("auth.accessPending.staffStep3"),
    ],
  };

  function onShare(value: string) {
    const message =
      who === "parent"
        ? t("auth.accessPending.shareMessageParent", { contact: value })
        : who === "staff"
          ? t("auth.accessPending.shareMessageStaff", { contact: value })
          : t("auth.accessPending.shareMessageStudent", { contact: value });
    void Share.share({ message }).catch(() =>
      notify.error(t("auth.accessPending.shareFailed", { contact: value })),
    );
  }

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
        {contact ? (
          <View className="flex-row items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3">
            <View className="min-w-0 flex-1">
              <Typography type="body-xs" color="muted">
                {t("auth.accessPending.signedInAs")}
              </Typography>
              <Typography type="body-sm" className="font-semibold" selectable>
                {contact}
              </Typography>
            </View>
            <Button
              label={t("auth.accessPending.share")}
              accessibilityLabel={t("auth.accessPending.shareLabel")}
              icon={Share2}
              variant="secondary"
              size="sm"
              onPress={() => onShare(contact)}
            />
          </View>
        ) : null}

        <SegmentedControl
          options={[
            { value: "student", label: t("auth.accessPending.student") },
            { value: "parent", label: t("auth.accessPending.parent") },
            { value: "staff", label: t("auth.accessPending.staff") },
          ]}
          value={who}
          onChange={setWho}
          accessibilityLabel={t("auth.accessPending.whoLabel")}
        />
        <AuthSteps steps={steps[who]} />

        {linkSkipped ? (
          <Typography type="body-xs" color="muted" className="text-center">
            {t("auth.accessPending.webLinkHint")}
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
            onPress={() => void check(false)}
          />
          <Button
            label={t("auth.accessPending.useOther")}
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
