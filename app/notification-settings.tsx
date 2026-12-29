/**
 * Notifications settings (`/notification-settings`, root Stack), opened from
 * the Profile & Settings sheet for every role (V2-PLAN Phase 6).
 *
 * 1. Status: the OS permission (On / Quiet / Off / Blocked / Not supported)
 *    as colour + icon + words (the line under it says when alerts are allowed
 *    but B16 is not live yet), with the one action that fixes it: the OS
 *    prompt while it can still be shown, otherwise the system settings.
 * 2. What you get: the alert kinds this workspace receives (value.ts, role
 *    and permissions).
 * 2b. Your choices (B23, D-ADMIN-GATE; same settings and meaning as the web
 *    profile's Notifications card): Hostel Admins opt in to every gate pass
 *    request / late return; everyone mutes phone alerts per category (the
 *    inbox row always arrives); safety alerts are shown locked, always on.
 *    Hidden while B23 is not deployed (capability or NotDeployedError).
 * 3. Categories: the six Android channels (contract §1.4). On Android each
 *    row shows whether that category is on and opens its own system page
 *    (`CHANNEL_NOTIFICATION_SETTINGS`, falling back to the app page). iOS has
 *    no categories: the rows explain them and one row opens Settings.
 * 4. Test: a LOCAL notification on this phone (no server, no secret), to
 *    check that banners and sounds work. It is labelled as such: it says
 *    nothing about delivery from the hostel.
 * 5. This device: who it alerts (role, workspace, the tenant it is
 *    registered for) and whether it is connected. The push token is never
 *    shown. While B16 is not deployed it says alerts are not live yet.
 */
import * as Application from "expo-application";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Redirect, Stack } from "expo-router";
import {
  BadgeIndianRupee,
  Bell,
  CircleCheck,
  CircleMinus,
  Clock,
  DoorOpen,
  ExternalLink,
  Hourglass,
  Lock,
  Megaphone,
  MessageSquareWarning,
  MessagesSquare,
  RotateCw,
  Send,
  Settings,
  type LucideIcon,
} from "lucide-react-native";
import { Fragment, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Platform, StyleSheet, Switch, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  AmbientGround,
  Button,
  Card,
  IconWell,
  KeyValueRow,
  ListRow,
  Screen,
  SkeletonListRow,
  StatusHero,
  Text,
  TonePill,
  haptics,
  useNotify,
} from "@/design";
import { useWorkspace, useWorkspaceState } from "@/features/auth/use-workspace";
import { PUSH_CHANNEL_IDS, type PushChannelId } from "@/features/push/channels";
import {
  askForPushPermission,
  canPromptForPush,
  isPushAllowed,
  openPushSettings,
  readChannelEnabled,
  usePushPermission,
  type PushPermission,
} from "@/features/push/permission";
import {
  pushBackendState,
  pushRegistrationVersion,
  readPushRegistration,
  subscribePushRegistration,
  syncPushRegistration,
} from "@/features/push/registration";
import { LOCAL_TEST_FLAG } from "@/features/push/presentation";
import { pushStatusDetailKey, pushStatusVisual, usePushBackendLive } from "@/features/push/status";
import { pushValueItems } from "@/features/push/value";
import { useScrollEdgeScreenOptions, useSharedScreenOptions } from "@/features/shell/header";
import { useRootOverlay } from "@/features/shell/root-overlay";
import { useBackendCapability } from "@/lib/backend-capabilities";
import {
  PUSH_CATEGORIES,
  PendingRpcError,
  getNotificationPreferences,
  isNotDeployedError,
  updateNotificationPreferences,
  type NotificationPreferences,
  type PushCategory,
  type UpdateNotificationPreferencesInput,
} from "@/lib/db.pending";
import { useFormatters } from "@/lib/format";
import { useCSSColor } from "@/theme/use-theme-colors";

const CHANNEL_ICON: Record<PushChannelId, LucideIcon> = {
  gate: DoorOpen,
  fees: BadgeIndianRupee,
  complaints: MessageSquareWarning,
  notices: Megaphone,
  chat: MessagesSquare,
  general: Bell,
};

/** Inset hairline past a 32pt icon well (16 + 32 + 12). */
function RowSeparator() {
  const color = useCSSColor("separator");
  return <View style={{ height: StyleSheet.hairlineWidth, marginLeft: 60, backgroundColor: color }} />;
}

