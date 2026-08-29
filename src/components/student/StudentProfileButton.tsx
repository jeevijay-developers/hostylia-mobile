import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { UserCircle } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { avatarPublicUrl } from "@/lib/student-profile";
import { useStudentSelf } from "@/lib/student-queries";
import { studentStack } from "@/lib/routes";
import { useThemeColors } from "@/theme/use-theme-colors";

const AVATAR_SIZE = 36;

function initialsFrom(name: string | null | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "S";
  if (parts.length === 1) return parts[0].slice(0, 1).toUpperCase();
  return `${parts[0].slice(0, 1)}${parts[1].slice(0, 1)}`.toUpperCase();
}

/** Inline profile control — shows student photo or initials beside screen titles. */
export function StudentProfileButton() {
  const router = useRouter();
  const { t } = useTranslation();
  const colors = useThemeColors();
  const student = useStudentSelf();
  const uri = avatarPublicUrl(student.data?.photo_path);
  const name = student.data?.full_name?.trim();
  const initials = initialsFrom(name);

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("student.profile")}
      onPress={() => router.push(studentStack.profile)}
      className="h-11 w-11 items-center justify-center rounded-full"
      style={{ minWidth: 44, minHeight: 44 }}
      hitSlop={8}
    >
      {uri ? (
        <Image
          source={{ uri }}
          style={styles.photo}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
        />
      ) : (
        <View
          style={[
            styles.fallback,
            { backgroundColor: `${colors.primary}1A`, borderColor: colors.border },
          ]}
        >
          {name ? (
            <Text className="text-sm font-bold text-primary">{initials}</Text>
          ) : (
            <UserCircle size={AVATAR_SIZE} color={colors.primary} strokeWidth={1.8} />
          )}
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  photo: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
  },
  fallback: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
});
