/**
 * Student Profile hub (`/student/settings`), Liquid Glass redesign
 * (2026-12). A full-screen page pushed on the student's outer Stack from the
 * header avatar; it replaces the shared Profile & Settings sheet for students
 * and keeps every item that sheet offered them.
 *
 * Over the ambient ground, top to bottom: "‹ Profile" with the sliders
 * button (edit profile, or view it without `profile_edit`), the identity hero
 * (photo, name, Student ID, KYC chip, "Property · City"), Room / Bed tiles
 * (room allocation sheet), then the Account, Hostel, Switch workspace,
 * Preferences and Support groups, Sign out and the app version.
 *
 * Gates as before: the hero's link to Profile, the sliders button and the
 * Account profile rows need `profile_view` (editing needs `profile_edit`);
 * the Room / Bed sheet stays open like on Home.
 * A failed or missing student record only replaces the hero: settings and
 * Sign out always stay reachable.
 */
import { useRouter } from "expo-router";
import { CircleAlert, LogOut, SlidersHorizontal, UserRound } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { RoomAllocationSheet } from "@/components/student/RoomAllocationSheet";
import {
  EmptyState,
  FrostCard,
  GlassCircleButton,
  GlassScreen,
  GlassScreenHeader,
  GlassSkeletonCard,
  GlowButton,
  Reveal,
  useGlassInk,
} from "@/design";
import { useStudentPermissions } from "@/features/permissions/student";
import { useAppVersionLabel, useConfirmSignOut } from "@/features/shell/account-actions";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { useKycOverview } from "@/features/student/kyc/queries";
import type { KycOverall } from "@/features/student/kyc/rules";
import { useThemePreference } from "@/hooks/use-theme-preference";
import { studentStack } from "@/lib/routes";
import { useActiveStudentId, useStudentSelf } from "@/lib/student-queries";

import { ProfileHeroCard, StayTiles } from "./ProfileHero";
import { AccountGroup, HostelGroup, PreferencesGroup, SupportGroup, WorkspaceGroup } from "./ProfileHubGroups";
import { ThemeSheet } from "./ThemeSheet";

/** Hero + tiles, or their loading / error / no-record state. */
function IdentitySection({ canProfile, kyc }: { canProfile: boolean; kyc: KycOverall | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const self = useStudentSelf();
  const student = self.data ?? null;
  const [isRoomOpen, setRoomOpen] = useState(false);

  if (self.isLoading) {
    return (
      <View accessibilityRole="progressbar" accessibilityLabel={t("common.loading")} style={styles.stack}>
        <GlassSkeletonCard lines={3} />
      </View>
    );
  }
  if (!student) {
    return (
      <FrostCard>
        {self.isError ? (
          <EmptyState
            icon={CircleAlert}
            tone="danger"
            title={t("profile.loadError")}
            action={{ label: t("common.retry"), onPress: () => void self.refetch() }}
            isCompact
          />
        ) : (
          <EmptyState icon={UserRound} title={t("profile.notLinkedTitle")} description={t("profile.notLinkedBody")} isCompact />
        )}
      </FrostCard>
    );
  }

  const bed = student.allocation?.beds ?? null;
  const place = [student.property_name, student.property_city].filter(Boolean).join(" · ") || null;
  return (
    <View style={styles.stack}>
      <ProfileHeroCard
        name={student.full_name}
        photoPath={student.photo_path}
        studentId={student.admission_number}
        kyc={kyc}
        place={place}
        onPress={canProfile ? () => router.push(studentStack.profile) : undefined}
      />
      <StayTiles roomNumber={bed?.rooms?.room_number ?? null} bedCode={bed?.code ?? null} onPress={() => setRoomOpen(true)} />
      <RoomAllocationSheet isOpen={isRoomOpen} onOpenChange={setRoomOpen} student={student} />
    </View>
  );
}

export function StudentProfileHub() {
  const { t } = useTranslation();
  const router = useRouter();
  const ink = useGlassInk();
  const confirmSignOut = useConfirmSignOut();
  const version = useAppVersionLabel();
  const theme = useThemePreference();
  const [isThemeOpen, setThemeOpen] = useState(false);

  const can = useShellWorkspace().permissions.can;
  const canProfile = can("profile_view");
  const studentPerms = useStudentPermissions();
  const canEdit = canProfile && !studentPerms.isLoading && studentPerms.can("profile", "edit");
  // Complaints help sits behind the Complaints tab, which web gates on verified KYC.
  const kyc = useKycOverview(useActiveStudentId());
  const canOpenComplaintHelp = can("complaints_view") && kyc.overall === "verified";

  const self = useStudentSelf();
  const refreshing = self.isRefetching || kyc.isRefetching;
  const onRefresh = () => {
    void self.refetch();
    kyc.refetch();
  };

  return (
    <>
      <GlassScreen
        header={
          <GlassScreenHeader
            title={t("student.profile")}
            right={
              canProfile ? (
                <GlassCircleButton
                  icon={SlidersHorizontal}
                  accessibilityLabel={t(canEdit ? "account.hub.editProfile" : "account.hub.viewProfile")}
                  onPress={() =>
                    canEdit
                      ? router.push({ pathname: studentStack.profileEdit, params: { section: "personal" } })
                      : router.push(studentStack.profile)
                  }
                />
              ) : undefined
            }
          />
        }
        contentClassName="gap-5"
        bottomInset="safe"
        refreshing={refreshing}
        onRefresh={onRefresh}
      >

        <Reveal index={1}>
          <IdentitySection
            canProfile={canProfile}
            // While loading / after a failed read `overall` falls back to "none": no chip then.
            kyc={kyc.isLoading || kyc.isError ? null : kyc.overall}
          />
        </Reveal>

        <Reveal index={2}>
          <View style={styles.groups}>
            <AccountGroup canProfile={canProfile} canEdit={canEdit} />
            <HostelGroup />
            <WorkspaceGroup />
            <PreferencesGroup
              themePreference={theme.preference}
              isDark={theme.resolvedTheme === "dark"}
              onOpenTheme={() => setThemeOpen(true)}
            />
            <SupportGroup canOpenComplaintHelp={canOpenComplaintHelp} />
          </View>
        </Reveal>

        <Reveal index={3}>
          <View style={styles.footer}>
            <GlowButton variant="danger-outline" icon={LogOut} label={t("common.signOut")} onPress={confirmSignOut} />
            {version ? (
              <Text style={[styles.version, ink.muted]} maxFontSizeMultiplier={1.4}>
                {t("account.version", { version })}
              </Text>
            ) : null}
          </View>
        </Reveal>
      </GlassScreen>

      <ThemeSheet
        isOpen={isThemeOpen}
        onOpenChange={setThemeOpen}
        value={theme.preference}
        onChange={(next) => void theme.setPreference(next)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 12 },
  groups: { gap: 20 },
  footer: { gap: 14, marginTop: 4 },
  version: { fontSize: 10.4, lineHeight: 14.4, textAlign: "center" },
});