function Group({ title, footer, children }: { title: string; footer?: string; children: ReactNode }) {
  return (
    <View className="gap-2">
      <Text variant="footnote" color="muted" className="px-4 uppercase" accessibilityRole="header">
        {title}
      </Text>
      {children}
      {footer ? (
        <Text variant="footnote" color="muted" className="px-4">
          {footer}
        </Text>
      ) : null}
    </View>
  );
}

// ─── 1. Status ──────────────────────────────────────────────────────────────

function StatusSection({ permission }: { permission: PushPermission | null }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const live = usePushBackendLive();
  const [isAsking, setIsAsking] = useState(false);
  if (!permission) {
    return (
      <StatusHero tone="neutral" icon={Bell} title="" isLoading loadingLabel={t("push.settings.loading")} />
    );
  }
  const visual = pushStatusVisual(permission);
  const canPrompt = canPromptForPush(permission);

  async function onTurnOn() {
    if (isAsking) return;
    setIsAsking(true);
    try {
      const next = await askForPushPermission();
      if (next.kind === "granted") {
        haptics.success();
        notify.success(t("push.priming.onTitle"), t("push.priming.onBody"));
      }
    } finally {
      setIsAsking(false);
    }
  }

  let action: ReactNode = null;
  if (permission.kind !== "unsupported") {
    if (canPrompt) {
      action = (
        <Button
          label={permission.kind === "provisional" ? t("push.settings.allowAlerts") : t("push.priming.turnOn")}
          icon={Bell}
          size="lg"
          isFullWidth
          isLoading={isAsking}
          onPress={() => void onTurnOn()}
        />
      );
    } else {
      action = (
        <Button
          label={permission.kind === "granted" ? t("push.settings.phoneSettings") : t("push.priming.openSettings")}
          icon={Settings}
          variant={permission.kind === "granted" ? "secondary" : "primary"}
          size="lg"
          isFullWidth
          accessibilityHint={t("push.priming.openSettingsHint")}
          onPress={() => void openPushSettings()}
        />
      );
    }
  }

  return (
    <StatusHero
      tone={visual.tone}
      icon={visual.icon}
      stateKey={permission.kind}
      eyebrow={t("push.settings.statusEyebrow")}
      title={t(`push.settings.state.${permission.kind === "denied" && !permission.canAskAgain ? "blocked" : permission.kind}`)}
      description={t(pushStatusDetailKey(permission, live))}
      accessibilityExtra={t(visual.labelKey)}
    >
      {action}
    </StatusHero>
  );
}

// ─── 2. What you get ────────────────────────────────────────────────────────

function ValueSection() {
  const { t } = useTranslation();
  const ws = useWorkspaceState();
  const role = ws.status === "ready" ? (ws.active?.role ?? null) : null;
  const items = pushValueItems(role, ws.status === "ready" ? ws.permissions.can : () => false);
  if (items.length === 0) return null;
  return (
    <Group title={t("push.settings.valueTitle")} footer={t("push.settings.valueFooter")}>
      <Card padded={false} accessibilityRole="list">
        {items.map((item, index) => (
          <Fragment key={item.key}>
            {index > 0 ? <RowSeparator /> : null}
            <ListRow
              title={t(item.titleKey)}
              subtitle={t(item.bodyKey)}
              leading={<IconWell icon={item.icon} tone={item.tone} />}
              isWrapping
            />
          </Fragment>
        ))}
      </Card>
    </Group>
  );
}

// ─── 2b. Your choices (B23) ─────────────────────────────────────────────────

function preferencesErrorKey(e: unknown): string {
  if (e instanceof PendingRpcError) {
    if (e.hint === "PREFS_OPT_IN_FORBIDDEN") return "push.settings.prefs.optInForbidden";
    if (e.hint === "PREFS_TENANT_FORBIDDEN") return "push.settings.prefs.tenantForbidden";
    if (e.hint === "PREFS_CATEGORY_INVALID") return "push.settings.prefs.categoryInvalid";
  }
  return "push.settings.prefs.saveFailed";
}

