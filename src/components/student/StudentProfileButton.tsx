import { Pressable } from "react-native";
import { useRouter } from "expo-router";
import { UserCircle } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { useThemeColors } from "@/theme/use-theme-colors";

/** Inline profile control — place beside greeting / screen titles. */
export function StudentProfileButton() {
  const router = useRouter();
  const { t } = useTranslation();
  const colors = useThemeColors();

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("student.profile")}
      onPress={() => router.push("/(student)/profile")}
      className="h-11 w-11 items-center justify-center rounded-full"
      style={{ minWidth: 44, minHeight: 44 }}
      hitSlop={8}
    >
      <UserCircle size={28} color={colors.primary} strokeWidth={1.8} />
    </Pressable>
  );
}
