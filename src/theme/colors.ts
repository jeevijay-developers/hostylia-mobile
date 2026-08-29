/**
 * Named color values for React Native APIs that cannot consume Uniwind classes
 * (ActivityIndicator, TextInput placeholderTextColor, Lucide icon color).
 * Keep in sync with global.css light/dark variants.
 */
export const lightColors = {
  background: "#F6F8F8",
  foreground: "#0A141E",
  card: "#FFFFFF",
  cardForeground: "#0A141E",
  primary: "#00696F",
  primaryForeground: "#FFFFFF",
  muted: "#F0F3F3", // soft surface fill (JS style=); CSS text muted is mutedForeground
  mutedForeground: "#51606B",
  /* Matches HeroUI `--accent` / Hostylia brand primary (teal). */
  accent: "#00696F",
  accentForeground: "#FFFFFF",
  border: "#DCE4E7",
  destructive: "#DC2626",
  success: "#15803D",
  warning: "#B45309",
  info: "#00609C",
  warningForeground: "#FFFFFF",
  successSoft: "#DCFCE7",
  destructiveSoft: "#FEE2E2",
  warningSoft: "#FEF3C7",
  infoSoft: "#DBEAFE",
  primarySoft: "#CCFBF1",
} as const;

export const darkColors = {
  background: "#070B18",
  foreground: "#E9EEF7",
  card: "#111B3D",
  cardForeground: "#E9EEF7",
  primary: "#D9A441",
  primaryForeground: "#070B18",
  muted: "#0F1730", // soft surface fill (JS style=); CSS text muted is mutedForeground
  mutedForeground: "#B8C0CC",
  /* Matches HeroUI `--accent` / Hostylia brand primary (gold). */
  accent: "#D9A441",
  accentForeground: "#070B18",
  border: "#263247",
  destructive: "#F87171",
  success: "#34D399",
  warning: "#FBBF24",
  info: "#60A5FA",
  warningForeground: "#070B18",
  successSoft: "#064E3B",
  destructiveSoft: "#7F1D1D",
  warningSoft: "#78350F",
  infoSoft: "#1E3A5F",
  primarySoft: "#3D3014",
} as const;

export type ThemeColors = {
  background: string;
  foreground: string;
  card: string;
  cardForeground: string;
  primary: string;
  primaryForeground: string;
  muted: string;
  mutedForeground: string;
  accent: string;
  accentForeground: string;
  border: string;
  destructive: string;
  success: string;
  warning: string;
  info: string;
  warningForeground: string;
  successSoft: string;
  destructiveSoft: string;
  warningSoft: string;
  infoSoft: string;
  primarySoft: string;
};

/** @deprecated Prefer useThemeColors() for theme-aware values. */
export const colors: ThemeColors = lightColors;

export function resolveThemeColors(theme: string | undefined | null): ThemeColors {
  return theme === "dark" ? darkColors : lightColors;
}