function PreferenceSwitchRow({
  icon,
  title,
  subtitle,
  value,
  isDisabled,
  onChange,
}: {
  icon: LucideIcon;
  title: string;
  subtitle: string;
  value: boolean;
  isDisabled: boolean;
  onChange: (next: boolean) => void;
}) {
  const primary = useCSSColor("primary");
  const track = useCSSColor("border");
  return (
    <View className="flex-row items-center gap-3 px-4 py-3" style={{ minHeight: 56 }}>
      <IconWell icon={icon} tone="neutral" />
      <View className="min-w-0 flex-1">
        <Text variant="body" className="font-medium">
          {title}
        </Text>
        <Text variant="footnote" color="muted">
          {subtitle}
        </Text>
      </View>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={isDisabled}
        trackColor={{ true: primary, false: track }}
        accessibilityLabel={title}
        accessibilityHint={subtitle}
      />
    </View>
  );
}

/**
 * The caller's own B23 settings for the ACTIVE workspace's tenant. Each switch saves on change;
 * the cache takes the server's answer (no optimistic update), so a refused change snaps back.
 */
function PreferencesSection() {
  const { t } = useTranslation();
  const notify = useNotify();
  const qc = useQueryClient();
  const ws = useWorkspaceState();
  const b23 = useBackendCapability("B23");
  const ready = ws.status === "ready" ? ws : null;
  const active = ready?.active ?? null;
  const userId = ready?.userId ?? null;
  const tenantId = active && active.role !== "SUPER_ADMIN" ? active.tenantId : null;
  const isEnabled = b23.status === "available" && userId !== null && tenantId !== null;
  const queryKey = ["notification-preferences", tenantId, userId] as const;

  const prefs = useQuery({
    queryKey,
    enabled: isEnabled,
    queryFn: () => getNotificationPreferences(tenantId),
    staleTime: 60_000,
    retry: (count, e) => !isNotDeployedError(e) && count < 2,
  });
  const save = useMutation({
    mutationFn: (input: Omit<UpdateNotificationPreferencesInput, "tenantId">) =>
      updateNotificationPreferences({ ...input, tenantId }),
    onSuccess: (next: NotificationPreferences) => {
      qc.setQueryData(queryKey, next);
      haptics.selection();
    },
    onError: (e) => {
      notify.error(t(preferencesErrorKey(e)));
      void qc.invalidateQueries({ queryKey });
    },
  });

  // Silent fallback: B23 not deployed (capability missing or the RPC is absent), or no tenant.
  if (!isEnabled) return null;
  if (prefs.error && isNotDeployedError(prefs.error)) return null;

  if (prefs.isLoading) {
    return (
      <Group title={t("push.settings.prefs.phoneTitle")}>
        <Card padded={false} accessibilityLabel={t("push.settings.prefs.loading")}>
          <SkeletonListRow />
          <RowSeparator />
          <SkeletonListRow />
        </Card>
      </Group>
    );
  }

  if (!prefs.data) {
    return (
      <Group title={t("push.settings.prefs.phoneTitle")}>
        <Card padded={false}>
          <ListRow
            title={t("push.settings.prefs.loadFailed")}
            leading={<IconWell icon={RotateCw} tone="warning" />}
            trailing={
              <TonePill tone="warning" icon={RotateCw} label={t("push.settings.prefs.retry")} size="sm" />
            }
            hasChevron={false}
            isDisabled={prefs.isFetching}
            onPress={() => void prefs.refetch()}
          />
        </Card>
      </Group>
    );
  }

  const data = prefs.data;
  const muted = new Set<PushCategory>(data.pushMutedCategories);
  const isSaving = save.isPending;

  function onTogglePush(category: PushCategory, isOn: boolean) {
    const next = new Set(muted);
    if (isOn) next.delete(category);
    else next.add(category);
    save.mutate({ pushMutedCategories: PUSH_CATEGORIES.filter((c) => next.has(c)) });
  }

  return (
    <>
      {data.canOptInGateAlerts ? (
        <Group
          title={t("push.settings.prefs.gateTitle")}
          footer={t("push.settings.prefs.gateFooter", { minutes: data.gateEscalationDefaultMinutes })}
        >
          <Card padded={false}>
            <PreferenceSwitchRow
              icon={DoorOpen}
              title={t("push.settings.prefs.gatePassAll")}
              subtitle={t("push.settings.prefs.gatePassAllHint")}
              value={data.gatePassRequestsAll}
              isDisabled={isSaving}
              onChange={(v) => save.mutate({ gatePassRequestsAll: v })}
            />
            <RowSeparator />
            <PreferenceSwitchRow
              icon={Clock}
              title={t("push.settings.prefs.lateAll")}
              subtitle={t("push.settings.prefs.lateAllHint")}
              value={data.lateReturnsAll}
              isDisabled={isSaving}
              onChange={(v) => save.mutate({ lateReturnsAll: v })}
            />
          </Card>
        </Group>
      ) : null}

      <Group title={t("push.settings.prefs.phoneTitle")} footer={t("push.settings.prefs.phoneFooter")}>
        <Card padded={false}>
          {PUSH_CATEGORIES.map((category, index) => (
            <Fragment key={category}>
              {index > 0 ? <RowSeparator /> : null}
              <PreferenceSwitchRow
                icon={CHANNEL_ICON[category]}
                title={t(`push.channels.${category}.name`)}
                subtitle={t(`push.channels.${category}.description`)}
                value={!muted.has(category)}
                isDisabled={isSaving}
                onChange={(v) => onTogglePush(category, v)}
              />
            </Fragment>
          ))}
          <RowSeparator />
          <ListRow
            title={t("push.settings.prefs.safetyTitle")}
            subtitle={t("push.settings.prefs.safetyBody")}
            leading={<IconWell icon={Lock} tone="neutral" />}
            trailing={
              <TonePill tone="success" icon={Lock} label={t("push.settings.prefs.alwaysOn")} size="sm" />
            }
            trailingAccessibilityLabel={t("push.settings.prefs.alwaysOn")}
            hasChevron={false}
            isWrapping
          />
        </Card>
      </Group>
    </>
  );
}

