/**
 * Hostylia design tokens: the single typed source for every theme value the
 * app needs in JavaScript (native tab tints, StatusBar, charts, SF Symbol
 * tints, icon colours, gradients).
 *
 * ─── How the pieces fit ──────────────────────────────────────────────────
 * - `/global.css` declares the same palette as CSS variables for Uniwind
 *   (`--color-<kebab-key>` in `@variant light` / `@variant dark`), which is
 *   what `className="bg-card text-foreground"` resolves against. It also maps
 *   HeroUI Native's raw variables (`--background`, `--accent`, `--field-*`…).
 * - This file holds the identical hex values for code that cannot take a
 *   className. `scripts/check-theme-tokens.mjs` fails when the two drift:
 *   run `node scripts/check-theme-tokens.mjs` after editing either file.
 * - Read values in components with `useThemeColors()` / `useNavColors()`
 *   (`src/theme/use-theme-colors.ts`). Status tones live in
 *   `src/theme/status.ts`; the type scale in `src/theme/typography.ts`.
 *
 * ─── Source ──────────────────────────────────────────────────────────────
 * Ported 2026-12-07 from the web app `hostylia-residence-hub/src/styles.css`
 * (`:root` = light, `.dark` = dark). Web names map 1:1 except where HeroUI
 * Native needs the name for something else:
 *
 * | web token        | mobile key / class                 | why                                   |
 * |------------------|------------------------------------|---------------------------------------|
 * | `--muted` (fill) | `default` → `bg-default`           | HeroUI uses `--muted` as TEXT colour  |
 * | `--muted-fg`     | `mutedForeground` → `text-muted-foreground` (= `text-muted`) |    |
 * | `--accent` (hover surface) | `subtle` → `bg-subtle`   | HeroUI `--accent` = primary buttons   |
 * | `--primary`      | `primary`, and HeroUI `accent`     | same brand colour drives HeroUI CTAs  |
 *
 * Dark mode follows the web exactly: navy ground, indigo-deep cards and the
 * brightened brand TEAL primary (the old mobile gold primary is retired).
 *
 * ─── Rules ───────────────────────────────────────────────────────────────
 * - No raw hex anywhere else in the app (except `/global.css`). Add a token.
 * - Status = colour + icon, always (`src/theme/status.ts`).
 * - `brandTeal` / `brandCyan` / `brandGradient` are for the brand mark and
 *   the occupancy visual only. Never a status, never a button fill.
 * - `brandGreen*` / `mint` are the web auth/marketing emerald. Decorative or
 *   auth-shell CTA only, never a status.
 * - `chartCat*` are categorical series colours. Never status.
 *
 * This module must stay import-free plain data (the checker script loads it
 * with Node's type stripping, outside Metro and the `@/` alias).
 */

export type ColorScheme = "light" | "dark";

