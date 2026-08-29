import { BlurView } from "expo-blur";
import {
  GlassView,
  Toast,
  type ToastComponentProps,
  type ToastVariant,
} from "heroui-native";
import { AlertCircle, CheckCircle2, Info } from "lucide-react-native";
import { Platform, StyleSheet, View } from "react-native";
import { useUniwind } from "uniwind";

import { useThemeColors } from "@/theme/use-theme-colors";

type LiquidGlassToastProps = ToastComponentProps & {
  variant?: ToastVariant;
  label?: string;
  description?: string;
};

function ToastIcon({ variant }: { variant: ToastVariant }) {
  const colors = useThemeColors();
  const size = 20;
  const stroke = 2.2;

  switch (variant) {
    case "success":
      return (
        <CheckCircle2 size={size} color={colors.success} strokeWidth={stroke} />
      );
    case "danger":
      return (
        <AlertCircle
          size={size}
          color={colors.destructive}
          strokeWidth={stroke}
        />
      );
    case "warning":
      return (
        <AlertCircle size={size} color={colors.warning} strokeWidth={stroke} />
      );
    default:
      return <Info size={size} color={colors.primary} strokeWidth={stroke} />;
  }
}

function LiquidGlassLayer() {
  const { theme } = useUniwind();
  const isDark = theme.includes("dark");

  if (Platform.OS === "ios") {
    return (
      <GlassView
        intensity={90}
        tint={isDark ? "systemThinMaterialDark" : "systemThinMaterialLight"}
        forceFallbackColor={false}
      />
    );
  }

  // Android / web: frosted wash (true backdrop blur needs BlurTargetView).
  return (
    <>
      <BlurView
        intensity={isDark ? 80 : 95}
        tint={isDark ? "dark" : "light"}
        style={StyleSheet.absoluteFill}
      />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: isDark
              ? "rgba(18, 24, 32, 0.35)"
              : "rgba(255, 255, 255, 0.35)",
          },
        ]}
      />
    </>
  );
}

/**
 * Modern liquid-glass toast — swipe to dismiss, no close button.
 */
export function LiquidGlassToast({
  variant = "default",
  label,
  description,
  ...toastProps
}: LiquidGlassToastProps) {
  const { theme } = useUniwind();
  const isDark = theme.includes("dark");

  return (
    <Toast
      {...toastProps}
      variant={variant}
      isSwipeable
      className="flex-row items-start gap-3 overflow-hidden border bg-transparent"
      style={{
        borderColor: isDark
          ? "rgba(255,255,255,0.18)"
          : "rgba(255,255,255,0.55)",
      }}
      background={
        <Toast.Background>
          <LiquidGlassLayer />
        </Toast.Background>
      }
    >
      <View className="mt-0.5">
        <ToastIcon variant={variant} />
      </View>
      <View className="min-w-0 flex-1 pr-1">
        {label ? <Toast.Title>{label}</Toast.Title> : null}
        {description ? (
          <Toast.Description>{description}</Toast.Description>
        ) : null}
      </View>
    </Toast>
  );
}
