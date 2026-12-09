/**
 * Hostylia design system (v2, Phase 1). Import primitives from `@/design`.
 *
 * Material rules (V2-PLAN §5):
 * - Glass (`GlassSurface`) only on the floating navigation layer: headers,
 *   toolbars, floating actions, sheets, toasts. NEVER on content cards.
 * - Content sits on solid tonal surfaces: `Card`, `StatTile`, `ListRow`.
 * - Status is colour + icon: `StatusBadge` / `TonePill` (src/theme/status.ts).
 * - The brand gradient is for the brand mark and the occupancy visual only.
 * - Touch targets ≥ 44pt; icon-only buttons need an accessibilityLabel.
 */
export { MIN_TOUCH_TARGET, useReduceTransparency } from "./accessibility";
export { ActionGrid, type ActionGridProps, type ActionItem } from "./ActionGrid";
export {
  ActivityTimeline,
  type ActivityEvent,
  type ActivityGroup,
  type ActivityTimelineProps,
} from "./ActivityTimeline";
export { Banner, type BannerProps } from "./Banner";
export { Avatar, StorageAvatar, initialsOf, type AvatarProps, type AvatarSize } from "./Avatar";
export { Button, IconButton, type ButtonProps, type IconButtonProps } from "./Button";
export { CapabilityList, type CapabilityItem, type CapabilityListProps } from "./CapabilityList";
export { Card, type CardProps, type CardSurface } from "./Card";
export {
  ChatBubble,
  ChatComposer,
  ChatDayDivider,
  ChatReceipt,
  ChatSuggestion,
  ChatThreadSkeleton,
  chatReceiptIcons,
  type ChatBubbleProps,
  type ChatComposerProps,
} from "./Chat";
export { ChoiceChip, type ChoiceChipProps } from "./ChoiceChip";
export { ContactActions, type ContactAction, type ContactActionsProps } from "./ContactActions";
export { cx } from "./cx";
export { DateField, type DateFieldProps } from "./DateField";
export { DateTimeField, type DateTimeFieldProps } from "./DateTimeField";
export { EmptyState, type EmptyStateAction, type EmptyStateProps } from "./EmptyState";
export { GlassSurface, hasLiquidGlass, type GlassSurfaceProps, type GlassVariant } from "./GlassSurface";
export { ComposerBar, useKeyboardVisible } from "./ComposerBar";
export { SheetScreen, type SheetScreenProps } from "./SheetScreen";
export { haptics, type HapticKind } from "./haptics";
export { IconWell, type IconWellProps } from "./IconWell";
export { APP_ICONS, AppIcon, tabIcon, type AppIconName, type AppIconProps } from "./icons";
export { hasExpoUI } from "./native-ui";
export { KeyValueRow, type KeyValueRowProps } from "./KeyValueRow";
export { ListRow, ListSeparator, type ListRowProps, type SwipeAction } from "./ListRow";
export { LiveIndicator, type LiveIndicatorProps } from "./LiveIndicator";
export { MetricStrip, type MetricStripItem, type MetricStripProps } from "./MetricStrip";
export {
  Screen,
  ScreenRefreshControl,
  ScreenView,
  useScreenBottomPadding,
  useScreenListProps,
  type ScreenBottomInset,
  type ScreenProps,
} from "./Screen";
export { Reveal, enterFromBelow, fadeIn, fadeOut, layoutTransition } from "./Reveal";
export { SectionHeader, type SectionHeaderProps } from "./SectionHeader";
export { SegmentedControl, type SegmentOption, type SegmentedControlProps } from "./SegmentedControl";
export { Sheet, SheetScrollView, type SheetProps } from "./Sheet";
export {
  Skeleton,
  SkeletonCard,
  SkeletonCircle,
  SkeletonListRow,
  SkeletonStatTile,
  SkeletonText,
} from "./Skeleton";
export { StatTile, type StatTileProps, type StatTrend } from "./StatTile";
export { StatusBadge, statusBadgeLabel, type StatusBadgeProps } from "./StatusBadge";
export { StatusHero, type StatusHeroProps } from "./StatusHero";
export { Eyebrow, Text, type TextColor, type TextProps } from "./Text";
export { TextInputField, type TextInputFieldProps } from "./TextInputField";
export { TimeField, type TimeFieldProps } from "./TimeField";
export { Timeline, type TimelineStep, type TimelineStepState } from "./Timeline";
export { GlassToast, useNotify, type NotifyOptions } from "./Toast";
export { TonePill, type PillSize, type TonePillProps } from "./TonePill";
