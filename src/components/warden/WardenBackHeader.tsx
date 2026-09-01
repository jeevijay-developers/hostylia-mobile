import { Pressable, Text, View } from "react-native";
import type { Href } from "expo-router";
import { ChevronLeft } from "lucide-react-native";

import { goBackOrReplace } from "@/lib/navigation";
import { wardenTab } from "@/lib/routes";
import { useThemeColors } from "@/theme/use-theme-colors";

/** Back header for Warden stack screens (profile, mess, notices, …). */
export function WardenBackHeader({
  title,
  onBack,
  fallbackHref = wardenTab.brief,
  right,
}: {
  title: string;
  onBack?: () => void;
  fallbackHref?: Href;
  right?: React.ReactNode;
}) {
  const colors = useThemeColors();

  return (
    <View className="flex-row items-center gap-1 border-b border-border bg-background px-2 pb-2 pt-1">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Go back"
        onPress={onBack ?? (() => goBackOrReplace(fallbackHref))}
        className="h-11 w-11 items-center justify-center"
        hitSlop={8}
      >
        <ChevronLeft size={24} color={colors.foreground} strokeWidth={2} />
      </Pressable>
      <Text className="min-w-0 flex-1 text-lg font-semibold text-foreground" numberOfLines={1}>
        {title}
      </Text>
      {right ? <View className="shrink-0 pr-2">{right}</View> : null}
    </View>
  );
}