// ─── 3. Categories ──────────────────────────────────────────────────────────

/** Android: which categories are switched on (null = unknown / iOS). */
function useChannelStates(isAllowed: boolean): Partial<Record<PushChannelId, boolean>> {
  const [states, setStates] = useState<Partial<Record<PushChannelId, boolean>>>({});
  const permission = usePushPermission();
  useEffect(() => {
    if (Platform.OS !== "android" || !isAllowed) {
      setStates({});
      return;
    }
    let cancelled = false;
    void Promise.all(PUSH_CHANNEL_IDS.map(async (id) => [id, await readChannelEnabled(id)] as const)).then(
      (entries) => {
        if (cancelled) return;
        const next: Partial<Record<PushChannelId, boolean>> = {};
        for (const [id, enabled] of entries) if (enabled !== null) next[id] = enabled;
        setStates(next);
      },
    );
    return () => {
      cancelled = true;
    };
    // The permission object changes on every foreground refresh that changed it; channel
    // toggles are re-read with it.
  }, [isAllowed, permission]);
  return states;
}

function CategoriesSection({ permission }: { permission: PushPermission | null }) {
  const { t } = useTranslation();
  const muted = useCSSColor("mutedForeground");
  const isAndroid = Platform.OS === "android";
  const isAllowed = isPushAllowed(permission);
  const states = useChannelStates(isAllowed);
  const canOpen = permission !== null && permission.kind !== "unsupported";

  return (
    <Group
      title={t("push.settings.categoriesTitle")}
      footer={isAndroid ? t("push.settings.categoriesFooterAndroid") : t("push.settings.categoriesFooterIos")}
    >
      <Card padded={false}>
        {PUSH_CHANNEL_IDS.map((id, index) => {
          const enabled = states[id];
          const pill =
            enabled === undefined ? undefined : (
              <TonePill
                tone={enabled ? "success" : "neutral"}
                icon={enabled ? CircleCheck : CircleMinus}
                label={enabled ? t("push.status.on") : t("push.status.off")}
                size="sm"
              />
            );
          return (
            <Fragment key={id}>
              {index > 0 ? <RowSeparator /> : null}
              <ListRow
                title={t(`push.channels.${id}.name`)}
                subtitle={t(`push.channels.${id}.description`)}
                leading={<IconWell icon={CHANNEL_ICON[id]} tone="neutral" />}
                trailing={pill}
                trailingAccessibilityLabel={
                  enabled === undefined ? undefined : enabled ? t("push.status.on") : t("push.status.off")
                }
                isWrapping
                onPress={isAndroid && canOpen ? () => void openPushSettings(id) : undefined}
                accessibilityHint={isAndroid && canOpen ? t("push.settings.categoryHint") : undefined}
              />
            </Fragment>
          );
        })}
        {!isAndroid && canOpen ? (
          <>
            <RowSeparator />
            <ListRow
              title={t("push.settings.openIosSettings")}
              leading={<IconWell icon={Settings} tone="brand" />}
              trailing={<ExternalLink size={16} color={muted} />}
              hasChevron={false}
              accessibilityHint={t("push.priming.openSettingsHint")}
              onPress={() => void openPushSettings()}
            />
          </>
        ) : null}
      </Card>
    </Group>
  );
}

