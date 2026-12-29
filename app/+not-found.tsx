import { useRouter } from "expo-router";
import { Typography } from "heroui-native";
import { Compass } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BrandLockup } from "@/design/BrandLockup";
import { Button } from "@/design/Button";
import { goBackOrReplace } from "@/lib/navigation";
import { useReleaseSplash } from "@/lib/splash";
import { useCSSColor, useThemeColors } from "@/theme/use-theme-colors";

/**
 * Unknown route (often a cold-start deep link). Both buttons recover through
 * the index gate (app/index.tsx), which owns session → biometric lock →
 * post-login pipeline → role shell / access-pending, with its own error and
 * Retry. Deciding the destination here would race a still-resolving
 * workspace (sending a signed-in user to access-pending or login).
 */
export default function NotFoundScreen() {
  const { t } = useTranslation();
  useReleaseSplash();
  const router = useRouter();
  const colors = useThemeColors();
  // Uniwind class names do not reach this third-party view.
  const background = useCSSColor("background");

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: background }} edges={["top", "left", "right", "bottom"]}>
      <View className="flex-1 items-center justify-center px-8">
        <BrandLockup height={32} isDecorative />

        <View className="mt-10 mb-6 h-16 w-16 items-center justify-center rounded-2xl bg-default">
          <Compass size={32} color={colors.accent} strokeWidth={1.8} />
        </View>

        <Typography type="h1" className="text-center">
          {t("notFound.title")}
        </Typography>

        <Typography type="body" color="muted" className="mt-3 max-w-sm text-center">
          {t("notFound.description")}
        </Typography>

        <View className="mt-8 w-full max-w-sm gap-3">
          <Button
            label={t("notFound.goHome")}
            variant="primary"
            isFullWidth
            className="rounded-full"
            onPress={() => router.replace("/")}
          />
          <Button
            label={t("notFound.goBack")}
            variant="ghost"
            isFullWidth
            className="rounded-full"
            onPress={() => goBackOrReplace("/")}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}
