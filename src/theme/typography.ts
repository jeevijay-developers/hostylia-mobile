/**
 * Type scale: the iOS Human Interface Guidelines text styles (default
 * Dynamic Type size), rendered in the SYSTEM font: SF Pro on iOS, Roboto on
 * Android. No custom font family is set, so the platform face, optical
 * sizing and Dynamic Type / Android font scale all apply. (Fraunces is no
 * longer used for titles; the brand mark is an image, see BrandLockup.)
 *
 * Use it via:
 * - `<Text variant="headline">` from `@/design/Text` (preferred), or
 * - the matching Uniwind utilities declared in global.css `@theme`
 *   (`text-large-title`, `text-title1` … `text-caption2`), which set size,
 *   line height and weight together, or
 * - `typeScale.body` as a style object for native props that need numbers
 *   (e.g. Stack `headerLargeTitleStyle`).
 *
 * Values are dp; RN scales them with the user's font size setting
 * (`allowFontScaling` is on by default, keep it on).
 * Keep in sync with the `--text-*` block in /global.css.
 */

export type TypeVariant =
  | "largeTitle"
  | "title1"
  | "title2"
  | "title3"
  | "headline"
  | "body"
  | "callout"
  | "subhead"
  | "footnote"
  | "caption1"
  | "caption2";

export type TypeStyle = {
  fontSize: number;
  lineHeight: number;
  fontWeight: "400" | "500" | "600" | "700";
};

export const typeScale: Readonly<Record<TypeVariant, Readonly<TypeStyle>>> = {
  largeTitle: { fontSize: 27.2, lineHeight: 32.8, fontWeight: "700" },
  title1: { fontSize: 22.4, lineHeight: 27.2, fontWeight: "700" },
  title2: { fontSize: 17.6, lineHeight: 22.4, fontWeight: "700" },
  title3: { fontSize: 16, lineHeight: 20, fontWeight: "600" },
  headline: { fontSize: 13.6, lineHeight: 17.6, fontWeight: "600" },
  body: { fontSize: 13.6, lineHeight: 17.6, fontWeight: "400" },
  callout: { fontSize: 12.8, lineHeight: 16.8, fontWeight: "400" },
  subhead: { fontSize: 12, lineHeight: 16, fontWeight: "400" },
  footnote: { fontSize: 10.4, lineHeight: 14.4, fontWeight: "400" },
  caption1: { fontSize: 9.6, lineHeight: 12.8, fontWeight: "400" },
  caption2: { fontSize: 8.8, lineHeight: 10.4, fontWeight: "400" },
};

/**
 * Uniwind class per variant. Full literal strings so the Tailwind scanner
 * generates them (never build these names by concatenation).
 */
export const typeClassName: Readonly<Record<TypeVariant, string>> = {
  largeTitle: "text-large-title",
  title1: "text-title1",
  title2: "text-title2",
  title3: "text-title3",
  headline: "text-headline",
  body: "text-body",
  callout: "text-callout",
  subhead: "text-subhead",
  footnote: "text-footnote",
  caption1: "text-caption1",
  caption2: "text-caption2",
};

/** Title variants are announced as headers by screen readers. */
export const headingVariants: ReadonlySet<TypeVariant> = new Set<TypeVariant>([
  "largeTitle",
  "title1",
  "title2",
  "title3",
]);

/**
 * Cap on font scaling per variant so the largest accessibility sizes do not
 * push big titles off-screen. Body text is never capped.
 */
export const maxFontScale: Readonly<Partial<Record<TypeVariant, number>>> = {
  largeTitle: 1.5,
  title1: 1.6,
  title2: 1.8,
};