// ─── 4. Test ────────────────────────────────────────────────────────────────

function TestSection({ permission }: { permission: PushPermission | null }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const [isSending, setIsSending] = useState(false);
  if (!permission || permission.kind === "unsupported") return null;
  const isAllowed = isPushAllowed(permission);

  async function sendTest() {
    if (isSending) return;
    setIsSending(true);
    try {
      // Local only: shown by this phone, through the same foreground handler and the
      // "general" channel as a real alert. Nothing leaves the device.
      await Notifications.scheduleNotificationAsync({
        content: {
          title: t("push.settings.test.notificationTitle"),
          body: t("push.settings.test.notificationBody"),
          data: { [LOCAL_TEST_FLAG]: true },
          // iOS plays nothing for a local notification without a sound.
          sound: "default",
        },
        trigger: Platform.OS === "android" ? { channelId: "general" } : null,
      });
      haptics.success();
      // iOS shows a banner over the app; Android's "General" category drops it into the shade.
      if (Platform.OS === "android") notify.info(t("push.settings.test.sent"), t("push.settings.test.sentAndroid"));
    } catch {
      notify.error(t("push.settings.test.failed"));
    } finally {
      setIsSending(false);
    }
  }

  return (
    <Group
      title={t("push.settings.test.title")}
      footer={isAllowed ? t("push.settings.test.footer") : t("push.settings.test.needsPermission")}
    >
      <Card padded={false}>
        <ListRow
          title={t("push.settings.test.action")}
          subtitle={t("push.settings.test.subtitle")}
          leading={<IconWell icon={Send} tone={isAllowed ? "brand" : "neutral"} />}
          isDisabled={!isAllowed || isSending}
          hasChevron={false}
          onPress={isAllowed ? () => void sendTest() : undefined}
          isWrapping
        />
      </Card>
    </Group>
  );
}

// ─── 5. This device ─────────────────────────────────────────────────────────

/** What this device is registered as for `userId` (tenant + time), refreshed when it changes. */
function useDeviceRegistration(userId: string | null) {
  const version = useSyncExternalStore(subscribePushRegistration, pushRegistrationVersion, pushRegistrationVersion);
  const [registration, setRegistration] = useState<{ tenantId: string; at: number } | null>(null);
  useEffect(() => {
    if (!userId) {
      setRegistration(null);
      return;
    }
    let cancelled = false;
    void readPushRegistration(userId).then((value) => {
      if (!cancelled) setRegistration(value);
    });
    return () => {
      cancelled = true;
    };
  }, [userId, version]);
  return { registration, backend: pushBackendState() };
}

type Connection = "unsupported" | "needsPermission" | "notLive" | "connected" | "connecting";

const CONNECTION_VISUAL: Record<Connection, { tone: "success" | "warning" | "neutral" | "info"; icon: LucideIcon }> = {
  unsupported: { tone: "neutral", icon: CircleMinus },
  needsPermission: { tone: "neutral", icon: CircleMinus },
  notLive: { tone: "warning", icon: Hourglass },
  connected: { tone: "success", icon: CircleCheck },
  connecting: { tone: "info", icon: Hourglass },
};

