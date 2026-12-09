import { extendTailwindMerge } from "tailwind-merge";

/**
 * tailwind-merge taught the app's custom scales (global.css `@theme`), so
 * `text-title1` (a size) and `text-tone-success` (a colour) are not treated
 * as the same group, and `rounded-card` conflicts with `rounded-xl`.
 * Keep in step with the `--text-*` and `--radius-*` names in global.css.
 */
const merge = extendTailwindMerge({
  extend: {
    theme: {
      text: [
        "large-title",
        "title1",
        "title2",
        "title3",
        "headline",
        "body",
        "callout",
        "subhead",
        "footnote",
        "caption1",
        "caption2",
      ],
      radius: ["card", "sheet"],
    },
  },
});

/**
 * Join Uniwind class names; later classes win on conflicts, so a caller's
 * `className` can override a primitive's default padding or radius. Every
 * class must still be a full literal somewhere in source for the scanner
 * (never build `text-tone-${x}`).
 */
export function cx(...parts: ReadonlyArray<string | false | null | undefined>): string {
  return merge(parts.filter((p): p is string => typeof p === "string" && p.length > 0));
}
