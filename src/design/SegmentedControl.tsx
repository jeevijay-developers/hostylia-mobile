/**
 * SegmentedControl (web / default build): the JS control. iOS and Android
 * resolve `SegmentedControl.ios.tsx` / `SegmentedControl.android.tsx`,
 * which render the platform's native control. All three share the props
 * in `segmented/types.ts`: `options` (value + translated label), `value`,
 * `onChange`. A selection haptic fires on change.
 */
export { JsSegmentedControl as SegmentedControl } from "./segmented/JsSegmentedControl";
export type { SegmentOption, SegmentedControlProps } from "./segmented/types";