/** Every semantic colour, light and dark. Keys are camelCase CSS names. */
export type Palette = {
  /* Grounds and surfaces */
  background: string;
  foreground: string;
  card: string;
  cardForeground: string;
  popover: string;
  popoverForeground: string;
  surface: string;
  surfaceForeground: string;
  surfaceSecondary: string;
  surfaceSecondaryForeground: string;
  surfaceTertiary: string;
  surfaceTertiaryForeground: string;
  overlay: string;
  overlayForeground: string;
  /** Soft neutral fill (web `--muted`). Class: `bg-default`. */
  default: string;
  defaultForeground: string;
  /** Quiet raised/pressed surface (web `--accent`). Class: `bg-subtle`. */
  subtle: string;
  subtleForeground: string;

  /* Brand + text */
  primary: string;
  primaryForeground: string;
  secondary: string;
  secondaryForeground: string;
  /** Secondary text. CSS `--color-muted` (HeroUI) carries the same value. */
  mutedForeground: string;
  /** HeroUI primary-button colour. Equal to `primary`. */
  accent: string;
  accentForeground: string;
  destructive: string;
  destructiveForeground: string;

  /* Lines and focus */
  border: string;
  input: string;
  ring: string;
  separator: string;

  /* HeroUI form fields + segmented control (raw vars only, no --color-*) */
  field: string;
  fieldForeground: string;
  fieldPlaceholder: string;
  fieldBorder: string;
  segment: string;
  segmentForeground: string;

  /* Solid status colours (fills with their foregrounds) */
  success: string;
  successForeground: string;
  warning: string;
  warningForeground: string;
  info: string;
  infoForeground: string;
  /** Non-status highlight (violet), e.g. "new" or category emphasis. */
  neutralAccent: string;
  neutralAccentForeground: string;

  /* Status tones: fg = text/icon, bg = soft fill, border = hairline */
  toneSuccess: string;
  toneSuccessBg: string;
  toneSuccessBorder: string;
  toneWarning: string;
  toneWarningBg: string;
  toneWarningBorder: string;
  toneDanger: string;
  toneDangerBg: string;
  toneDangerBorder: string;
  toneInfo: string;
  toneInfoBg: string;
  toneInfoBorder: string;
  toneNeutral: string;
  toneNeutralBg: string;
  toneNeutralBorder: string;
  toneBrand: string;
  toneBrandBg: string;
  toneBrandBorder: string;

  /* Bed status (always with an icon) */
  bedVacant: string;
  bedOccupied: string;
  bedMaintenance: string;
  bedBlocked: string;

  /* Categorical chart series (never status) */
  chartCat1: string;
  chartCat2: string;
  chartCat3: string;

  /* Decorative brand (brand mark + occupancy visual only) */
  brandTeal: string;
  brandCyan: string;
  /* Web auth/marketing emerald (decorative / auth-shell CTA only) */
  brandGreen: string;
  brandGreenStrong: string;
  brandGreenForeground: string;
  brandGreenSoft: string;
  mint: string;

  /* Glass + overlays (GlassSurface fallbacks, modal scrim). Translucent. */
  /** Tonal wash over the blur on Android / pre-26 iOS / Reduce Transparency. */
  glassWash: string;
  /** Hairline around glass surfaces. */
  glassBorder: string;
  /** Dim layer behind sheets and dialogs. */
  scrim: string;
};

export type PaletteKey = keyof Palette;

/*
 * Tone alpha suffixes (8-digit hex): light bg 10% (= web `bg-success/10`),
 * border 25%; dark bg 15%, border 30% so tints still read on navy.
 * Light tone TEXT for success/warning/danger is one shade darker than the
 * solid (green-800 / amber-800 / red-700): the web's `text-success` on
 * `bg-success/10` is only 3.9–4.4:1, these reach 5.2–6.2:1 (WCAG AA) on both
 * card and background. Dark tones are 5.0–9.0:1 as-is.
 */
const light: Palette = {
  background: "#f6f8f8",
  foreground: "#0a141e",
  card: "#ffffff",
  cardForeground: "#0a141e",
  popover: "#ffffff",
  popoverForeground: "#0a141e",
  surface: "#ffffff",
  surfaceForeground: "#0a141e",
  surfaceSecondary: "#f0f3f3",
  surfaceSecondaryForeground: "#0a141e",
  surfaceTertiary: "#e7ecec",
  surfaceTertiaryForeground: "#0a141e",
  overlay: "#ffffff",
  overlayForeground: "#0a141e",
  default: "#e7ecec",
  defaultForeground: "#0a141e",
  subtle: "#dfebeb",
  subtleForeground: "#0a141e",

  primary: "#00696f",
  primaryForeground: "#ffffff",
  secondary: "#00609c",
  secondaryForeground: "#ffffff",
  mutedForeground: "#4a5a64",
  accent: "#00696f",
  accentForeground: "#ffffff",
  destructive: "#dc2626",
  destructiveForeground: "#ffffff",

  border: "#d2dbde",
  input: "#bfcbcf",
  ring: "#00d8cc",
  separator: "#d2dbde",

  field: "#ffffff",
  fieldForeground: "#0a141e",
  fieldPlaceholder: "#4a5a64",
  fieldBorder: "#bfcbcf",
  segment: "#ffffff",
  segmentForeground: "#0a141e",

  success: "#15803d",
  successForeground: "#ffffff",
  warning: "#b45309",
  warningForeground: "#ffffff",
  info: "#00609c",
  infoForeground: "#ffffff",
  neutralAccent: "#6d28d9",
  neutralAccentForeground: "#ffffff",

  toneSuccess: "#166534",
  toneSuccessBg: "#15803d1a",
  toneSuccessBorder: "#15803d40",
  toneWarning: "#92400e",
  toneWarningBg: "#b453091a",
  toneWarningBorder: "#b4530940",
  toneDanger: "#b91c1c",
  toneDangerBg: "#dc26261a",
  toneDangerBorder: "#dc262640",
  toneInfo: "#00609c",
  toneInfoBg: "#00609c1a",
  toneInfoBorder: "#00609c40",
  toneNeutral: "#4a5a64",
  toneNeutralBg: "#e7ecec",
  toneNeutralBorder: "#d2dbde",
  toneBrand: "#00696f",
  toneBrandBg: "#00696f1a",
  toneBrandBorder: "#00696f40",

  bedVacant: "#8a98a0",
  bedOccupied: "#15803d",
  bedMaintenance: "#b45309",
  bedBlocked: "#dc2626",

  chartCat1: "#0e6ba8",
  chartCat2: "#6d28d9",
  chartCat3: "#b8842e",

  brandTeal: "#00b4b4",
  brandCyan: "#00d8cc",
  brandGreen: "#0f7a55",
  brandGreenStrong: "#0a5f42",
  brandGreenForeground: "#ffffff",
  brandGreenSoft: "#e2f4ea",
  mint: "#eaf6f0",

  glassWash: "#f0f3f3d9",
  glassBorder: "#0a141e1a",
  scrim: "#0a141e3d",
};

