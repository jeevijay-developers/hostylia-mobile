import { Check } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import { Card } from "@/design/Card";
import { IconWell } from "@/design/IconWell";
import { ListRow, ListSeparator } from "@/design/ListRow";
import { Text } from "@/design/Text";
import { useCSSColor } from "@/theme/use-theme-colors";

import { useWorkspaceSwitcher, WORKSPACE_ROLE_ICON } from "../use-workspace-switcher";

/**
 * V15 workspace switcher: a grouped list of every (role, hostel) the user
 * holds. Renders nothing unless the user has more than one role or tenant.
 * Picking one runs `switchWorkspace` (permissions re-resolved, cache cleared,
 * the new role's shell mounted fresh). Used by the Profile & Settings sheet,
 * the agreement gate and the Super Admin web hand-off screen; the student
 * Profile hub renders the same options in glass (`useWorkspaceSwitcher`).
 */
export function WorkspaceSwitcher() {
  const { t } = useTranslation();
  const primary = useCSSColor("primary");
  const { canSwitch, options, isBusy, select } = useWorkspaceSwitcher();

  if (!canSwitch) return null;

  return (
    <View className="gap-2">
      <Text variant="footnote" color="muted" className="px-4 uppercase" accessibilityRole="header">
        {t("auth.workspace.switchTitle")}
      </Text>
      <Card padded={false}>
        {options.map((item, index) => (
          <View key={item.key}>
            {index > 0 ? <ListSeparator isInset /> : null}
            <ListRow
              title={item.roleLabel}
              subtitle={item.detail || undefined}
              leading={<IconWell icon={WORKSPACE_ROLE_ICON[item.role]} tone={item.isActive ? "brand" : "neutral"} size={40} />}
              trailing={
                item.isSwitching ? (
                  <ActivityIndicator color={primary} />
                ) : item.isActive ? (
                  <Check size={20} color={primary} strokeWidth={2.4} />
                ) : undefined
              }
              hasChevron={false}
              isDisabled={item.isActive || isBusy}
              accessibilityLabel={item.accessibilityLabel}
              accessibilityHint={item.isActive ? undefined : t("account.workspaceSwitchHint")}
              onPress={() => select(item.key)}
            />
          </View>
        ))}
      </Card>
    </View>
  );
}
