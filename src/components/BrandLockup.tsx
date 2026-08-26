import { Image, View } from "react-native";

import { useThemedBrandLogo } from "@/theme/brand-logo";

/**
 * Hostylia brand lockup.
 * Light theme → dark lockup (navy wordmark). Dark theme → light lockup (white wordmark).
 */
export interface BrandLockupProps {
  variant?: "mark" | "lockup" | "full";
  height?: number;
  isDecorative?: boolean;
}

export function BrandLockup({
  variant = "lockup",
  height,
  isDecorative = false,
}: BrandLockupProps) {
  const { source, aspect } = useThemedBrandLogo();
  const h =
    height ?? (variant === "mark" ? 28 : variant === "full" ? 72 : 32);
  const w = Math.min(h * aspect, variant === "mark" ? 120 : 220);

  const a11y = isDecorative
    ? { accessible: false as const }
    : {
        accessible: true as const,
        accessibilityLabel: "Hostylia",
        accessibilityRole: "image" as const,
      };

  return (
    <View {...a11y}>
      <Image
        source={source}
        style={{ width: w, height: h }}
        resizeMode="contain"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </View>
  );
}
