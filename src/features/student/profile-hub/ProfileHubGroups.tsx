/**
 * Student Profile hub: the grouped glass sections under the hero. Each row
 * appears only when the student may use its target (the same gates as the
 * Profile & Settings sheet had):
 * - Account: personal information, KYC & documents, emergency contact
 *   (Profile module), change password.
 * - Hostel: notices, leave, attendance, refunds, give notice.
 * - Switch workspace (more than one role or hostel).
 * - Preferences: notifications (phone alert status), appearance (theme),
 *   biometric unlock (when the device has it).
 * - Support: help & support, privacy policy, terms, delete account.
 *
 * Outer-Stack targets (Profile, KYC, leave, …) and the shared root screens
 * push above the hub, so Back returns here. Tab-Stack targets (notices,
 * refunds, complaint help) go through `useShellNavigate`, which pops back to
 * the one tab shell instead of stacking a second one.
 */
import { useRouter } from "expo-router";
import {
  Bell,
  CalendarRange,
  ChartNoAxesColumn,
  DoorOpen,
  FileText,
  Headset,
  KeyRound,
  Megaphone,
  Moon,
  Phone,
  ScrollText,
  Shield,
  Sun,
  Trash2,
  Undo2,
  UserRound,
} from "lucide-react-native";
import { Children, isValidElement, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import { useAccountDeletionPrompt, useOpenLegalUrl } from "@/components/LegalLinks";
import { GlassChevron, GlassChip, GlassList, GlassListItem, GlassSectionTitle, GlassSwitchRow } from "@/design";
import { useBiometricUnlock } from "@/features/auth/use-biometric-unlock";
import { useWorkspaceSwitcher, WORKSPACE_ROLE_ICON } from "@/features/auth/use-workspace-switcher";
import { stayStage } from "@/features/move-out/components";
import { useMyMoveOutNotice } from "@/features/move-out/queries";
import { THEME_OPTIONS, usePushStatusSummary } from "@/features/shell/account-actions";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { PRIVACY_POLICY_URL, SUPPORT_CONTACT_MAILTO, TERMS_OF_SERVICE_URL } from "@/lib/legal";
import { sharedRoutes, studentStack } from "@/lib/routes";
import { useShellNavigate } from "@/lib/shell-navigation";
import { useActiveStudentId } from "@/lib/student-queries";
import type { AppThemePreference } from "@/theme/preference";
import { useGlassUi } from "@/theme/use-theme-colors";

import { chipToneOf } from "./ProfileHero";

/** A titled glass group; renders nothing when every row is hidden. */
function HubSection({ title, children }: { title: string; children: ReactNode }) {
  const rows = Children.toArray(children).filter(isValidElement);
  if (rows.length === 0) return null;
  return (
    <View style={styles.section}>
      <GlassSectionTitle>{title}</GlassSectionTitle>
      <GlassList>{rows}</GlassList>
    </View>
  );
}

/** A status chip followed by the chevron, as a row's trailing value. */
function ChipChevron({ chip }: { chip: ReactNode }) {
  return (
    <View style={styles.chipChevron}>
      {chip}
      <GlassChevron />
    </View>
  );
}

// ─── Account ────────────────────────────────────────────────────────────────

export function AccountGroup({ canProfile, canEdit }: { canProfile: boolean; canEdit: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const openPersonal = () => router.push({ pathname: studentStack.profile, params: { tab: "personal" } });
  return (
    <HubSection title={t("account.hub.sections.account")}>
      {canProfile ? (
        <GlassListItem
          key="personal"
          icon={UserRound}
          title={t("account.hub.items.personal")}
          subtitle={t(canEdit ? "account.hub.items.personalSub" : "account.hub.items.personalViewSub")}
          onPress={openPersonal}
        />
      ) : null}
      {canProfile ? (
        <GlassListItem
          key="kyc"
          icon={FileText}
          title={t("account.hub.items.kyc")}
          subtitle={t("account.hub.items.kycSub")}
          onPress={() => router.push(studentStack.kyc)}
        />
      ) : null}
      {canProfile ? (
        <GlassListItem
          key="emergency"
          icon={Phone}
          title={t("account.hub.items.emergency")}
          subtitle={t(canEdit ? "account.hub.items.emergencySub" : "account.hub.items.emergencyViewSub")}
          onPress={
            canEdit
              ? () => router.push({ pathname: studentStack.profileEdit, params: { section: "emergency" } })
              : openPersonal
          }
        />
      ) : null}
      <GlassListItem
        key="password"
        icon={KeyRound}
        title={t("account.items.changePassword")}
        subtitle={t("profile.security.changePasswordHint")}
        onPress={() => router.push(sharedRoutes.changePassword)}
      />
    </HubSection>
  );
}

// ─── Hostel ─────────────────────────────────────────────────────────────────

/** Give notice, with the notice stage as a chip once one was submitted. */
function GiveNoticeItem() {
  const { t } = useTranslation();
  const router = useRouter();
  const notice = useMyMoveOutNotice(useActiveStudentId());
  const stage = notice.data ? stayStage(notice.data.status) : null;
  const title = t("account.items.giveNotice");
  return (
    <GlassListItem
      icon={DoorOpen}
      title={title}
      trailing={stage ? <ChipChevron chip={<GlassChip size="sm" tone={chipToneOf(stage.tone)} label={t(stage.labelKey)} />} /> : undefined}
      accessibilityLabel={stage ? `${title}, ${t(stage.labelKey)}` : undefined}
      onPress={() => router.push(studentStack.giveNotice)}
    />
  );
}

export function HostelGroup() {
  const { t } = useTranslation();
  const router = useRouter();
  const shellNavigate = useShellNavigate();
  const can = useShellWorkspace().permissions.can;
  return (
    <HubSection title={t("account.sections.hostel")}>
      {can("notices_view") ? (
        <GlassListItem
          key="notices"
          icon={Megaphone}
          title={t("account.items.notices")}
          onPress={() => shellNavigate(studentStack.notices)}
        />
      ) : null}
      {/* Web shows leave on the attendance page: both need attendance view. */}
      {can("attendance_view") ? (
        <GlassListItem key="leave" icon={CalendarRange} title={t("account.items.leave")} onPress={() => router.push(studentStack.leave)} />
      ) : null}
      {can("attendance_view") ? (
        <GlassListItem
          key="attendance"
          icon={ChartNoAxesColumn}
          title={t("account.items.attendance")}
          onPress={() => router.push(studentStack.attendance)}
        />
      ) : null}
      {/* Refunds live in the Fees tab Stack, which exists only with finance_view. */}
      {can("finance_view") ? (
        <GlassListItem key="refunds" icon={Undo2} title={t("account.items.refunds")} onPress={() => shellNavigate(studentStack.refunds)} />
      ) : null}
      {/* The allocation (and its notice) is readable with profile view (RLS). */}
      {can("profile_view") ? <GiveNoticeItem key="give-notice" /> : null}
    </HubSection>
  );
}

// ─── Workspaces ─────────────────────────────────────────────────────────────

export function WorkspaceGroup() {
  const { t } = useTranslation();
  const c = useGlassUi();
  const { canSwitch, options, isBusy, select } = useWorkspaceSwitcher();
  if (!canSwitch) return null;
  return (
    <HubSection title={t("auth.workspace.switchTitle")}>
      {options.map((item) => (
        <GlassListItem
          key={item.key}
          icon={WORKSPACE_ROLE_ICON[item.role]}
          title={item.roleLabel}
          subtitle={item.detail || undefined}
          trailing={item.isSwitching ? <ActivityIndicator color={c.accentInk} /> : undefined}
          isSelected={item.isActive}
          isDisabled={item.isActive || isBusy}
          accessibilityLabel={item.accessibilityLabel}
          accessibilityHint={item.isActive ? undefined : t("account.workspaceSwitchHint")}
          onPress={() => select(item.key)}
        />
      ))}
    </HubSection>
  );
}

// ─── Preferences ────────────────────────────────────────────────────────────

export function PreferencesGroup({
  themePreference,
  isDark,
  onOpenTheme,
}: {
  themePreference: AppThemePreference;
  /** The theme in effect (for the Appearance glyph). */
  isDark: boolean;
  onOpenTheme: () => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const c = useGlassUi();
  const push = usePushStatusSummary();
  const biometric = useBiometricUnlock();

  const pushLabel = push ? t(push.visual.labelKey) : null;
  const notificationsTitle = t("account.hub.items.notifications");
  const notificationsSub = push ? t(push.detailKey) : t("account.hub.items.notificationsSub");
  const themeOption = THEME_OPTIONS.find((o) => o.value === themePreference) ?? THEME_OPTIONS[0];
  const themeLabel = t(themeOption.labelKey);
  const appearanceTitle = t("account.hub.items.appearance");

  return (
    <HubSection title={t("account.sections.preferences")}>
      <GlassListItem
        key="notifications"
        icon={Bell}
        iconColor={push?.visual.tone === "danger" ? c.dangerInk : undefined}
        title={notificationsTitle}
        subtitle={notificationsSub}
        trailing={
          push && pushLabel ? (
            <ChipChevron chip={<GlassChip size="sm" tone={chipToneOf(push.visual.tone)} icon={push.visual.icon} label={pushLabel} />} />
          ) : undefined
        }
        accessibilityLabel={[notificationsTitle, pushLabel, notificationsSub].filter(Boolean).join(", ")}
        onPress={() => router.push(sharedRoutes.notificationSettings)}
      />
      <GlassListItem
        key="appearance"
        icon={isDark ? Moon : Sun}
        title={appearanceTitle}
        subtitle={t("account.hub.items.appearanceSub")}
        trailing={<ChipChevron chip={<GlassChip size="sm" tone="info" label={themeLabel} />} />}
        accessibilityLabel={`${appearanceTitle}, ${themeLabel}`}
        onPress={onOpenTheme}
      />
      {biometric ? (
        <GlassSwitchRow
          key="biometric"
          hasWell
          icon={biometric.icon}
          title={t("auth.biometric.settingTitle")}
          subtitle={biometric.hint}
          value={biometric.isEnabled}
          onValueChange={biometric.setEnabled}
          isDisabled={biometric.isDisabled}
          hasHaptic={false}
          style={styles.switchRow}
        />
      ) : null}
    </HubSection>
  );
}

// ─── Support ────────────────────────────────────────────────────────────────

export function SupportGroup({ canOpenComplaintHelp }: { canOpenComplaintHelp: boolean }) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const shellNavigate = useShellNavigate();
  const openLegal = useOpenLegalUrl();
  const onDeleteAccount = useAccountDeletionPrompt();
  return (
    <HubSection title={t("account.hub.sections.support")}>
      <GlassListItem
        key="help"
        icon={Headset}
        title={t("account.hub.items.help")}
        subtitle={t("account.hub.items.helpSub")}
        // The Complaints tab's help (categories, hostel office, FAQ) once it is open; else email us.
        onPress={() => (canOpenComplaintHelp ? shellNavigate(studentStack.complaintHelp) : openLegal(SUPPORT_CONTACT_MAILTO))}
      />
      <GlassListItem
        key="privacy"
        icon={Shield}
        title={t("auth.privacyPolicy")}
        subtitle={t("account.hub.items.privacySub")}
        onPress={() => openLegal(PRIVACY_POLICY_URL)}
      />
      <GlassListItem
        key="terms"
        icon={ScrollText}
        title={t("auth.termsService")}
        subtitle={t("account.hub.items.termsSub")}
        onPress={() => openLegal(TERMS_OF_SERVICE_URL)}
      />
      <GlassListItem
        key="delete"
        icon={Trash2}
        iconColor={c.dangerInk}
        title={t("legal.deleteAccountTitle")}
        subtitle={t("account.hub.items.deleteSub")}
        onPress={onDeleteAccount}
      />
    </HubSection>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  chipChevron: { flexDirection: "row", alignItems: "center", gap: 6 },
  // Matches `GlassListItem` rows inside the list card.
  switchRow: { gap: 12, paddingVertical: 10, paddingHorizontal: 12, minHeight: 68 },
});
