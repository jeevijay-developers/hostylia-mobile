/**
 * Shared bits of the Liquid Glass kit:
 * - `PAGE_PADDING`: horizontal page inset of glass screens (dp).
 * - `GlyphComponent`: a Lucide icon or a lucide-compatible SVG glyph (`GateIcon`).
 * - `useGlassInk()`: the three text styles (title / body / muted) on glass.
 */
import type { LucideIcon } from "lucide-react-native";
import type { ComponentType } from "react";

import { useGlassUi } from "@/theme/use-theme-colors";

/** Horizontal page inset of glass screens (matches `Screen`'s `px-4`). */
export const PAGE_PADDING = 16;

/** A Lucide icon, or any glyph with the same props (e.g. `GateIcon`). */
export type GlyphComponent =
  | LucideIcon
  | ComponentType<{ size?: number; color: string; strokeWidth?: number }>;

/** Text colours on the glass ground and frosted cards. */
export function useGlassInk() {
  const c = useGlassUi();
  return {
    title: { color: c.ink, fontWeight: "700" as const },
    body: { color: c.ink },
    muted: { color: c.inkSecondary },
  };
}
