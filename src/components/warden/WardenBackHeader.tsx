import { Pressable, Text, View } from "react-native";
import { ChevronLeft } from "lucide-react-native";

import { goBackOrReplace } from "@/lib/navigation";
import { wardenTab } from "@/lib/routes";
import { useThemeColors } from "@/theme/use-theme-colors";

/** Back header for Warden stack screens (profile, mess, notices, …). */
export function WardenBackHeader({
  title,
  onBack,
}: {
  title: string;
  onBack?: () => void;
}) {
  const colors = useThemeColors();

  return (
    <View className="flex-row items-center gap-1 border-b border-border bg-background px-2 pb-2 pt-1">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={onBack ?? (() => goBackOrReplace(wardenTab.brief))}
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
