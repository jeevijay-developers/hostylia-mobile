import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

export default function UnsupportedRoleScreen() {
  const { t } = useTranslation();
  const router = useRouter();

  return (
    <View className="flex-1 items-center justify-center bg-background px-6">
      <Text className="text-2xl font-semibold text-foreground">{t("common.appName")}</Text>
      <Text className="mt-3 text-center text-base text-muted-foreground">
        {t("common.useWebApp")}
      </Text>
      <Pressable className="mt-6" onPress={() => router.replace("/login")}>
        <Text className="text-primary">{t("common.signIn")}</Text>
      </Pressable>
    </View>
  );
}
