/**
 * Profile & Settings sheet (V2-PLAN §4), one role-aware implementation for
 * every shell. Each role's outer Stack presents it as a native form sheet
 * (`/<role>/settings`, options from `useProfileSheetOptions`), opened by the
 * header avatar; it sits inside the role's providers, so it can read the
 * shell snapshot, the admin's property and the parent's selected child.
 *
 * Layout (iOS Settings style, grouped rows on solid cards):
 *  1. Who and where: avatar, name, role, hostel. Student / Warden / Hostel
 *     Admin / Accountant / Parent: opens their Profile screen (view + edit;
 *     the parent's also lists linked children and what each link shares).
 *  2. Role items from the §4 table, each only when permitted. Items whose
 *     screens do not exist yet are omitted. Parent: the selected child (child
 *     switcher), Complaints, Notices, Leave (B15) and Emergency contact. Staff rows (Notices, Mess,
 *     Reports, Activity, Staff, Vacancy, Messages, …) come from the staff
 *     module registry. Accountant: Deposit ledger (payments_view), Reports
 *     (reports_view) and Fee plans (fee_plans_view), all read-only, opened
 *     in the Dashboard tab.
 *  3. For every role: workspace switcher (>1 workspace), notifications
 *     (phone alert status → Notifications settings), language, theme,
 *     biometric unlock, change password, "Continue on web" (Admin and
 *     Accountant), legal links, account deletion, sign out, app version.
 *
 * Rows that navigate close the sheet first, then open the target in the
 * shell underneath (the pop and the push are queued in order by expo-router).
 */
import * as Application from "expo-application";
import { useRouter, type Href } from "expo-router";
import {
  Bell,
  Building2,
  CalendarRange,
  ChartNoAxesColumn,
  DoorOpen,
  ExternalLink,
  FileText,
  Hourglass,
  IdCard,
  PiggyBank,
  ReceiptText,
  Tags,
  KeyRound,
  LogOut,
  Megaphone,
  MessageSquareWarning,
  MessagesSquare,
  Shield,
  Siren,
  Trash2,
  Undo2,
  type LucideIcon,
} from "lucide-react-native";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Alert, StyleSheet, View } from "react-native";

import { useAccountDeletionPrompt, useOpenLegalUrl } from "@/components/LegalLinks";
import {
  AppIcon,
  Button,
  Card,
  IconWell,
  ListRow,
  SegmentedControl,
  SheetScreen,
  StorageAvatar,
  Text,
  TonePill,
  haptics,
} from "@/design";
import { BiometricUnlockSetting } from "@/features/auth/components/BiometricUnlockSetting";
import { WorkspaceSwitcher } from "@/features/auth/components/WorkspaceSwitcher";
import { useSignOut } from "@/features/auth/sign-out";
import { useWorkspace } from "@/features/auth/use-workspace";
import { unreadBadge } from "@/features/staff/messages/model";
import { useStaffUnreadChatCount } from "@/features/staff/messages/queries";
import { visibleSecondaryModules, visibleWebModules } from "@/features/staff/modules";
import { useStaffNavigator } from "@/features/staff/staff-navigator";
import { useSupportTicketCounts } from "@/features/admin/support/queries";
import { visibleAccountantWebModules } from "@/features/finance/accountant/web-modules";
import { useOptionalStaffScope, type StaffRole } from "@/features/staff/staff-scope";
import { useThemePreference } from "@/hooks/use-theme-preference";
import { useOpenWebPage } from "@/hooks/use-open-web-page";
import { PRIVACY_POLICY_URL, TERMS_OF_SERVICE_URL } from "@/lib/legal";
import { useParentChatUnread } from "@/features/parent/chat";
import { childPlacementLine } from "@/features/parent/format";
import { useOwnGuardian } from "@/features/parent/profile";
import { useParentScope } from "@/features/parent/scope";
import { usePushPermission } from "@/features/push/permission";
import { pushStatusDetailKey, pushStatusVisual, usePushBackendLive } from "@/features/push/status";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { accountantStack, adminStack, parentStack, parentTab, sharedRoutes, studentStack, wardenStack } from "@/lib/routes";
import { stayStage } from "@/features/move-out/components";
import { useMyMoveOutNotice } from "@/features/move-out/queries";
import { useKycOverview } from "@/features/student/kyc/queries";
import { useActiveStudentId, useStudentSelf } from "@/lib/student-queries";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { useShellNavigate } from "@/lib/shell-navigation";
import type { StatusTone } from "@/theme/status";
import type { AppThemePreference } from "@/theme/preference";
import { useCSSColor } from "@/theme/use-theme-colors";