const dark: Palette = {
  background: "#070b18",
  foreground: "#e9eef7",
  card: "#111b3d",
  cardForeground: "#e9eef7",
  popover: "#111b3d",
  popoverForeground: "#e9eef7",
  surface: "#111b3d",
  surfaceForeground: "#e9eef7",
  surfaceSecondary: "#0f1730",
  surfaceSecondaryForeground: "#e9eef7",
  surfaceTertiary: "#17223f",
  surfaceTertiaryForeground: "#e9eef7",
  overlay: "#111b3d",
  overlayForeground: "#e9eef7",
  default: "#0f1730",
  defaultForeground: "#e9eef7",
  subtle: "#17223f",
  subtleForeground: "#e9eef7",

  primary: "#2cc9c0",
  primaryForeground: "#04161a",
  secondary: "#0e6ba8",
  secondaryForeground: "#ffffff",
  mutedForeground: "#b8c0cc",
  accent: "#2cc9c0",
  accentForeground: "#04161a",
  destructive: "#f87171",
  destructiveForeground: "#070b18",

  border: "#263247",
  input: "#263247",
  ring: "#5eead4",
  separator: "#263247",

  field: "#0f1730",
  fieldForeground: "#e9eef7",
  fieldPlaceholder: "#b8c0cc",
  fieldBorder: "#263247",
  segment: "#17223f",
  segmentForeground: "#e9eef7",

  success: "#34d399",
  successForeground: "#070b18",
  warning: "#fbbf24",
  warningForeground: "#070b18",
  info: "#60a5fa",
  infoForeground: "#070b18",
  neutralAccent: "#a78bfa",
  neutralAccentForeground: "#070b18",

  toneSuccess: "#34d399",
  toneSuccessBg: "#34d39926",
  toneSuccessBorder: "#34d3994d",
  toneWarning: "#fbbf24",
  toneWarningBg: "#fbbf2426",
  toneWarningBorder: "#fbbf244d",
  toneDanger: "#f87171",
  toneDangerBg: "#f8717126",
  toneDangerBorder: "#f871714d",
  toneInfo: "#60a5fa",
  toneInfoBg: "#60a5fa26",
  toneInfoBorder: "#60a5fa4d",
  toneNeutral: "#b8c0cc",
  toneNeutralBg: "#17223f",
  toneNeutralBorder: "#263247",
  toneBrand: "#2cc9c0",
  toneBrandBg: "#2cc9c026",
  toneBrandBorder: "#2cc9c04d",

  bedVacant: "#8a98a0",
  bedOccupied: "#34d399",
  bedMaintenance: "#fbbf24",
  bedBlocked: "#f87171",

  chartCat1: "#2a6fbf",
  chartCat2: "#a184ee",
  chartCat3: "#c38d2f",

  brandTeal: "#00b4b4",
  brandCyan: "#00d8cc",
  brandGreen: "#3fcf98",
  brandGreenStrong: "#2aa678",
  brandGreenForeground: "#04140d",
  brandGreenSoft: "#11302a",
  mint: "#0b1428",

  glassWash: "#0f1730d9",
  glassBorder: "#ffffff1f",
  scrim: "#00000066",
};

export const palette: Readonly<Record<ColorScheme, Readonly<Palette>>> = { light, dark };

