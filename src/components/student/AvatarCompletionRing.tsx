import { ActivityIndicator, Image, Pressable, StyleSheet, Text, View } from "react-native";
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
  onPressAvatar: () => void;
  onPressCamera: () => void;
  cameraLabel: string;
  completionLabel: string;
}

export function AvatarCompletionRing({
  percent,
  uri,
  initials,
  uploading,
  onPressAvatar,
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
  const innerRadius = INNER / 2;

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

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={cameraLabel}
        onPress={onPressAvatar}
        disabled={uploading}
        style={[
          styles.avatar,
          {
            left: inset,
            top: inset,
            width: INNER,
            height: INNER,
            borderRadius: innerRadius,
            backgroundColor: `${colors.primary}1A`,
          },
        ]}
      >
        {uri ? (
          <Image
            source={{ uri }}
            style={{
              width: INNER,
              height: INNER,
              borderRadius: innerRadius,
            }}
            resizeMode="cover"
            accessibilityIgnoresInvertColors
          />
        ) : (
          <View style={styles.initialsWrap}>
            <Text className="text-2xl font-bold text-primary">{initials}</Text>
          </View>
        )}
        {uploading ? (
          <View style={styles.uploadOverlay}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : null}
      </Pressable>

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

const styles = StyleSheet.create({
  avatar: {
    position: "absolute",
    overflow: "hidden",
  },
  initialsWrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  uploadOverlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.25)",
  },
});
