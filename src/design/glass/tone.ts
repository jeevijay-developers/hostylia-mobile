/**
 * Status tones on glass:
 * - `glassChipTone(tone)`: the `GlassChip` tone for a semantic `StatusTone`
 *   (brand reads as info on glass).
 * - `useGlassToneGlyph(tone)`: icon-well glyph + fill for a status tone
 *   (mint for success, the blue well otherwise, tinted glyph).
 */
import type { StatusTone } from "@/theme/status";
import { useGlassUi } from "@/theme/use-theme-colors";

import type { GlassChipTone } from "./GlassRows";

const CHIP_TONE: Record<StatusTone, GlassChipTone> = {
  success: "success",
  info: "info",
  brand: "info",
  warning: "warning",
  danger: "danger",
  neutral: "neutral",
};

export function glassChipTone(tone: StatusTone): GlassChipTone {
  return CHIP_TONE[tone];
}

export function useGlassToneGlyph(tone: StatusTone): { color: string; fill: string } {
  const c = useGlassUi();
  switch (tone) {
    case "success":
      return { color: c.wellMintInk, fill: c.wellMint };
    case "warning":
      return { color: c.actionKyc, fill: c.wellBlue };
    case "danger":
      return { color: c.alertDot, fill: c.wellBlue };
    case "neutral":
      return { color: c.inkSecondary, fill: c.wellBlue };
    default:
      return { color: c.accentInk, fill: c.wellBlue };
  }
}
