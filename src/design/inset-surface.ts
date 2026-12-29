/**
 * Styles for the small framed boxes a screen draws itself (option rows, file
 * previews, notes). On the ambient glass ground they take the frosted field
 * colours; elsewhere every style is undefined and the box keeps its classes
 * (`style` wins over a `className` colour).
 */
import type { ViewStyle } from "react-native";

import { useAquaFill } from "@/design/glass/GlowButton";
import { useOnGlass } from "@/theme/glass-ground";
import { useGlassUi } from "@/theme/use-theme-colors";

export type InsetSurface = {
  /** Fill + rim of an idle box. */
  box?: ViewStyle;
  /** Fill + rim of the chosen box. */
  selected?: ViewStyle;
  /** Colour of a dividing border. */
  line?: ViewStyle;
  /** Solid accent (progress bar, chosen radio). */
  accent?: ViewStyle;
  /** Rim of an idle radio / checkbox. */
  mark?: ViewStyle;
};

const SOLID: InsetSurface = {};

export function useInsetSurface(): InsetSurface {
  const isGlass = useOnGlass();
  const c = useGlassUi();
  const aqua = useAquaFill();
  if (!isGlass) return SOLID;
  return {
    box: { backgroundColor: c.fieldFill, borderColor: c.fieldRim },
    selected: { backgroundColor: c.chipInfoFill, borderColor: c.fieldRimFocus },
    line: { borderColor: c.divider },
    accent: { backgroundColor: aqua, borderColor: aqua },
    mark: { borderColor: c.inkTertiary },
  };
}