/**
 * Palette keys that exist only as HeroUI raw variables in global.css (no
 * `--color-*` utility), and the raw HeroUI variable → palette key bridge.
 * Used by the checker script; documents what HeroUI reads.
 */
export const rawOnlyKeys: readonly PaletteKey[] = [
  "field",
  "fieldForeground",
  "fieldPlaceholder",
  "fieldBorder",
  "segment",
  "segmentForeground",
];

export const herouiVarMap: Readonly<Record<string, PaletteKey>> = {
  "--background": "background",
  "--foreground": "foreground",
  "--surface": "surface",
  "--surface-foreground": "surfaceForeground",
  "--surface-secondary": "surfaceSecondary",
  "--surface-secondary-foreground": "surfaceSecondaryForeground",
  "--surface-tertiary": "surfaceTertiary",
  "--surface-tertiary-foreground": "surfaceTertiaryForeground",
  "--overlay": "overlay",
  "--overlay-foreground": "overlayForeground",
  "--muted": "mutedForeground",
  "--default": "default",
  "--default-foreground": "defaultForeground",
  "--accent": "accent",
  "--accent-foreground": "accentForeground",
  "--field-background": "field",
  "--field-foreground": "fieldForeground",
  "--field-placeholder": "fieldPlaceholder",
  "--field-border": "fieldBorder",
  "--success": "success",
  "--success-foreground": "successForeground",
  "--warning": "warning",
  "--warning-foreground": "warningForeground",
  "--danger": "destructive",
  "--danger-foreground": "destructiveForeground",
  "--segment": "segment",
  "--segment-foreground": "segmentForeground",
  "--border": "border",
  "--separator": "separator",
  "--focus": "primary",
  "--link": "primary",
};

/** Extra `--color-*` names in global.css that alias a palette key. */
export const cssColorAliases: Readonly<Record<string, PaletteKey>> = {
  /* HeroUI secondary text (Typography color="muted", placeholders). */
  "--color-muted": "mutedForeground",
};

/* ─── Derived native-chrome colours ───────────────────────────────────── */

/** Colours for NativeTabs, Stack headers and the status bar. */
export type NavColors = {
  /** Selected tab icon/label (iOS tint, Android active colour). */
  tint: string;
  /** Unselected tab icon/label. */
  inactiveTint: string;
  /** Android Material 3 navigation bar container. iOS uses system glass. */
  barBackground: string;
  /** Android Material 3 active-indicator pill. */
  indicator: string;
  /** Android ripple. */
  ripple: string;
  badgeBackground: string;
  badgeText: string;
  /**
   * iOS tab badge fill. iOS always draws WHITE badge text (`badgeTextColor`
   * is Android/web only), so this must hold white at AA in both schemes:
   * red-600 is 4.8:1. The dark `destructive` (#f87171) would be 2.8:1.
   */
  iosBadgeBackground: string;
  /** Stack header (when not transparent) and screen ground. */
  headerBackground: string;
  headerTint: string;
  headerTitle: string;
  /** expo-status-bar `style`: icon colour, the opposite of the ground. */
  statusBarStyle: "light" | "dark";
};

export const navColors: Readonly<Record<ColorScheme, Readonly<NavColors>>> = {
  light: {
    tint: light.primary,
    inactiveTint: light.mutedForeground,
    barBackground: light.surfaceSecondary,
    indicator: "#00696f29",
    ripple: "#00696f1f",
    badgeBackground: light.destructive,
    badgeText: light.destructiveForeground,
    iosBadgeBackground: light.destructive,
    headerBackground: light.background,
    headerTint: light.primary,
    headerTitle: light.foreground,
    statusBarStyle: "dark",
  },
  dark: {
    tint: dark.primary,
    inactiveTint: dark.mutedForeground,
    barBackground: dark.surfaceSecondary,
    indicator: "#2cc9c033",
    ripple: "#2cc9c01f",
    badgeBackground: dark.destructive,
    badgeText: dark.destructiveForeground,
    iosBadgeBackground: light.destructive,
    headerBackground: dark.background,
    headerTint: dark.primary,
    headerTitle: dark.foreground,
    statusBarStyle: "light",
  },
};

/**
 * Brand gradient stops (start → end). Brand mark and occupancy visual ONLY.
 * Light: deep teal → brand teal (the existing login CTA stops).
 * Dark: brand teal → brand cyan, so it stays luminous on navy.
 */