function DeviceSection({ permission }: { permission: PushPermission | null }) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const ws = useWorkspaceState();
  const b16 = useBackendCapability("B16");
  const ready = ws.status === "ready" ? ws : null;
  const active = ready?.active ?? null;
  const userId = ready?.userId ?? null;
  const { registration, backend } = useDeviceRegistration(userId);
  const activeTenant = active && active.role !== "SUPER_ADMIN" ? active.tenantId : null;

  let connection: Connection;
  if (!permission || permission.kind === "unsupported") connection = "unsupported";
  else if (!isPushAllowed(permission)) connection = "needsPermission";
  else if (registration && activeTenant && registration.tenantId === activeTenant) connection = "connected";
  else if (backend === "not_deployed" || (b16.status === "unavailable" && backend !== "available")) {
    connection = "notLive";
  } else connection = "connecting";
  const visual = CONNECTION_VISUAL[connection];
  const connectionLabel = t(`push.settings.device.connection.${connection}`);

  const roleLabel = active ? t(`auth.workspace.role.${active.role}`) : t("push.settings.device.none");
  const context = active
    ? [active.role === "PARENT" ? active.studentName : null, active.propertyName]
        .filter((v): v is string => Boolean(v))
        .join(" · ")
    : "";
  const registeredTenant =
    registration && ready
      ? (ready.workspaces.find((w) => w.tenantId === registration.tenantId)?.tenantName ?? null)
      : null;
  const alertsFor = registeredTenant ?? active?.tenantName ?? t("push.settings.device.none");
  const device = [Device.modelName, Device.osName && Device.osVersion ? `${Device.osName} ${Device.osVersion}` : null]
    .filter((v): v is string => Boolean(v))
    .join(" · ");
  const version = [Application.nativeApplicationVersion, Application.nativeBuildVersion].filter(Boolean).join(" · ");

  const footerKey =
    connection === "notLive"
      ? "push.settings.device.footerNotLive"
      : connection === "connected"
        ? "push.settings.device.footerConnected"
        : "push.settings.device.footer";

  return (
    <Group title={t("push.settings.device.title")} footer={t(footerKey)}>
      <Card className="gap-0">
        <KeyValueRow
          label={t("push.settings.device.connectionLabel")}
          value={
            connection === "connected" && registration
              ? t("push.settings.device.lastChecked", { time: fmt.dateTime(new Date(registration.at)) })
              : t(`push.settings.device.connectionDetail.${connection}`)
          }
          trailing={<TonePill tone={visual.tone} icon={visual.icon} label={connectionLabel} size="sm" />}
          trailingAccessibilityLabel={connectionLabel}
        />
        <KeyValueRow
          label={t("push.settings.device.signedInAs")}
          value={context ? `${roleLabel} · ${context}` : roleLabel}
          hasDivider
        />
        <KeyValueRow label={t("push.settings.device.alertsFor")} value={alertsFor} hasDivider />
        {device ? <KeyValueRow label={t("push.settings.device.device")} value={device} hasDivider /> : null}
        {version ? <KeyValueRow label={t("push.settings.device.appVersion")} value={version} hasDivider /> : null}
      </Card>
    </Group>
  );
}

// ─── Screen ─────────────────────────────────────────────────────────────────

function NotificationSettingsScreen() {
  const { t } = useTranslation();
  const headerOptions = useSharedScreenOptions(useScrollEdgeScreenOptions());
  const overlay = useRootOverlay();
  const permission = usePushPermission();
  const allowed = isPushAllowed(permission);
  const isSignedOut = overlay.redirect !== null;

  // Opening this screen with alerts allowed refreshes the registration (no-op when current).
  useEffect(() => {
    if (allowed && !isSignedOut) void syncPushRegistration("permission");
  }, [allowed, isSignedOut]);

  if (overlay.redirect) return <Redirect href={overlay.redirect} />;

  return (
    <Screen bottomInset="safe" contentClassName="gap-6">
      <Stack.Screen
        options={{ ...headerOptions, headerShown: true, title: t("push.settings.title"), headerLeft: overlay.headerLeft }}
      />
      <StatusSection permission={permission} />
      <ValueSection />
      <PreferencesSection />
      <CategoriesSection permission={permission} />
      <TestSection permission={permission} />
      <DeviceSection permission={permission} />
    </Screen>
  );
}

/** Students get the glass look of their shell; staff and parents keep the native one. */
export default function NotificationSettingsRoute() {
  const isStudent = useWorkspace().role === "STUDENT";
  return (
    <AmbientGround isOn={isStudent}>
      <NotificationSettingsScreen />
    </AmbientGround>
  );
}
