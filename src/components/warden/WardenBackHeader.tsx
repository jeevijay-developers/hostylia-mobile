import { Pressable, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { ChevronLeft } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useThemeColors } from "@/theme/use-theme-colors";

/** Back header for hidden Warden stack routes (profile, mess, notices, …). */
export function WardenBackHeader({
  title,
  onBack,
}: {
  title: string;
  onBack?: () => void;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const colors = useThemeColors();

  return (
    <View
      className="flex-row items-center gap-1 border-b border-border bg-background px-2 pb-2"
      style={{ paddingTop: insets.top + 4 }}
    >
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={onBack ?? (() => router.back())}
        className="h-11 w-11 items-center justify-center"
        hitSlop={8}
      >
        <ChevronLeft size={24} color={colors.foreground} strokeWidth={2} />
      </Pressable>
      <Text className="flex-1 text-lg font-semibold text-foreground" numberOfLines={1}>
        {title}
      </Text>
    </View>
  );
}