import { useAdminProperty } from "./admin-property";
import { useMyProfileSummary } from "./header";
import { useShellWorkspace } from "./shell-workspace";

/** Inset hairline aligned past the 32pt icon well (16 + 32 + 12). */
function GroupSeparator() {
  return <View className="bg-separator" style={{ height: StyleSheet.hairlineWidth, marginLeft: 60 }} />;
}

/** A titled group of rows on one solid card; falsy rows are skipped. */
function SettingsGroup({
  title,
  footer,
  children,
}: {
  title?: string;
  footer?: string;
  children: ReactNode[];
}) {
  const rows = children.filter((child) => child !== null && child !== undefined && child !== false);
  if (rows.length === 0) return null;
  return (
    <View className="gap-2">
      {title ? (
        <Text variant="footnote" color="muted" className="px-4 uppercase" accessibilityRole="header">
          {title}
        </Text>
      ) : null}
      <Card padded={false}>
        {rows.map((row, index) => (
          <Fragment key={index}>
            {index > 0 ? <GroupSeparator /> : null}
            {row}
          </Fragment>
        ))}
      </Card>
      {footer ? (
        <Text variant="footnote" color="muted" className="px-4">
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

function SettingsRow({
  icon,
  tone = "brand",
  title,
  subtitle,
  value,
  valueAccessibilityLabel,
  onPress,
  accessibilityHint,
  hasChevron,
}: {
  icon: LucideIcon;
  tone?: StatusTone;
  title: string;
  subtitle?: string;
  /** Trailing value text (e.g. the active property). */
  value?: ReactNode;
  /** Spoken label for a non-text `value` (e.g. an unread pill). */
  valueAccessibilityLabel?: string;
  onPress?: () => void;
  accessibilityHint?: string;
  hasChevron?: boolean;
}) {
  return (
    <ListRow
      title={title}
      subtitle={subtitle}
      leading={<IconWell icon={icon} tone={tone} />}
      trailing={value}
      trailingAccessibilityLabel={valueAccessibilityLabel ?? (typeof value === "string" ? value : undefined)}
      onPress={onPress}
      hasChevron={hasChevron}
      accessibilityHint={accessibilityHint}
    />
  );
}

/** Closes the sheet, then runs `open` against the shell underneath. */
function useCloseThen() {
  const router = useRouter();
  return (open: () => void) => {
    if (router.canGoBack()) router.back();
    open();
  };
}

// ─── Identity ───────────────────────────────────────────────────────────────

function IdentityCard({
  name,
  photoPath,
  profileHref,
}: {
  name: string | null | undefined;
  photoPath: string | null | undefined;
  profileHref?: Href;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const closeThen = useCloseThen();
  const chevron = useCSSColor("mutedForeground");
  const { workspace } = useShellWorkspace();
  const roleLabel = t(`auth.workspace.role.${workspace.role}`);
  const context = [
    workspace.role === "PARENT" ? workspace.studentName : null,
    workspace.propertyName,
    workspace.tenantName,
  ]
    .filter((v): v is string => Boolean(v))
    .join(" · ");
  const displayName = name?.trim() || roleLabel;

  const content = (
    <View className="flex-row items-center gap-4">
      <StorageAvatar path={photoPath} name={name} size="lg" isDecorative />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text variant="title3" numberOfLines={2} accessibilityRole="text">
          {displayName}
        </Text>
        <Text variant="subhead" color="primary" className="font-medium">
          {roleLabel}
        </Text>
        {context ? (
          <Text variant="footnote" color="muted" numberOfLines={2}>
            {context}
          </Text>
        ) : null}
      </View>
      {profileHref ? <AppIcon name="chevronRight" size={14} color={chevron} /> : null}
    </View>
  );

  if (!profileHref) {
    return (
      <Card accessible accessibilityLabel={[displayName, roleLabel, context].filter(Boolean).join(", ")}>
        {content}
      </Card>
    );
  }
  return (
    <Card
      onPress={() => closeThen(() => router.push(profileHref))}
      accessibilityLabel={[displayName, roleLabel, context].filter(Boolean).join(", ")}
      accessibilityHint={t("account.viewProfileHint")}
    >
      {content}
    </Card>
  );
}

function StudentIdentity() {
  const student = useStudentSelf();
  // Web StudentModuleGuard "profile": no link when the hostel turned the Profile module off.
  const canProfile = useShellWorkspace().permissions.can("profile_view");
  return (
    <IdentityCard
      name={student.data?.full_name}
      photoPath={student.data?.photo_path}
      profileHref={canProfile ? studentStack.profile : undefined}
    />
  );
}

/** Parent: the guardian's own name (hostel record) and photo; opens My profile. */
function ParentIdentity() {
  const scope = useParentScope();
  const profile = useMyProfileSummary();
  const guardian = useOwnGuardian(scope.tenantId, scope.userId);
  return (
    <IdentityCard
      name={guardian.data?.fullName || profile.data?.full_name}
      photoPath={profile.data?.avatar_path}
      profileHref={parentStack.profile}
    />
  );
}

function StaffIdentity({ profileHref }: { profileHref?: Href }) {
  const profile = useMyProfileSummary();
  return (
    <IdentityCard name={profile.data?.full_name} photoPath={profile.data?.avatar_path} profileHref={profileHref} />
  );
}

// ─── Role items (V2-PLAN §4 table) ──────────────────────────────────────────

function StudentItems() {
  const { t } = useTranslation();
  const router = useRouter();
  const closeThen = useCloseThen();
  const { permissions } = useShellWorkspace();
  const canKyc = permissions.can("profile_view");
  return (
    <SettingsGroup title={t("account.sections.hostel")}>
      {[
        permissions.can("notices_view") ? (
          <SettingsRow
            key="notices"
            icon={Megaphone}
            title={t("account.items.notices")}
            onPress={() => closeThen(() => router.push(studentStack.notices))}
          />
        ) : null,
        // Web shows leave on the attendance page: both need attendance view.
        permissions.can("attendance_view") ? (
          <SettingsRow
            key="leave"
            icon={CalendarRange}
            tone="info"
            title={t("account.items.leave")}
            onPress={() => closeThen(() => router.push(studentStack.leave))}
          />
        ) : null,
        permissions.can("attendance_view") ? (
          <SettingsRow
            key="attendance"
            icon={ChartNoAxesColumn}
            title={t("account.items.attendance")}
            onPress={() => closeThen(() => router.push(studentStack.attendance))}
          />
        ) : null,
        canKyc ? (
          <StudentKycRow key="kyc" onPress={() => closeThen(() => router.push(studentStack.kyc))} />
        ) : null,
        // Refunds live in the Fees tab Stack, which exists only with finance_view.
        permissions.can("finance_view") ? (
          <SettingsRow
            key="refunds"
            icon={Undo2}
            title={t("account.items.refunds")}
            onPress={() => closeThen(() => router.push(studentStack.refunds))}
          />
        ) : null,
        // The allocation (and its notice) is readable with profile view (RLS).
        canKyc ? (
          <StudentGiveNoticeRow
            key="give-notice"
            onPress={() => closeThen(() => router.push(studentStack.giveNotice))}
          />
        ) : null,
      ]}
    </SettingsGroup>
  );
}

/** Give notice, with the notice stage as the trailing value once one was submitted. */
function StudentGiveNoticeRow({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const studentId = useActiveStudentId();
  const notice = useMyMoveOutNotice(studentId);
  const stage = notice.data ? stayStage(notice.data.status) : null;
  return (
    <SettingsRow
      icon={DoorOpen}
      tone={stage ? stage.tone : "warning"}
      title={t("account.items.giveNotice")}
      value={stage ? t(stage.labelKey) : undefined}
      onPress={onPress}
    />
  );
}

/** KYC documents, with the overall state as the trailing value (web profile KYC badge). */
function StudentKycRow({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const studentId = useActiveStudentId();
  const kyc = useKycOverview(studentId);
  const value = kyc.isLoading || kyc.isError ? undefined : t(`studentKyc.overall.${kyc.overall}`);
  return (
    <SettingsRow
      icon={IdCard}
      tone={kyc.overall === "rejected" ? "danger" : kyc.overall === "verified" ? "success" : "brand"}
      title={t("account.items.kyc")}
      value={value}
      onPress={onPress}
    />
  );
}

/**
 * Warden and Hostel Admin: the same staff modules, routed per shell. The rows
 * come from the staff module registry (src/features/staff/modules.ts), the
 * same list (and permission keys) as the Brief's "Quick access", so the two
 * never drift apart. Admin permissions are all true.
 */
function StaffItems({ role, propertyRow }: { role: StaffRole; propertyRow?: ReactNode }) {
  const { t } = useTranslation();
  const openWebPage = useOpenWebPage();
  const closeThen = useCloseThen();
  const nav = useStaffNavigator();
  const { permissions } = useShellWorkspace();
  const staffScope = useOptionalStaffScope();
  const { userId } = useWorkspace();
  const muted = useCSSColor("mutedForeground");
  // Messages is warden-only (modules.ts): its row carries the unread total (web Topbar badge).
  const unreadQ = useStaffUnreadChatCount(
    { tenantId: staffScope?.tenantId ?? null, propertyId: staffScope?.propertyId ?? null, userId },
    role === "WARDEN",
  );
  const unread = unreadQ.data ?? 0;
  // Support is admin-only (modules.ts): its row carries the tickets waiting for the admin (web nav badge).
  const supportQ = useSupportTicketCounts(staffScope?.tenantId ?? null, role === "HOSTEL_ADMIN");
  const waiting = supportQ.data?.waitingForYou ?? 0;
  return (
    <SettingsGroup title={t("account.sections.hostel")}>
      {[
        propertyRow ?? null,
        ...visibleSecondaryModules(permissions.can, role).map((m) => (
          <SettingsRow
            key={m.key ?? m.id}
            icon={m.icon}
            title={t(m.titleKey)}
            value={
              m.id === "messages" && unread > 0 ? (
                <TonePill tone="brand" icon={MessagesSquare} label={unreadBadge(unread)} size="sm" />
              ) : m.id === "support" && waiting > 0 ? (
                <TonePill tone="danger" icon={Hourglass} label={unreadBadge(waiting)} size="sm" />
              ) : undefined
            }
            valueAccessibilityLabel={
              m.id === "messages" && unread > 0
                ? t("staffMessages.inbox.unreadA11y", { count: unread })
                : m.id === "support" && waiting > 0
                  ? t("support.waitingA11y", { count: waiting })
                  : undefined
            }
            onPress={() => closeThen(() => m.open(nav))}
          />
        )),
        // Web-only modules this warden was granted (Allocations, Finance; V2-PLAN §9).
        ...visibleWebModules(permissions.can, role).map((m) => (
          <SettingsRow
            key={`web-${m.key}`}
            icon={m.icon}
            tone="neutral"
            title={t(m.titleKey)}
            subtitle={t("staff.webModules.onWeb")}
            value={<ExternalLink size={16} color={muted} />}
            valueAccessibilityLabel={t("shell.continueOnWeb")}
            hasChevron={false}
            accessibilityHint={t("staff.webModules.hint")}
            onPress={() => openWebPage(`${WEB_APP_ORIGIN}${m.path}`)}
          />
        )),
      ]}
    </SettingsGroup>
  );
}

function AdminPropertyRow() {
  const { t } = useTranslation();
  const router = useRouter();
  const closeThen = useCloseThen();
  const { properties, active } = useAdminProperty();
  const canSwitch = properties.length > 1;
  return (
    <SettingsRow
      icon={Building2}
      title={t("account.items.property")}
      subtitle={active?.name ?? t("shell.property.none")}
      hasChevron={canSwitch}
      onPress={canSwitch ? () => closeThen(() => router.push(adminStack.switchProperty)) : undefined}
      accessibilityHint={canSwitch ? t("shell.property.pillHint") : undefined}
    />
  );
}

/**
 * Accountant (V2-PLAN §4): the read-only finance extras, each behind the
 * web module key (Deposit ledger: payments_view, the ledger's RLS; Reports:
 * reports_view, off unless granted; Fee plans: fee_plans_view). They open in
 * the Dashboard tab Stack, so Back returns to the dashboard. Then the
 * operational modules a Hostel Admin granted on web (Attendance, Complaints,
 * Gate, Notices, Mess; web avatar "Tools" menu) as "Continue on web" rows:
 * the phone portal stays read-only finance (V1).
 */
function AccountantItems() {
  const { t } = useTranslation();
  const openWebPage = useOpenWebPage();
  const router = useRouter();
  const closeThen = useCloseThen();
  const { permissions } = useShellWorkspace();
  const muted = useCSSColor("mutedForeground");
  const webModules = visibleAccountantWebModules(permissions.bag);
  return (
    <>
      <SettingsGroup title={t("account.sections.finance")} footer={t("account.accountantFooter")}>
        {[
          permissions.can("payments_view") ? (
            <SettingsRow
              key="ledger"
              icon={PiggyBank}
              title={t("account.items.depositLedger")}
              subtitle={t("account.items.readOnly")}
              onPress={() => closeThen(() => router.push(accountantStack.dashboardDepositLedger))}
            />
          ) : null,
          permissions.can("reports_view") ? (
            <SettingsRow
              key="reports"
              icon={ChartNoAxesColumn}
              tone="info"
              title={t("account.items.reports")}
              subtitle={t("account.items.reportsAccountant")}
              onPress={() => closeThen(() => router.push(accountantStack.dashboardReports))}
            />
          ) : null,
          permissions.can("fee_plans_view") ? (
            <SettingsRow
              key="fee-plans"
              icon={Tags}
              title={t("account.items.feePlans")}
              subtitle={t("account.items.readOnly")}
              onPress={() => closeThen(() => router.push(accountantStack.dashboardFeePlans))}
            />
          ) : null,
        ]}
      </SettingsGroup>
      {/* Operational modules the Hostel Admin granted (web "Tools" menu); they open on the web. */}
      <SettingsGroup title={t("accountantWeb.title")} footer={t("accountantWeb.footer")}>
        {webModules.map((m) => (
          <SettingsRow
            key={`web-${m.key}`}
            icon={m.icon}
            tone="neutral"
            title={t(m.titleKey)}
            subtitle={t(m.subtitleKey)}
            value={<ExternalLink size={16} color={muted} />}
            valueAccessibilityLabel={t("shell.continueOnWeb")}
            hasChevron={false}
            accessibilityHint={t("staff.webModules.hint")}
            onPress={() => openWebPage(`${WEB_APP_ORIGIN}${m.path}`)}
          />
        ))}
      </SettingsGroup>
    </>
  );
}

/**
 * Parent (V2-PLAN §4): the selected child (opens the child switcher sheet
 * when there is more than one linked child, or a child at another hostel),
 * then Chat with the hostel (unread across linked children), Complaints, Payments & receipts,
 * Notices, Leave (B15) and Emergency contact, each gated by the selected child's link flag.
 * Every target reads the same parent scope.
 */
function ParentItems() {
  const { t } = useTranslation();
  const router = useRouter();
  const shellNavigate = useShellNavigate();
  const closeThen = useCloseThen();
  const scope = useParentScope();
  const b15 = useBackendCapability("B15");
  const chatUnread = useParentChatUnread(scope);
  const unreadChat = chatUnread.data?.total ?? 0;
  const child = scope.child;
  if (!child) return null;
  const canSwitch = scope.children.length > 1 || scope.otherHostels.some((o) => o.workspaceKey !== null);
  const placement = childPlacementLine(child, t);
  return (
    <>
      <SettingsGroup title={t("account.sections.child")} footer={canSwitch ? t("account.childHint") : undefined}>
        {[
        <ListRow
          key="child"
          title={child.student_name}
          subtitle={placement ?? undefined}
          leading={<StorageAvatar path={child.photo_path} name={child.student_name} size="md" isDecorative />}
          trailing={
            canSwitch ? (
              <Text variant="subhead" color="primary" className="font-semibold">
                {t("parentScope.switcher.switch")}
              </Text>
            ) : undefined
          }
          trailingAccessibilityLabel={canSwitch ? t("parentScope.switcher.switch") : undefined}
          hasChevron={canSwitch}
          accessibilityHint={canSwitch ? t("parentScope.switcher.openHint") : undefined}
          onPress={
            canSwitch
              ? () => {
                  haptics.selection();
                  closeThen(() => router.push(parentStack.switchChild));
                }
              : undefined
          }
        />,
        ]}
      </SettingsGroup>
      <SettingsGroup title={t("account.sections.hostel")}>
        {[
          <SettingsRow
            key="chat"
            icon={MessagesSquare}
            tone="brand"
            title={t("parentChat.settings.title")}
            subtitle={t("parentChat.settings.subtitle", { name: child.student_name })}
            value={
              unreadChat > 0 ? (
                <TonePill tone="brand" icon={MessagesSquare} label={unreadBadge(unreadChat)} size="sm" />
              ) : undefined
            }
            valueAccessibilityLabel={unreadChat > 0 ? t("parentChat.unreadA11y", { count: unreadChat }) : undefined}
            onPress={() => closeThen(() => shellNavigate(parentTab.chat))}
          />,
          child.can_view_complaints ? (
            <SettingsRow
              key="complaints"
              icon={MessageSquareWarning}
              tone="warning"
              title={t("account.items.complaints")}
              subtitle={child.student_name}
              onPress={() => closeThen(() => router.push(parentStack.complaints))}
            />
          ) : null,
          child.can_view_finance ? (
            <SettingsRow
              key="payments"
              icon={ReceiptText}
              tone="success"
              title={t("parentFees.settings.payments")}
              subtitle={t("parentFees.settings.paymentsSub")}
              onPress={() =>
                closeThen(() => router.push({ pathname: parentStack.payments, params: { mode: "receipts" } }))
              }
            />
          ) : null,
          child.can_view_notices ? (
            <SettingsRow
              key="notices"
              icon={Megaphone}
              tone="neutral"
              title={t("account.items.notices")}
              subtitle={child.property_name || undefined}
              onPress={() => closeThen(() => router.push(parentStack.notices))}
            />
          ) : null,
          child.can_view_attendance && b15.status === "available" ? (
            <SettingsRow
              key="leave"
              icon={CalendarRange}
              tone="info"
              title={t("account.items.leave")}
              subtitle={t("parentScope.settings.leaveSub")}
              onPress={() => closeThen(() => router.push(parentStack.leave))}
            />
          ) : null,
          <SettingsRow
            key="emergency"
            icon={Siren}
            tone="danger"
            title={t("parentScope.settings.emergency")}
            subtitle={t("parentScope.settings.emergencySub")}
            onPress={() => closeThen(() => router.push(parentStack.emergency))}
          />,
        ]}
      </SettingsGroup>
    </>
  );
}

// ─── Shared settings ────────────────────────────────────────────────────────

function PreferencesGroup() {
  const { t } = useTranslation();
  const theme = useThemePreference();
  return (
    <View className="gap-2">
      <Text variant="footnote" color="muted" className="px-4 uppercase" accessibilityRole="header">
        {t("account.sections.preferences")}
      </Text>
      <Card className="gap-4">
        <View className="gap-2">
          <Text variant="subhead" color="muted">
            {t("shell.settings.theme")}
          </Text>
          <SegmentedControl<AppThemePreference>
            accessibilityLabel={t("shell.settings.theme")}
            value={theme.preference}
            onChange={(next) => void theme.setPreference(next)}
            options={[
              { value: "system", label: t("shell.settings.themeSystem") },
              { value: "light", label: t("shell.settings.themeLight") },
              { value: "dark", label: t("shell.settings.themeDark") },
            ]}
          />
        </View>
      </Card>
    </View>
  );
}

/**
 * Notifications (every role): the phone's alert status as colour + icon +
 * words (On / Quiet / Off / Blocked / Not supported; "not live yet" under it
 * while B16 is not deployed), opening the Notifications settings screen.
 */
function NotificationsGroup() {
  const { t } = useTranslation();
  const router = useRouter();
  const closeThen = useCloseThen();
  const permission = usePushPermission();
  const live = usePushBackendLive();
  const visual = permission ? pushStatusVisual(permission) : null;
  const detailKey = permission ? pushStatusDetailKey(permission, live) : null;
  return (
    <SettingsGroup title={t("account.sections.notifications")}>
      {[
        <SettingsRow
          key="notifications"
          icon={Bell}
          tone={visual?.tone === "danger" ? "danger" : "brand"}
          title={t("account.items.notifications")}
          subtitle={detailKey ? t(detailKey) : undefined}
          value={
            visual ? <TonePill tone={visual.tone} icon={visual.icon} label={t(visual.labelKey)} size="sm" /> : undefined
          }
          valueAccessibilityLabel={visual ? t(visual.labelKey) : undefined}
          onPress={() => closeThen(() => router.push(sharedRoutes.notificationSettings))}
        />,
      ]}
    </SettingsGroup>
  );
}

function SecurityGroup() {
  const { t } = useTranslation();
  const router = useRouter();
  const closeThen = useCloseThen();
  return (
    <View className="gap-2">
      <Text variant="footnote" color="muted" className="px-4 uppercase" accessibilityRole="header">
        {t("account.sections.security")}
      </Text>
      <Card padded={false}>
        <SettingsRow
          icon={KeyRound}
          title={t("account.items.changePassword")}
          onPress={() => closeThen(() => router.push(sharedRoutes.changePassword))}
        />
        <BiometricUnlockSetting separator={<GroupSeparator />} />
      </Card>
    </View>
  );
}

function HelpGroup({ showWebLink }: { showWebLink: boolean }) {
  const { t } = useTranslation();
  const openWebPage = useOpenWebPage();
  const onDeleteAccount = useAccountDeletionPrompt();
  const openLegal = useOpenLegalUrl();
  return (
    <SettingsGroup
      title={t("account.sections.about")}
      footer={showWebLink ? t("shell.settings.webHint") : undefined}
    >
      {[
        showWebLink ? (
          <SettingsRow
            key="web"
            icon={ExternalLink}
            title={t("shell.continueOnWeb")}
            onPress={() => openWebPage(WEB_APP_ORIGIN)}
          />
        ) : null,
        <SettingsRow
          key="terms"
          icon={FileText}
          tone="neutral"
          title={t("auth.termsService")}
          onPress={() => openLegal(TERMS_OF_SERVICE_URL)}
        />,
        <SettingsRow
          key="privacy"
          icon={Shield}
          tone="neutral"
          title={t("auth.privacyPolicy")}
          onPress={() => openLegal(PRIVACY_POLICY_URL)}
        />,
        <SettingsRow
          key="delete"
          icon={Trash2}
          tone="danger"
          title={t("legal.deleteAccountTitle")}
          onPress={onDeleteAccount}
        />,
      ]}
    </SettingsGroup>
  );
}

// ─── Sheet ──────────────────────────────────────────────────────────────────

export function ProfileSettingsSheet() {
  const { t } = useTranslation();
  const router = useRouter();
  const signOut = useSignOut();
  const { workspace } = useShellWorkspace();
  const role = workspace.role;
  const version = [Application.nativeApplicationVersion, Application.nativeBuildVersion]
    .filter(Boolean)
    .join(" · ");

  function confirmSignOut() {
    Alert.alert(t("common.signOut"), t("common.signOutConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.signOut"), style: "destructive", onPress: () => void signOut() },
    ]);
  }

  return (
    <SheetScreen
      title={t("account.title")}
      closeLabel={t("common.close")}
      onClose={() => {
        if (router.canGoBack()) router.back();
      }}
      contentClassName="gap-6"
    >

      {role === "STUDENT" ? (
        <StudentIdentity />
      ) : role === "PARENT" ? (
        <ParentIdentity />
      ) : (
        <StaffIdentity
          profileHref={
            role === "WARDEN"
              ? wardenStack.profile
              : role === "HOSTEL_ADMIN"
                ? adminStack.profile
                : role === "ACCOUNTANT"
                  ? accountantStack.profile
                  : undefined
          }
        />
      )}

      {role === "STUDENT" ? <StudentItems /> : null}
      {role === "WARDEN" ? <StaffItems role="WARDEN" /> : null}
      {role === "HOSTEL_ADMIN" ? <StaffItems role="HOSTEL_ADMIN" propertyRow={<AdminPropertyRow key="property" />} /> : null}
      {role === "ACCOUNTANT" ? <AccountantItems /> : null}
      {role === "PARENT" ? <ParentItems /> : null}

      <WorkspaceSwitcher />
      <NotificationsGroup />
      <PreferencesGroup />
      <SecurityGroup />
      <HelpGroup showWebLink={role === "HOSTEL_ADMIN" || role === "ACCOUNTANT"} />

      <Button
        label={t("common.signOut")}
        icon={LogOut}
        variant="danger-soft"
        isFullWidth
        onPress={confirmSignOut}
      />

      {version ? (
        <Text variant="caption1" color="muted" className="text-center">
          {t("account.version", { version })}
        </Text>
      ) : null}
    </SheetScreen>
  );
}
