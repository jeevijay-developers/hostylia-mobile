import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";

/**
 * Compact top-right profile avatar for the Warden shell.
 * Opens the Profile route (no dropdown).
 */
export function WardenProfileButton() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;

  const profileQ = useQuery({
    queryKey: ["warden-profile-initial", userId],
    enabled: !!userId,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("full_name, avatar_url")
        .eq("id", userId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const initial =
    profileQ.data?.full_name?.trim().charAt(0).toUpperCase() ?? "W";

  return (
    <View
      pointerEvents="box-none"
      className="absolute right-0 z-20"
      style={{ top: insets.top + 4, right: 12 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("warden.profile.open")}
        onPress={() => router.push("/(warden)/profile")}
        className="relative h-11 w-11 items-center justify-center rounded-full bg-primary/15"
        style={{ minWidth: 44, minHeight: 44 }}
        hitSlop={8}
      >
        <View className="h-9 w-9 items-center justify-center rounded-full bg-primary/20">
          <Text className="text-sm font-semibold text-primary">{initial}</Text>
        </View>
        <View className="absolute bottom-0.5 right-0.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-success" />
      </Pressable>
    </View>
  );
}
