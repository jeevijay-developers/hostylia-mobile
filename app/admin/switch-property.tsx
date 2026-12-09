/**
 * Property switcher (`/admin/switch-property`), a native form sheet opened by
 * the header pill. iOS 26 draws it as a Liquid Glass sheet; Android shows the
 * Material bottom sheet. Picking a property makes it active (the provider
 * then drops the previous property's cached queries) and closes the sheet.
 * "All properties" opens the portfolio list (Operations tab Stack).
 */
import { useRouter } from "expo-router";
import { Building, Building2, Check } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import { Button, Card, EmptyState, haptics, ListRow, ListSeparator, Text } from "@/design";
import { adminStack } from "@/lib/routes";
import { useAdminProperty } from "@/features/shell/admin-property";
import { useCSSColor } from "@/theme/use-theme-colors";

function placeOf(city: string, state: string): string {
  return [city, state].filter((v) => v && v !== "TBD").join(", ");
}

export default function SwitchPropertySheet() {
  const { t } = useTranslation();
  const router = useRouter();
  const { properties, active, select } = useAdminProperty();
  const primary = useCSSColor("primary");

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerClassName="gap-3 px-4 pb-8 pt-6"
      contentInsetAdjustmentBehavior="automatic"
    >
      <View className="gap-1 px-1">
        <Text variant="title3" accessibilityRole="header">
          {t("shell.property.switchTitle")}
        </Text>
        <Text variant="footnote" color="muted">
          {t("shell.property.switchHint")}
        </Text>
      </View>

      {properties.length === 0 ? (
        <EmptyState
          isCompact
          icon={Building2}
          title={t("shell.property.none")}
          description={t("shell.property.noneHint")}
        />
      ) : (
        <Card padded={false}>
          {properties.map((p, index) => {
            const isActive = p.id === active?.id;
            return (
              <View key={p.id}>
                {index > 0 ? <ListSeparator /> : null}
                <ListRow
                  title={p.name}
                  subtitle={placeOf(p.city, p.state) || undefined}
                  hasChevron={false}
                  accessibilityLabel={
                    isActive ? t("shell.property.activeLabel", { name: p.name }) : p.name
                  }
                  trailing={
                    isActive ? <Check size={20} color={primary} strokeWidth={2.4} /> : undefined
                  }
                  onPress={() => {
                    haptics.selection();
                    if (!isActive) select(p.id);
                    router.back();
                  }}
                />
              </View>
            );
          })}
        </Card>
      )}
      {properties.length > 0 ? (
        // The portfolio (status, beds, residents, occupancy per property), web /admin/properties.
        <Button
          label={t("adminProperties.viewAll")}
          icon={Building}
          variant="tertiary"
          onPress={() => {
            router.back();
            router.navigate(adminStack.properties);
          }}
        />
      ) : null}
    </ScrollView>
  );
}
