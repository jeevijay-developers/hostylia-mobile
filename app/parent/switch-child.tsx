/**
 * Child switcher (`/parent/switch-child`), a native form sheet (Liquid Glass
 * on iOS 26, Material bottom sheet on Android), opened from the Home hero
 * and from Profile & Settings.
 *
 * Lists ONLY the RLS-gated linked children (`fn_parent_linked_children`) of
 * this hostel: avatar, name, room (only with `can_view_room_allocation`).
 * Picking one selects and persists it for this workspace; the parent scope
 * then drops the previous child's cached data. Children at another hostel
 * switch the workspace instead (which clears the whole cache).
 */
import { useRouter } from "expo-router";
import { Check, Users } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, EmptyState, Eyebrow, haptics, ListRow, ListSeparator, SheetScreen, StorageAvatar, Text } from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { childPlacementLine } from "@/features/parent/format";
import { useParentScope } from "@/features/parent/scope";
import { useCSSColor } from "@/theme/use-theme-colors";

export default function SwitchChildSheet() {
  const { t } = useTranslation();
  const router = useRouter();
  const scope = useParentScope();
  const { switchWorkspace } = useWorkspace();
  const primary = useCSSColor("primary");
  const others = scope.otherHostels.filter((o) => o.workspaceKey !== null);

  return (
    <SheetScreen
      title={t("parentScope.switcher.title")}
      subtitle={t("parentScope.switcher.hint")}
      closeLabel={t("common.close")}
      onClose={() => {
        if (router.canGoBack()) router.back();
      }}
    >

      {scope.children.length === 0 ? (
        <EmptyState isCompact icon={Users} title={t("parentScope.pending.title")} description={t("parentScope.pending.body")} />
      ) : (
        <Card padded={false}>
          {scope.children.map((c, index) => {
            const isActive = c.student_id === scope.child?.student_id;
            const line = childPlacementLine(c, t);
            return (
              <View key={c.student_id}>
                {index > 0 ? <ListSeparator /> : null}
                <ListRow
                  title={c.student_name}
                  subtitle={line ?? undefined}
                  leading={<StorageAvatar path={c.photo_path} name={c.student_name} size="md" isDecorative />}
                  trailing={isActive ? <Check size={20} color={primary} strokeWidth={2.4} /> : undefined}
                  hasChevron={false}
                  // Name (+ "current" for the active one) AND the room / hostel line, so
                  // two similar names can be told apart by ear.
                  accessibilityLabel={[
                    isActive ? t("parentScope.switcher.active", { name: c.student_name }) : c.student_name,
                    line,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                  isSelected={isActive}
                  accessibilityHint={isActive ? undefined : t("parentScope.switcher.selectHint")}
                  onPress={() => {
                    haptics.selection();
                    if (!isActive) scope.selectChild(c.student_id);
                    router.back();
                  }}
                />
              </View>
            );
          })}
        </Card>
      )}

      {others.length > 0 ? (
        <View className="gap-2 pt-2">
          <Eyebrow variant="footnote" className="px-4" accessibilityRole="header">
            {t("parentScope.otherHostels")}
          </Eyebrow>
          <Card padded={false}>
            {others.map((o, index) => (
              <View key={o.child.student_id}>
                {index > 0 ? <ListSeparator /> : null}
                <ListRow
                  title={o.child.student_name}
                  subtitle={o.child.property_name || undefined}
                  leading={<StorageAvatar path={o.child.photo_path} name={o.child.student_name} size="md" isDecorative />}
                  accessibilityHint={t("parentScope.switchHostelHint")}
                  onPress={() => {
                    haptics.selection();
                    if (o.workspaceKey) void switchWorkspace(o.workspaceKey);
                  }}
                />
              </View>
            ))}
          </Card>
          <Text variant="footnote" color="muted" className="px-4">
            {t("parentScope.otherHostelsFooter")}
          </Text>
        </View>
      ) : null}
    </SheetScreen>
  );
}
