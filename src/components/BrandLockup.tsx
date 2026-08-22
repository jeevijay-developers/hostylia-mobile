import { Image, View } from "react-native";

/**
 * Hostylia brand lockup — React Native port of the web BrandLockup component.
 *
 * Mobile is light-theme only, so only the light asset is used.
 * hostylia-logo-light.png natural size: 1536×1024
 * Off-white background (~#F7F7F7) is imperceptible on light cards/backgrounds at icon sizes.
 *
 * Crop fractions match the web LIGHT_ASSET spec exactly so both platforms stay
 * in sync if the source PNG is ever re-exported.
 *
 * Variants:
 *   mark    — icon only. Headers, collapsed states.
 *   lockup  — mark + wordmark side by side. Login screen, full headers.
 *   full    — full icon+wordmark crop (widest). Marketing/splash use only.
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const LOGO_LIGHT = require("../../assets/brand/hostylia-logo-light.png") as number;

const NATURAL = { w: 1536, h: 1024 };

interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

const CROPS = {
  mark: { x: 0.0807, y: 0.2471, w: 0.2402, h: 0.5137 },
  wordmark: { x: 0.3522, y: 0.5039, w: 0.6042, h: 0.1455 },
  full: { x: 0.0807, y: 0.2471, w: 0.8757, h: 0.5137 },
} satisfies Record<string, Crop>;

/**
 * Wordmark is 37% of the lockup container height (matches web wordmarkScale: "37%").
 */
const WORDMARK_SCALE = 0.37;

/**
 * Renders a crop region of the logo asset at the requested height.
 * Uses overflow:hidden + absolute positioning to mirror the web CSS crop trick.
 */
function CroppedImage({ crop, height }: { crop: Crop; height: number }) {
  const scale = height / (crop.h * NATURAL.h);
  const imgWidth = NATURAL.w * scale;
  const imgHeight = NATURAL.h * scale;
  const containerWidth = crop.w * NATURAL.w * scale;
  const offsetLeft = -(crop.x * NATURAL.w * scale);
  const offsetTop = -(crop.y * NATURAL.h * scale);

  return (
    <View
      style={{ width: containerWidth, height, overflow: "hidden" }}
    >
      <Image
        source={LOGO_LIGHT}
        style={{
          position: "absolute",
          width: imgWidth,
          height: imgHeight,
          left: offsetLeft,
          top: offsetTop,
        }}
        resizeMode="stretch"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      />
    </View>
  );
}

export interface BrandLockupProps {
  /**
   * mark    — icon only (default height 28)
   * lockup  — icon + wordmark (default height 32)
   * full    — icon + wordmark, full crop (default height 40)
   */
  variant?: "mark" | "lockup" | "full";
  /** Height of the mark in dp. Width derives from the crop's natural aspect ratio. */
  height?: number;
  /** Set to false when an adjacent label already identifies the brand. */
  isDecorative?: boolean;
}

export function BrandLockup({
  variant = "lockup",
  height,
  isDecorative = false,
}: BrandLockupProps) {
  const h = height ?? (variant === "mark" ? 28 : variant === "full" ? 40 : 32);
  const a11y = isDecorative
    ? { accessible: false as const }
    : {
        accessible: true as const,
        accessibilityLabel: "Hostylia",
        accessibilityRole: "image" as const,
      };

  if (variant === "lockup") {
    return (
      <View
        style={{ flexDirection: "row", alignItems: "center", gap: 8 }}
        {...a11y}
      >
        <CroppedImage crop={CROPS.mark} height={h} />
        <CroppedImage crop={CROPS.wordmark} height={h * WORDMARK_SCALE} />
      </View>
    );
  }

  return (
    <View {...a11y}>
      <CroppedImage
        crop={variant === "mark" ? CROPS.mark : CROPS.full}
        height={h}
      />
    </View>
  );
}
