import { type Href, useRouter } from "expo-router";
import { Button, Typography } from "heroui-native";
import { Compass } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BrandLockup } from "@/components/BrandLockup";
import { goBackOrReplace } from "@/lib/navigation";
import { destinationForRole } from "@/lib/role-redirect";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";
import { fontDisplay } from "@/theme/fonts";
import { useThemeColors } from "@/theme/use-theme-colors";

export default function NotFoundScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const colors = useThemeColors();
  const { data: resolved } = useResolvedRole();

  function goHome() {
    void (async () => {
      const { data } = await supabase.auth.getSession();
      if (!data.session) {
        router.replace("/login" as Href);
        return;
      }
      const href = destinationForRole(resolved?.role ?? null);
      router.replace(href as Href);
    })();
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={["top", "left", "right", "bottom"]}>
      <View className="flex-1 items-center justify-center px-8">
        <BrandLockup variant="lockup" height={32} isDecorative />

        <View className="mt-10 mb-6 h-16 w-16 items-center justify-center rounded-2xl bg-default">
          <Compass size={32} color={colors.accent} strokeWidth={1.8} />
        </View>

        <Typography
          type="h1"
          className="text-center"
          style={{ fontFamily: fontDisplay }}
        >
          {t("notFound.title")}
        </Typography>

        <Typography type="body" color="muted" className="mt-3 max-w-sm text-center">
          {t("notFound.description")}
        </Typography>

        <View className="mt-8 w-full max-w-sm gap-3">
          <Button className="w-full rounded-full" variant="primary" onPress={goHome}>
            <Button.Label>{t("notFound.goHome")}</Button.Label>
          </Button>
          <Button
            className="w-full rounded-full"
            variant="ghost"
            onPress={() => goBackOrReplace("/login")}
          >
            <Button.Label>{t("notFound.goBack")}</Button.Label>
          </Button>
        </View>
      </View>
    </SafeAreaView>
  );
}
