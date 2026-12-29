/**
 * Status tones on glass:
 * - `glassChipTone(tone)`: the `GlassChip` tone for a semantic `StatusTone`
 *   (brand reads as info on glass).
 * - `useGlassChipColors(tone)`: fill, text and rim of a chip.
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

/** Fill, text and rim of a glass chip per tone (`GlassChip`, `TonePill` on glass). */
export function useGlassChipColors(tone: GlassChipTone): { bg: string; fg: string; rim: string } {
  const c = useGlassUi();
  return {
    success: { bg: c.chipSuccessFill, fg: c.chipSuccessInk, rim: c.chipSuccessFill },
    info: { bg: c.chipInfoFill, fg: c.chipInfoInk, rim: c.chipInfoFill },
    neutral: { bg: c.chipNeutralFill, fg: c.chipNeutralInk, rim: c.chipNeutralRim },
    warning: { bg: c.heroChipFill, fg: c.heroChipInk, rim: c.heroChipFill },
    danger: { bg: c.heroDangerChipFill, fg: c.heroDangerChipInk, rim: c.heroDangerChipFill },
  }[tone];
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
