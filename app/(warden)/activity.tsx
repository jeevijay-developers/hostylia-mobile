import { ActivityIndicator, FlatList, Text, View } from "react-native";
import { ClipboardList } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { WardenBackHeader } from "@/components/warden/WardenBackHeader";
import { useMyStaffProperty } from "@/lib/staff-scope";
import { useResolvedRole } from "@/lib/user-role";
import { useRecentActivity } from "@/lib/warden-activity";
import { useThemeColors } from "@/theme/use-theme-colors";

export default function WardenActivityScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const roleQ = useResolvedRole();
  const propertyQ = useMyStaffProperty(roleQ.data?.userId, undefined, roleQ.data?.tenantId);
  const { items, isLoading } = useRecentActivity(propertyQ.data ?? null);

  return (
    <View className="flex-1 bg-background">
      <WardenBackHeader title={t("warden.activity.title")} />
      {isLoading || propertyQ.isLoading ? (
        <View className="flex-1 items-center justify-center"><ActivityIndicator color={colors.primary} /></View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item, index) => `${item.at}-${item.type}-${index}`}
          contentContainerStyle={{ padding: 16, paddingBottom: 40, flexGrow: items.length ? undefined : 1 }}
          ItemSeparatorComponent={() => <View className="h-3" />}
          renderItem={({ item }) => (
            <View className="flex-row gap-3 rounded-2xl border border-border bg-card p-4">
              <View className="h-9 w-9 items-center justify-center rounded-full bg-primary/10">
                <ClipboardList size={17} color={colors.primary} />
              </View>
              <View className="flex-1">
                <Text className="text-sm font-semibold text-foreground">{item.type}</Text>
                <Text className="mt-0.5 text-sm text-muted-foreground">{item.detail}</Text>
                <Text className="mt-1 text-xs text-muted-foreground">{new Date(item.at).toLocaleString()}</Text>
              </View>
            </View>
          )}
          ListEmptyComponent={
            <View className="flex-1 items-center justify-center px-8">
              <ClipboardList size={44} color={colors.mutedForeground} />
              <Text className="mt-3 text-center text-sm text-muted-foreground">{t("warden.activity.empty")}</Text>
            </View>
          }
        />
      )}
    </View>
  );
}
