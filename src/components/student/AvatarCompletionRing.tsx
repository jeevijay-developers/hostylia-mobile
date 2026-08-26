import { ActivityIndicator, Image, Pressable, Text, View } from "react-native";
import Svg, { Circle, G } from "react-native-svg";
import { Camera } from "lucide-react-native";

import { useThemeColors } from "@/theme/use-theme-colors";

const SIZE = 88;
const STROKE = 3.5;
const INNER = 74;

interface AvatarCompletionRingProps {
  percent: number;
  uri: string | null;
  initials: string;
  uploading?: boolean;
  onPressCamera: () => void;
  cameraLabel: string;
  completionLabel: string;
}

export function AvatarCompletionRing({
  percent,
  uri,
  initials,
  uploading,
  onPressCamera,
  cameraLabel,
  completionLabel,
}: AvatarCompletionRingProps) {
  const colors = useThemeColors();
  const radius = (SIZE - STROKE) / 2;
  const circumference = 2 * Math.PI * radius;
  const clamped = Math.min(100, Math.max(0, percent));
  const offset = circumference * (1 - clamped / 100);
  const inset = (SIZE - INNER) / 2;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={completionLabel}
      accessibilityValue={{ min: 0, max: 100, now: clamped }}
      style={{ width: SIZE, height: SIZE }}
    >
      <Svg width={SIZE} height={SIZE} style={{ position: "absolute" }}>
        <Circle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={radius}
          stroke={colors.primary}
          strokeOpacity={0.18}
          strokeWidth={STROKE}
          fill="none"
        />
        <G rotation={-90} origin={`${SIZE / 2}, ${SIZE / 2}`}>
          <Circle
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={radius}
            stroke={colors.primary}
            strokeWidth={STROKE}
            fill="none"
            strokeDasharray={`${circumference} ${circumference}`}
            strokeDashoffset={offset}
            strokeLinecap="round"
          />
        </G>
      </Svg>

      <View
        className="items-center justify-center overflow-hidden bg-primary/10"
        style={{
          position: "absolute",
          left: inset,
          top: inset,
          width: INNER,
          height: INNER,
          borderRadius: INNER / 2,
          borderCurve: "continuous",
        }}
      >
        {uri ? (
          <Image
            source={{ uri }}
            style={{ width: INNER, height: INNER }}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
          />
        ) : (
          <Text className="text-2xl font-bold text-primary">{initials}</Text>
        )}
        {uploading ? (
          <View className="absolute inset-0 items-center justify-center bg-background/55">
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : null}
      </View>

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={cameraLabel}
        hitSlop={8}
        onPress={onPressCamera}
        disabled={uploading}
        className="absolute items-center justify-center rounded-full bg-primary"
        style={{
          width: 28,
          height: 28,
          right: -1,
          bottom: -1,
          borderWidth: 2,
          borderColor: colors.card,
        }}
      >
        <Camera size={13} color={colors.primaryForeground} strokeWidth={2.2} />
      </Pressable>
    </View>
  );
}
