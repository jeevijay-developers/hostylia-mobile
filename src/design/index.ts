/**
 * Hostylia design system (v2, Phase 1). Import primitives from `@/design`.
 *
 * Material rules (V2-PLAN §5):
 * - Glass (`GlassSurface`) only on the floating navigation layer: headers,
 *   toolbars, floating actions, sheets, toasts. NEVER on content cards.
 * - Content sits on solid tonal surfaces: `Card`, `StatTile`, `ListRow`. On
 *   the student ambient ground they draw themselves in the glass look.
 * - Confirmations use `appAlert` (never the native `Alert`).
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
export { AppDialogHost, appAlert, type AppAlertButton } from "./AppDialog";
export { cx } from "./cx";
export { useInsetSurface, type InsetSurface } from "./inset-surface";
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
export {
  AmbientBackground,
  FrostCard,
  FrostPill,
  GateIcon,
  GlassChrome,
  QrGlyph,
  useSvgId,
  type FrostCardProps,
} from "./LiquidGlass";
export { BrandLockup, type BrandLockupProps } from "./BrandLockup";
// Liquid Glass kit (2026-12): content rows, buttons, fields, controls, headers.
export { PAGE_PADDING, useGlassInk, type GlyphComponent } from "./glass/shared";
export {
  GlassCardTitle,
  GlassChevron,
  GlassChip,
  GlassDetailRow,
  GlassDivider,
  GlassIconWell,
  GlassList,
  GlassListItem,
  GlassMediaCard,
  GlassNote,
  GlassRowCard,
  GlassSectionTitle,
  GlassSummaryRow,
  RowPillButton,
  type GlassChipTone,
  type GlassIconWellProps,
  type GlassListItemProps,
  type GlassMediaCardProps,
  type GlassRowCardProps,
} from "./glass/GlassRows";
export { GlassLink, GlowButton, type GlassLinkProps, type GlowButtonProps } from "./glass/GlowButton";
export { GlassCircleButton, type GlassCircleButtonProps } from "./glass/GlassCircleButton";
export { GlassChoiceChip, type GlassChoiceChipProps } from "./glass/GlassChoiceChip";
export {
  GlassFieldIconButton,
  GlassFieldLabel,
  GlassFieldMessage,
  GlassFieldShell,
  GlassSelectField,
  GlassTextField,
  type GlassFieldShellProps,
  type GlassSelectFieldProps,
  type GlassTextFieldProps,
} from "./glass/GlassField";
export { GlassDateField, GlassDateTimeField, type GlassDateFieldProps, type GlassDateTimeFieldProps } from "./glass/GlassPickers";
export {
  DashedAddTile,
  GlassCheckbox,
  GlassSwitchRow,
  StarRating,
  type DashedAddTileProps,
  type GlassCheckboxProps,
  type GlassSwitchRowProps,
  type StarRatingProps,
} from "./glass/GlassControls";
export { GlassCityBackdrop, type GlassCityBackdropProps } from "./glass/GlassCityBackdrop";
export {
  GlassHeaderRow,
  GlassScreenHeader,
  TabRootHeader,
  type GlassScreenHeaderProps,
  type TabRootHeaderAvatar,
  type TabRootHeaderProps,
} from "./glass/GlassHeaders";
export { AmbientGround, GlassScreen, type GlassScreenProps } from "./glass/GlassScreen";
export { GlassSheetGround, SHEET_RADIUS } from "./glass/GlassSheetGround";
export { GlassHeroButton, GlassHeroSurface } from "./glass/GlassHero";
export { glassChipTone, useGlassChipColors, useGlassToneGlyph } from "./glass/tone";
export { ListRow, ListSeparator, type ListRowProps, type SwipeAction } from "./ListRow";
export { LiveIndicator, type LiveIndicatorProps } from "./LiveIndicator";
export { MetricStrip, type MetricStripItem, type MetricStripProps } from "./MetricStrip";
export {
  FloatingTabBarInsetContext,
  Screen,
  ScreenRefreshControl,
  ScreenView,
  useScreenBottomPadding,
  useScreenListProps,
  type ScreenBottomInset,
  type ScreenProps,
} from "./Screen";
export { Reveal } from "./Reveal";
export { SectionHeader, type SectionHeaderProps } from "./SectionHeader";
export { SegmentedControl, type SegmentOption, type SegmentedControlProps } from "./SegmentedControl";
export { Sheet, SheetScrollView, type SheetProps } from "./Sheet";
export {
  GlassSkeletonCard,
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
export { BannerImage } from "./BannerImage";