export const brandGradient: Readonly<Record<ColorScheme, readonly [string, string]>> = {
  light: [light.primary, light.brandTeal],
  dark: [dark.brandTeal, dark.brandCyan],
};

/**
 * QR code modules. Pure black on pure white in BOTH themes: gate scanners
 * need maximum contrast and a light quiet zone, so a QR never follows dark
 * mode (it sits on its own white tile inside a themed card).
 */
export const qrColors = { module: "#000000", background: "#FFFFFF" } as const;

/** Categorical chart series in order (never status). */
export function chartSeries(scheme: ColorScheme): readonly [string, string, string] {
  const p = palette[scheme];
  return [p.chartCat1, p.chartCat2, p.chartCat3];
}

/* ─── Shape ───────────────────────────────────────────────────────────── */

/**
 * Corner radii in dp for JS-styled surfaces. `card` and `sheet` match the
 * global.css `rounded-card` / `rounded-sheet` utilities. The CSS
 * `--radius-sm|md|lg` are rem-based (Uniwind rem is 14px in metro.config.js)
 * and are not mirrored here.
 */
export const radius = {
  sm: 8,
  md: 10,
  lg: 12,
  xl: 16,
  /** Cards and grouped sections. */
  card: 20,
  /** Bottom sheets and modals (top corners). */
  sheet: 28,
  pill: 999,
} as const;

/** Minimum touch target (Apple HIG 44pt; Material 48dp is met with hitSlop). */
export const MIN_TOUCH_TARGET = 44;

/* ─── Illustrations ──────────────────────────────────────────────────── */

/**
 * Inks for the hand-drawn SVG illustrations (src/components/illustrations).
 * Light keeps the original artwork values; dark maps each ink onto the
 * navy surfaces so an illustration never shows as a white slab in dark mode.
 * `accentBright` / `glow` are the decorative brand teal/cyan: artwork only,
 * never a status or a button.
 */
export type IllustrationColors = {
  /** Paper, receipt and card bodies. */
  paper: string;
  /** Outlines and placeholder text lines. */
  line: string;
  /** Soft background washes (plates, door frames). */
  wash: string;
  /** Dark ink (QR modules, shadows). */
  ink: string;
  /** Secondary ink (cutlery, small details). */
  inkMuted: string;
  /** Main brand ink. */
  accent: string;
  accentBright: string;
  glow: string;
  /** Windows, ticks and highlights drawn on top of the accent inks. */
  onAccent: string;
};

export const illustrationColors: Readonly<Record<ColorScheme, Readonly<IllustrationColors>>> = {
  light: {
    paper: light.card,
    line: "#dce4e7",
    wash: light.surfaceSecondary,
    ink: light.foreground,
    inkMuted: "#51606b",
    accent: light.primary,
    accentBright: light.brandTeal,
    glow: light.brandCyan,
    onAccent: "#ffffff",
  },
  dark: {
    paper: dark.card,
    line: dark.border,
    wash: dark.surfaceTertiary,
    ink: dark.foreground,
    inkMuted: dark.mutedForeground,
    accent: dark.primary,
    accentBright: dark.brandTeal,
    glow: dark.brandCyan,
    onAccent: dark.primaryForeground,
  },
};

/* ─── Media overlays ──────────────────────────────────────────────────── */

/**
 * Chrome drawn over a camera preview or a photo. The media underneath is
 * not themed, so these stay the same in light and dark: a black scrim with
 * white content (e.g. the gate scanner direction toggle, the avatar upload
 * spinner veil).
 */
export const mediaOverlay = {
  /** Ground behind a full-screen camera preview while it starts. */
  backdrop: "#000000",
  /** Unselected controls over a camera preview. */
  scrim: "#00000080",
  /** Light veil over a photo while it uploads. */
  scrimSoft: "#00000040",
  /** Text and icons on the scrim. */
  foreground: "#ffffff",
} as const;

/* ─── Printed documents ───────────────────────────────────────────────── */

/**
 * Receipt and invoice PDFs (expo-print). Paper is always white, so these
 * never follow dark mode. Same ink as web `src/lib/finance-pdf.ts` (INK,
 * MUTED, RULE, SOFT, ACCENT, GOOD, BAD), so a document looks the same
 * whichever app printed it.
 */
export const printColors = {
  paper: "#ffffff",
  ink: "#111827",
  muted: "#64748b",
  rule: "#e2e8f0",
  soft: "#f8fafc",
  accent: "#0f5e59",
  good: "#15803d",
  bad: "#b91c1c",
} as const;

