/**
 * Mess tab Stack. The Mess root draws its own glass header (lockup · bell ·
 * avatar; "Mess") over the ambient ground, so its native header is hidden.
 */
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

export default function StudentMessStack() {
  const { t } = useTranslation();
  return (
    <Stack>
      <Stack.Screen name="index" options={{ headerShown: false, title: t("student.messTitle") }} />
    </Stack>
  );
}
