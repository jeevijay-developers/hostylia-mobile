/**
 * SegmentedControl: `options` (value + translated label), `value`, `onChange`
 * (props in `segmented/types.ts`). One JS control on every platform, so the
 * selection switches without motion. A selection haptic fires on change.
 */
export { JsSegmentedControl as SegmentedControl } from "./segmented/JsSegmentedControl";
export type { SegmentOption, SegmentedControlProps } from "./segmented/types";
