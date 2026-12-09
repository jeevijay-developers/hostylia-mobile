import {
  Building2,
  Check,
  GraduationCap,
  IndianRupee,
  MonitorSmartphone,
  ShieldCheck,
  UsersRound,
  type LucideIcon,
} from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import { Card } from "@/design/Card";
import { IconWell } from "@/design/IconWell";
import { ListRow, ListSeparator } from "@/design/ListRow";
import { Text } from "@/design/Text";
import { haptics } from "@/design/haptics";
import { useCSSColor } from "@/theme/use-theme-colors";

import type { Workspace, WorkspaceRole } from "../post-login";
import { useWorkspace } from "../use-workspace";

const ROLE_ICON: Record<WorkspaceRole, LucideIcon> = {
  SUPER_ADMIN: MonitorSmartphone,
  HOSTEL_ADMIN: Building2,
  ACCOUNTANT: IndianRupee,
  WARDEN: ShieldCheck,
  STUDENT: GraduationCap,
  PARENT: UsersRound,
};

function workspaceDetail(ws: Workspace): string {
  return [ws.studentName && ws.role === "PARENT" ? ws.studentName : null, ws.propertyName, ws.tenantName]
    .filter((v): v is string => Boolean(v))
    .join(" · ");
}

/**
 * V15 workspace switcher: a grouped list of every (role, hostel) the user
 * holds. Renders nothing unless the user has more than one role or tenant.
 * Picking one runs `switchWorkspace` (permissions re-resolved, cache cleared,
 * the new role's shell mounted fresh). Used by the Profile & Settings sheet
 * and the Super Admin web hand-off screen.
 */
export function WorkspaceSwitcher() {
  const { t } = useTranslation();
  const primary = useCSSColor("primary");
  const ws = useWorkspace();
  const [switching, setSwitching] = useState<string | null>(null);

  if (!ws.canSwitch) return null;

  return (
    <View className="gap-2">
      <Text variant="footnote" color="muted" className="px-4 uppercase" accessibilityRole="header">
        {t("auth.workspace.switchTitle")}
      </Text>
      <Card padded={false}>
        {ws.workspaces.map((item, index) => {
          const isActive = item.key === ws.workspace?.key;
          const isSwitching = switching === item.key;
          const detail = workspaceDetail(item);
          const roleLabel = t(`auth.workspace.role.${item.role}`);
          return (
            <View key={item.key}>
              {index > 0 ? <ListSeparator isInset /> : null}
              <ListRow
                title={roleLabel}
                subtitle={detail || undefined}
                leading={<IconWell icon={ROLE_ICON[item.role]} tone={isActive ? "brand" : "neutral"} size={40} />}
                trailing={
                  isSwitching ? (
                    <ActivityIndicator color={primary} />
                  ) : isActive ? (
                    <Check size={20} color={primary} strokeWidth={2.4} />
                  ) : undefined
                }
                hasChevron={false}
                isDisabled={isActive || switching !== null}
                accessibilityLabel={
                  isActive
                    ? t("account.workspaceActive", { name: [roleLabel, detail].filter(Boolean).join(", ") })
                    : [roleLabel, detail].filter(Boolean).join(", ")
                }
                accessibilityHint={isActive ? undefined : t("account.workspaceSwitchHint")}
                onPress={() => {
                  haptics.selection();
                  setSwitching(item.key);
                  void ws.switchWorkspace(item.key).finally(() => setSwitching(null));
                }}
              />
            </View>
          );
        })}
      </Card>
    </View>
  );
}