/* ─── Liquid Glass shell (startup + student home) ─────────────────────── */

/**
 * The 2026-12 "next level" redesign: an airy blue ambient ground, frosted
 * content cards and a Liquid Glass navigation layer (tab bar, header bell).
 * Values are sampled from the approved light / dark mockups. Used by the
 * Liquid Glass kit (`src/design/LiquidGlass.tsx`, `src/design/glass/*`, the
 * shared `Sheet`), `StartupScreen` and `GlassTabBar`; screens not yet
 * redesigned keep the semantic palette above.
 */
export type GlassUiColors = {
  /** Ambient ground: vertical gradient stops + soft corner glows. */
  groundTop: string;
  groundMid: string;
  groundBottom: string;
  glowA: string;
  glowB: string;
  /** Text on the ground and on frosted cards. */
  ink: string;
  inkSecondary: string;
  inkTertiary: string;
  /** Frosted content card: fill, top sheen, rim, shadow. */
  cardFill: string;
  cardSheen: string;
  cardRim: string;
  cardShadow: string;
  /** Thin vertical divider inside row cards. */
  divider: string;
  /** Icon wells + their glyphs. */
  wellBlue: string;
  wellBlueInk: string;
  wellMint: string;
  wellMintInk: string;
  /** Quick action glyphs. */
  actionPass: string;
  actionIssue: string;
  actionLeave: string;
  actionNotices: string;
  actionKyc: string;
  /** Secondary pill buttons ("View menu", "Request"). */
  pillFill: string;
  pillRim: string;
  pillInk: string;
  /** Fees hero card. */
  heroFrom: string;
  heroVia: string;
  heroTo: string;
  heroWave: string;
  heroWaveSoft: string;
  heroRim: string;
  heroInk: string;
  heroButtonFill: string;
  heroButtonInk: string;
  heroChipFill: string;
  heroChipInk: string;
  heroDangerChipFill: string;
  heroDangerChipInk: string;
  heroSuccessChipFill: string;
  heroSuccessChipInk: string;
  /** Unread / alert dot (bell). */
  alertDot: string;
  /** Navigation-layer glass fill without a live blur (Android, older iOS). */
  navFill: string;
  /** Tab bar. */
  tabActiveFill: string;
  tabActiveInk: string;
  tabInk: string;
  tabCenterFill: string;
  tabCenterInk: string;
  tabBadge: string;
  tabBadgeInk: string;
  /** Startup screen. */
  startupGround: string;
  startupGlow: string;
  startupShapeFill: string;
  startupShapeRim: string;
  startupTrack: string;
  startupBarFrom: string;
  startupBarTo: string;
  startupInk: string;
  /** Accent glyphs on glass (form label icons, detail row icons, notes). */
  accentInk: string;
  /** Bottom sheet ground: vertical gradient, top rim + glow, corner streak, grabber. */
  sheetGroundTop: string;
  sheetGroundBottom: string;
  sheetRim: string;
  sheetGlow: string;
  sheetStreak: string;
  sheetGrabber: string;
  /** Glass form fields (input, select, picker buttons). */
  fieldFill: string;
  fieldRim: string;
  fieldRimFocus: string;
  fieldPlaceholder: string;
  /** Primary glow button, "aqua" tone (sheets): gradient stops, glow, label. */
  buttonAquaFrom: string;
  buttonAquaTo: string;
  buttonAquaGlow: string;
  /** Primary glow button, "brand" tone (sign in): gradient stops, glow. */
  buttonBrandFrom: string;
  buttonBrandTo: string;
  buttonBrandGlow: string;
  /** Label on either glow button tone + the white top highlight. */
  buttonInk: string;
  buttonSheen: string;
  /** Text links ("Forgot password?", "Sign in with OTP"). */
  linkInk: string;
  /** Destructive outline button (Sign out) + field errors. */
  dangerFill: string;
  dangerRim: string;
  dangerInk: string;
  dangerGlow: string;
  /** Star rating. */
  starFill: string;
  starGlow: string;
  starOutline: string;
  /** Switch. */
  switchTrackOn: string;
  switchTrackOff: string;
  switchThumb: string;
  /** Checkbox: checked fill + check glyph (unchecked uses the field fill / rim). */
  checkboxOn: string;
  checkboxCheck: string;
  /** Chips: success (Verified / Allocated), info (Dark), neutral glass (dates, times). */
  chipSuccessFill: string;
  chipSuccessInk: string;
  chipInfoFill: string;
  chipInfoInk: string;
  chipNeutralFill: string;
  chipNeutralRim: string;
  chipNeutralInk: string;
  /** Dashed "Add photo" tile rim. */
  dashedRim: string;
};

