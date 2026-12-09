import { Redirect } from "expo-router";
import { ExternalLink, LogOut, MonitorSmartphone } from "lucide-react-native";
import * as WebBrowser from "expo-web-browser";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { useNotify } from "@/design";
import { Button } from "@/design/Button";
import { AuthStatusScreen } from "@/features/auth/components/AuthStatusScreen";
import { WorkspaceSwitcher } from "@/features/auth/components/WorkspaceSwitcher";
import { authRoutes, destinationForWorkspace } from "@/features/auth/post-login";
import { useSignOut } from "@/features/auth/sign-out";
import { useWorkspace, useWorkspaceState } from "@/features/auth/use-workspace";
import { ShellError, ShellLoading } from "@/features/shell/RoleShellGate";
import { WEB_APP_ORIGIN } from "@/lib/web-app";

/**
 * Super Admin (V1): the platform console stays on the web.
 *
 * Guarded (UX only; RLS is the boundary): any other resolved role goes to its
 * own home, a role-less account to access-pending, signed out to login, so
 * the Super Admin copy never shows to anyone else (deep link, stale history).
 */
export default function WebHandoffScreen() {
  const { t } = useTranslation();
  const signOut = useSignOut();
  // Starts the pipeline on a cold deep link straight to this screen.
  const { refresh } = useWorkspace();
  const state = useWorkspaceState();
  const [signingOut, setSigningOut] = useState(false);
  const notify = useNotify();

  if (state.status === "signed_out") return <Redirect href={authRoutes.login} />;
  if (state.status === "error") return <ShellError onRetry={() => void refresh()} />;
  if (state.status !== "ready") return <ShellLoading />;
  if (state.active?.role !== "SUPER_ADMIN") {
    return <Redirect href={destinationForWorkspace(state.active)} />;
  }

  return (
    <AuthStatusScreen
      icon={MonitorSmartphone}
      title={t("auth.webHandoff.title")}
      subtitle={t("auth.webHandoff.subtitle")}
    >
      <View className="gap-3">
        <Button
          label={t("auth.webHandoff.open")}
          icon={ExternalLink}
          variant="primary"
          isFullWidth
          className="rounded-full"
          onPress={() =>
            void WebBrowser.openBrowserAsync(WEB_APP_ORIGIN).catch(() => notify.error(t("adminDashboard.webFailed")))
          }
        />
        <WorkspaceSwitcher />
        <Button
          label={t("common.signOut")}
          icon={LogOut}
          variant="danger-soft"
          isFullWidth
          className="rounded-full"
          isLoading={signingOut}
          onPress={() => {
            setSigningOut(true);
            void signOut().finally(() => setSigningOut(false));
          }}
        />
      </View>
    </AuthStatusScreen>
  );
}
