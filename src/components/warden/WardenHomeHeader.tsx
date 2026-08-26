import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { Bell, MessageCircle, Moon, Sun } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { BrandLockup } from "@/components/BrandLockup";
import { useThemePreference } from "@/hooks/use-theme-preference";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";
import { useThemeColors } from "@/theme/use-theme-colors";

function HeaderIconButton({
  onPress,
  label,
  children,
}: {
  onPress: () => void;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={6}
      className="h-10 w-10 items-center justify-center rounded-full"
    >
      {children}
    </Pressable>
  );
}

/** Sticky top bar — mirrors web `MobileHeader` for warden tabs. */
export function WardenHomeHeader() {
  const router = useRouter();
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { resolvedTheme, setPreference } = useThemePreference();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;

  const profileQ = useQuery({
    queryKey: ["warden-profile-initial", userId],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("full_name")
        .eq("id", userId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const initial = profileQ.data?.full_name?.trim().charAt(0).toUpperCase() ?? "W";
  const isDark = resolvedTheme === "dark";

  const toggleTheme = () => {
    void setPreference(isDark ? "light" : "dark");
  };

  return (
    <View className="h-14 flex-row items-center justify-between border-b border-border/80 bg-background px-4">
      <BrandLockup variant="lockup" height={28} />

      <View className="flex-row items-center">
        <HeaderIconButton onPress={() => {}} label={t("warden.header.messages")}>
          <MessageCircle size={18} color={colors.foreground} strokeWidth={1.8} />
        </HeaderIconButton>

        <HeaderIconButton onPress={toggleTheme} label={t("warden.header.toggleTheme")}>
          {isDark ? (
            <Sun size={18} color={colors.foreground} strokeWidth={1.8} />
          ) : (
            <Moon size={18} color={colors.foreground} strokeWidth={1.8} />
          )}
        </HeaderIconButton>

        <HeaderIconButton onPress={() => {}} label={t("warden.header.notifications")}>
          <Bell size={18} color={colors.foreground} strokeWidth={1.8} />
        </HeaderIconButton>

        <Pressable
          onPress={() => router.push("/(warden)/profile")}
          accessibilityRole="button"
          accessibilityLabel={t("warden.profile.open")}
          className="relative ml-1 h-8 w-8 items-center justify-center"
          hitSlop={4}
        >
          <View
            className="h-8 w-8 items-center justify-center rounded-full"
            style={{ backgroundColor: colors.primary }}
          >
            <Text className="text-sm font-semibold" style={{ color: colors.primaryForeground }}>
              {initial}
            </Text>
          </View>
          <View className="absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full border-2 border-background bg-success" />
        </Pressable>
      </View>
    </View>
  );
}
