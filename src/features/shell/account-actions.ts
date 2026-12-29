/**
 * Account actions shared by the role-aware Profile & Settings sheet and the
 * student Profile hub, so both behave the same:
 * - `useConfirmSignOut()`: the sign-out confirmation alert.
 * - `useAppVersionLabel()`: "1.4.0 · 42" (native version · build), or null.
 * - `usePushStatusSummary()`: the phone's alert status for the Notifications
 *   row (colour + icon + words, and the one-line detail).
 * - `THEME_OPTIONS`: the theme preference choices with their labels.
 */
import * as Application from "expo-application";
import { useTranslation } from "react-i18next";

import { appAlert } from "@/design/AppDialog";
import { useSignOut } from "@/features/auth/sign-out";
import { usePushPermission } from "@/features/push/permission";
import { pushStatusDetailKey, pushStatusVisual, usePushBackendLive, type PushStatusVisual } from "@/features/push/status";
import type { AppThemePreference } from "@/theme/preference";

export function useConfirmSignOut(): () => void {
  const { t } = useTranslation();
  const signOut = useSignOut();
  return () =>
    appAlert(t("common.signOut"), t("common.signOutConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.signOut"), style: "destructive", onPress: () => void signOut() },
    ]);
}

export function useAppVersionLabel(): string | null {
  const version = [Application.nativeApplicationVersion, Application.nativeBuildVersion].filter(Boolean).join(" · ");
  return version || null;
}

/**
 * Notifications row status: On / Quiet / Off / Blocked / Not supported, with
 * "not live yet" as the detail while B16 is not deployed. Null until the
 * permission was read.
 */
export function usePushStatusSummary(): { visual: PushStatusVisual; detailKey: string } | null {
  const permission = usePushPermission();
  const live = usePushBackendLive();
  if (!permission) return null;
  return { visual: pushStatusVisual(permission), detailKey: pushStatusDetailKey(permission, live) };
}

export const THEME_OPTIONS: ReadonlyArray<{ value: AppThemePreference; labelKey: string }> = [
  { value: "system", labelKey: "shell.settings.themeSystem" },
  { value: "light", labelKey: "shell.settings.themeLight" },
  { value: "dark", labelKey: "shell.settings.themeDark" },
];