export const glassUi: Readonly<Record<ColorScheme, Readonly<GlassUiColors>>> = {
  light: {
    groundTop: "#e4f0fd",
    groundMid: "#eaf5fe",
    groundBottom: "#c8eafd",
    glowA: "#cdeffc",
    glowB: "#d9e6ff",
    ink: "#0b1f44",
    inkSecondary: "#4a586e",
    inkTertiary: "#5d6b82",
    cardFill: "#ffffff6b",
    cardSheen: "#ffffffb3",
    cardRim: "#ffffffd9",
    cardShadow: "#4a7fb52e",
    divider: "#a9c3dd",
    wellBlue: "#cdeefc",
    wellBlueInk: "#1d4f91",
    wellMint: "#cff3ec",
    wellMintInk: "#0f8a6a",
    actionPass: "#0e8fa0",
    actionIssue: "#2563eb",
    actionLeave: "#0f766e",
    actionNotices: "#6d3bef",
    actionKyc: "#c2410c",
    pillFill: "#d6eafe",
    pillRim: "#ffffffcc",
    pillInk: "#1257d6",
    heroFrom: "#0b2f73",
    heroVia: "#0b4cb4",
    heroTo: "#0b72f0",
    heroWave: "#3fe3f0",
    heroWaveSoft: "#7fd6ff",
    heroRim: "#9fd4ff99",
    heroInk: "#ffffff",
    heroButtonFill: "#eef5ff",
    heroButtonInk: "#0b2470",
    heroChipFill: "#f6e3ae",
    heroChipInk: "#5b4100",
    heroDangerChipFill: "#ffd6d6",
    heroDangerChipInk: "#8f1111",
    heroSuccessChipFill: "#c9f5dd",
    heroSuccessChipInk: "#0b5b33",
    alertDot: "#ff2d5f",
    navFill: "#eaf4fdf7",
    tabActiveFill: "#cfe3fd",
    tabActiveInk: "#0057ff",
    tabInk: "#1a2b45",
    tabCenterFill: "#e3f3fe",
    tabCenterInk: "#073e75",
    tabBadge: "#ff2d5f",
    tabBadgeInk: "#ffffff",
    startupGround: "#f3f8fe",
    startupGlow: "#c4ecfc",
    startupShapeFill: "#dceefb",
    startupShapeRim: "#ffffff",
    startupTrack: "#dcebfa",
    startupBarFrom: "#1e7bf0",
    startupBarTo: "#22e3f5",
    startupInk: "#1d2b45",
    accentInk: "#0b74c9",
    sheetGroundTop: "#f7fbff",
    sheetGroundBottom: "#e2effc",
    sheetRim: "#ffffffe6",
    sheetGlow: "#7fc8f04d",
    sheetStreak: "#9fe3fb",
    sheetGrabber: "#4aa8e8",
    fieldFill: "#ffffff8c",
    fieldRim: "#9fb3cc",
    fieldRimFocus: "#1e7bf0",
    fieldPlaceholder: "#66758c",
    buttonAquaFrom: "#8fe1ff",
    buttonAquaTo: "#3fa9f5",
    buttonAquaGlow: "#3fa9f566",
    buttonBrandFrom: "#0a6cff",
    buttonBrandTo: "#1ef0fa",
    buttonBrandGlow: "#1ec8fa66",
    buttonInk: "#061a3d",
    buttonSheen: "#ffffff99",
    linkInk: "#1a3ad6",
    dangerFill: "#ffffff8c",
    dangerRim: "#e5484d",
    dangerInk: "#c62828",
    dangerGlow: "#e5484d40",
    starFill: "#f5a524",
    starGlow: "#f5a52466",
    starOutline: "#6b7a90",
    switchTrackOn: "#1e7bf0",
    switchTrackOff: "#c5d3e3",
    switchThumb: "#ffffff",
    checkboxOn: "#1a3ad6",
    checkboxCheck: "#ffffff",
    chipSuccessFill: "#c9f5dd",
    chipSuccessInk: "#0b5b33",
    chipInfoFill: "#cdeefc",
    chipInfoInk: "#0b4f7a",
    chipNeutralFill: "#ffffff99",
    chipNeutralRim: "#ffffffe6",
    chipNeutralInk: "#1d3a5f",
    dashedRim: "#4aa8e8",
  },
  dark: {
    groundTop: "#021632",
    groundMid: "#020f24",
    groundBottom: "#00040f",
    glowA: "#0a4a7a",
    glowB: "#0b2f6b",
    ink: "#f2f5fa",
    inkSecondary: "#9db7d2",
    inkTertiary: "#b7c6d8",
    cardFill: "#12305666",
    cardSheen: "#3f7fc02e",
    cardRim: "#4f86bd59",
    cardShadow: "#00000066",
    divider: "#2e4d6e",
    wellBlue: "#123e5e",
    wellBlueInk: "#cfe9ff",
    wellMint: "#0c4645",
    wellMintInk: "#4be3b5",
    actionPass: "#5ee6f0",
    actionIssue: "#5b9bff",
    actionLeave: "#5ee0c9",
    actionNotices: "#a08bfa",
    actionKyc: "#fdba74",
    pillFill: "#163a63",
    pillRim: "#2c6ba8",
    pillInk: "#5aa9f2",
    heroFrom: "#041d4a",
    heroVia: "#0638a8",
    heroTo: "#0a5cf0",
    heroWave: "#2fe0f0",
    heroWaveSoft: "#4fa8ff",
    heroRim: "#4fd8ffb3",
    heroInk: "#ffffff",
    heroButtonFill: "#8fc2f2",
    heroButtonInk: "#061a57",
    heroChipFill: "#fbebae",
    heroChipInk: "#5b4100",
    heroDangerChipFill: "#ffc9c9",
    heroDangerChipInk: "#7f0f0f",
    heroSuccessChipFill: "#bff3d6",
    heroSuccessChipInk: "#0b5b33",
    alertDot: "#f56178",
    navFill: "#0a2140fa",
    tabActiveFill: "#0f3a75",
    tabActiveInk: "#3b9bff",
    tabInk: "#d6dee8",
    tabCenterFill: "#2f6595",
    tabCenterInk: "#ffffff",
    tabBadge: "#f56178",
    tabBadgeInk: "#ffffff",
    startupGround: "#040e1e",
    startupGlow: "#0a5a72",
    startupShapeFill: "#0a2440",
    startupShapeRim: "#1e6aa0",
    startupTrack: "#13294a",
    startupBarFrom: "#1e7bf0",
    startupBarTo: "#22e3f5",
    startupInk: "#c9d3e0",
    accentInk: "#4fd6f0",
    sheetGroundTop: "#0c2c55",
    sheetGroundBottom: "#061a35",
    sheetRim: "#46c8f5b3",
    sheetGlow: "#3fd3ff4d",
    sheetStreak: "#3fe0ff",
    sheetGrabber: "#5cc8f0",
    fieldFill: "#0f2e5466",
    fieldRim: "#3f72a8",
    fieldRimFocus: "#4fd6f0",
    fieldPlaceholder: "#8ea4bf",
    buttonAquaFrom: "#a6ecff",
    buttonAquaTo: "#4fb6f7",
    buttonAquaGlow: "#38bdf880",
    buttonBrandFrom: "#0a6cff",
    buttonBrandTo: "#19ecfa",
    buttonBrandGlow: "#19c8fa80",
    buttonInk: "#061a3d",
    buttonSheen: "#ffffffb3",
    linkInk: "#22d3ee",
    dangerFill: "#2a10244d",
    dangerRim: "#ff6b7a",
    dangerInk: "#ff7a85",
    dangerGlow: "#ff4d6d66",
    starFill: "#fbbf24",
    starGlow: "#f59e0b99",
    starOutline: "#e6eef8",
    switchTrackOn: "#22c6ee",
    switchTrackOff: "#1f3a5c",
    switchThumb: "#ffffff",
    checkboxOn: "#22d3ee",
    checkboxCheck: "#04101f",
    chipSuccessFill: "#4be3b5",
    chipSuccessInk: "#04261c",
    chipInfoFill: "#5cd0f5",
    chipInfoInk: "#04203a",
    chipNeutralFill: "#16406a99",
    chipNeutralRim: "#4f86bd80",
    chipNeutralInk: "#dbe7f5",
    dashedRim: "#4fd6f0",
  },
};
