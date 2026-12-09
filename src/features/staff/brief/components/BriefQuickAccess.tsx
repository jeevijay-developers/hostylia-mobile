/**
 * Brief "Quick access" (web BriefQuickAccess): the secondary modules this
 * staff member may open (one registry with the Profile & Settings sheet,
 * src/features/staff/modules.ts), plus the gate scanner when the Gate
 * module's scan rule allows it (web gate-access: gate_passes_view +
 * gate_passes_edit + gate_events). Web-only modules a warden was granted
 * (Allocations, Finance) follow as "Continue on web" rows. Hidden when
 * nothing is permitted, as web.
 */
import * as WebBrowser from "expo-web-browser";
import { ExternalLink, MessagesSquare, ScanLine } from "lucide-react-native";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, IconWell, ListRow, ListSeparator, SectionHeader, TonePill, useNotify } from "@/design";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { useCSSColor } from "@/theme/use-theme-colors";

import { unreadBadge } from "../../messages/model";
import { visibleSecondaryModules, visibleWebModules } from "../../modules";
import type { StaffNavigator } from "../../staff-navigator";
import type { StaffRole } from "../../staff-scope";

export function canScanGate(can: (key: string) => boolean): boolean {
  return can("gate_passes_view") && can("gate_passes_edit") && can("gate_events");
}

export function BriefQuickAccess({
  can,
  role,
  nav,
  unreadChats = 0,
}: {
  can: (key: string) => boolean;
  role: StaffRole;
  nav: StaffNavigator;
  /** Unread parent-chat messages, shown on the Messages row (web Topbar badge). */
  unreadChats?: number;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const muted = useCSSColor("mutedForeground");
  const modules = visibleSecondaryModules(can, role);
  const webModules = visibleWebModules(can, role);
  const showScan = canScanGate(can);
  if (!showScan && modules.length === 0 && webModules.length === 0) return null;
  const hasRowsAbove = showScan || modules.length > 0;
  return (
    <View className="gap-3">
      <SectionHeader title={t("staff.brief.quickAccess")} />
      <Card padded={false}>
        {showScan ? (
          <ListRow
            title={t("brief.quick.scan")}
            subtitle={t("brief.quick.scanSub")}
            leading={<IconWell icon={ScanLine} tone="brand" size={36} />}
            onPress={() => nav.toGate("scan")}
          />
        ) : null}
        {modules.map((m, i) => (
          <Fragment key={m.key ?? m.id}>
            {showScan || i > 0 ? <ListSeparator isInset /> : null}
            <ListRow
              title={t(m.titleKey)}
              subtitle={t(m.subtitleKey)}
              leading={<IconWell icon={m.icon} tone="brand" size={36} />}
              trailing={
                m.id === "messages" && unreadChats > 0 ? (
                  <TonePill tone="brand" icon={MessagesSquare} label={unreadBadge(unreadChats)} size="sm" />
                ) : undefined
              }
              trailingAccessibilityLabel={
                m.id === "messages" && unreadChats > 0
                  ? t("staffMessages.inbox.unreadA11y", { count: unreadChats })
                  : undefined
              }
              onPress={() => m.open(nav)}
            />
          </Fragment>
        ))}
        {webModules.map((m, i) => (
          <Fragment key={m.key}>
            {hasRowsAbove || i > 0 ? <ListSeparator isInset /> : null}
            <ListRow
              title={t(m.titleKey)}
              subtitle={t(m.subtitleKey)}
              leading={<IconWell icon={m.icon} tone="neutral" size={36} />}
              trailing={<ExternalLink size={16} color={muted} />}
              trailingAccessibilityLabel={t("shell.continueOnWeb")}
              hasChevron={false}
              accessibilityHint={t("staff.webModules.hint")}
              onPress={() =>
                void WebBrowser.openBrowserAsync(`${WEB_APP_ORIGIN}${m.path}`).catch(() =>
                  notify.error(t("staffStudents.errors.webFailed")),
                )
              }
            />
          </Fragment>
        ))}
      </Card>
    </View>
  );
}
