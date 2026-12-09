/**
 * Mounts a role shell only once its workspace is resolved (V2-PLAN §3):
 * role, permissions and module flags are known BEFORE the NativeTabs mount,
 * so no tab is ever added or hidden afterwards.
 *
 * - Resolving (cold start / deep link that skipped the index gate): a plain
 *   loading screen; `useWorkspace()` starts the pipeline if nothing has yet.
 * - Failed: Retry / Sign out, same as the index gate.
 * - Resolved to another role (deep link into the wrong portal, or a workspace
 *   switch to another role): redirect to that role's entry. This is UX only;
 *   RLS is the authorization boundary.
 */
import { Redirect } from "expo-router";
import { CloudOff } from "lucide-react-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import { Button } from "@/design/Button";
import { EmptyState } from "@/design/EmptyState";
import { Text } from "@/design/Text";
import {
  authRoutes,
  destinationForWorkspace,
  type WorkspaceRole,
} from "@/features/auth/post-login";
import { useSignOut } from "@/features/auth/sign-out";
import { useWorkspace } from "@/features/auth/use-workspace";
import { useReleaseSplash } from "@/lib/splash";
import { useCSSColor } from "@/theme/use-theme-colors";

import { ShellWorkspaceProvider, useShellSnapshot, type ShellWorkspace } from "./shell-workspace";

/** Full-screen loading state for a shell that is still resolving. */
export function ShellLoading() {
  const { t } = useTranslation();
  const tint = useCSSColor("primary");
  return (
    <View
      className="flex-1 items-center justify-center gap-3 bg-background"
      accessibilityRole="progressbar"
      accessibilityLabel={t("common.loading")}
    >
      <ActivityIndicator color={tint} />
      <Text variant="footnote" color="muted">
        {t("common.loading")}
      </Text>
    </View>
  );
}

/**
 * Full-screen workspace load failure (danger tone + icon) with Retry and
 * Sign out. Shared by the shells and the launch gate (app/index.tsx).
 */
export function ShellError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();
  const signOut = useSignOut();
  return (
    <View className="flex-1 justify-center bg-background px-6 pb-8">
      <EmptyState
        icon={CloudOff}
        tone="danger"
        title={t("auth.workspace.loadFailedTitle")}
        description={t("auth.workspace.loadFailed")}
        action={{ label: t("common.retry"), onPress: onRetry }}
        className="flex-none"
      />
      <Button label={t("common.signOut")} variant="ghost" onPress={() => void signOut()} />
    </View>
  );
}

export function RoleShellGate({
  role,
  children,
}: {
  role: WorkspaceRole;
  children: (shell: ShellWorkspace) => ReactNode;
}) {
  // Starts the pipeline on a cold start and exposes Retry.
  const { refresh } = useWorkspace();
  const { snapshot, state } = useShellSnapshot();
  // A deep link that skipped the index gate lifts the splash here instead.
  useReleaseSplash(state.status !== "idle" && state.status !== "resolving");

  if (snapshot) {
    if (snapshot.workspace.role !== role) {
      return <Redirect href={destinationForWorkspace(snapshot.workspace)} />;
    }
    return <ShellWorkspaceProvider value={snapshot}>{children(snapshot)}</ShellWorkspaceProvider>;
  }

  if (state.status === "ready") {
    // Signed in, but no usable workspace: the access-pending screen explains why.
    return <Redirect href={destinationForWorkspace(null)} />;
  }
  if (state.status === "signed_out") return <Redirect href={authRoutes.login} />;
  if (state.status === "error") return <ShellError onRetry={() => void refresh()} />;
  return <ShellLoading />;
}
