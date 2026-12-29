/**
 * ListRow: one row of a grouped list: leading (avatar / icon well),
 * title + subtitle, trailing (status badge, amount, value) and a chevron
 * when it navigates. Rows sit on a solid `Card padded={false}` group with
 * `ListSeparator`s between them.
 *
 * Swipe actions (e.g. swipe-to-approve): `leadingActions` appear when the
 * row is swiped right, `trailingActions` when swiped left. Built on
 * gesture-handler's ReanimatedSwipeable, with a selection haptic when the
 * actions are revealed. Every swipe action is ALSO exposed as a screen
 * reader custom action (VoiceOver rotor / TalkBack actions menu), because
 * swipes alone are not accessible.
 *
 * Action handlers get a `close()` so a confirm sheet can close the row.
 * Money and approval actions should confirm (Sheet) and fire
 * `haptics.success()` only after the server succeeds.
 */
import { PressableFeedback } from "heroui-native";
import type { LucideIcon } from "lucide-react-native";
import { useRef, type ReactNode } from "react";
import { Pressable, StyleSheet, View, type AccessibilityActionEvent } from "react-native";
import ReanimatedSwipeable, {
  type SwipeableMethods,
} from "react-native-gesture-handler/ReanimatedSwipeable";

import { cx } from "@/design/cx";
import { haptics } from "@/design/haptics";
import { AppIcon } from "@/design/icons";
import { Text } from "@/design/Text";
import { resolveToneColors, toneSpecs, type StatusTone } from "@/theme/status";
import { useOnGlass } from "@/theme/glass-ground";
import { useCSSColor, useColorSchemeName } from "@/theme/use-theme-colors";

export type SwipeAction = {
  key: string;
  /** Already-translated label; shown under the icon and read by screen readers. */
  label: string;
  icon: LucideIcon;
  tone: StatusTone;
  onPress: (close: () => void) => void;
};

export type ListRowProps = {
  title: string;
  subtitle?: string;
  /** Third line, e.g. a timestamp. */
  meta?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  /**
   * What `trailing` says, already translated (status label, amount, value).
   * The row is one accessibility element, so without this a screen reader
   * never hears the trailing content. Pass it whenever `trailing` carries
   * meaning; it is appended to the default label.
   */
  trailingAccessibilityLabel?: string;
  /** Defaults to true when `onPress` is set. */
  hasChevron?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  leadingActions?: readonly SwipeAction[];
  trailingActions?: readonly SwipeAction[];
  accessibilityLabel?: string;
  accessibilityHint?: string;
  isDisabled?: boolean;
  /** The current choice in a picker list (announced as "selected"). */
  isSelected?: boolean;
  /**
   * Let the title and subtitle wrap without a line limit (explanatory rows:
   * "how it works" steps, long copy). Default: 2 lines each.
   */
  isWrapping?: boolean;
  className?: string;
};

const ACTION_WIDTH = 84;

function ActionButtons({
  actions,
  close,
}: {
  actions: readonly SwipeAction[];
  close: () => void;
}) {
  const scheme = useColorSchemeName();
  return (
    <View className="flex-row" style={{ width: ACTION_WIDTH * actions.length }}>
      {actions.map((action) => {
        const Icon = action.icon;
        const spec = toneSpecs[action.tone];
        const colors = resolveToneColors(action.tone, scheme);
        return (
          <Pressable
            key={action.key}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() => {
              haptics.impact();
              action.onPress(close);
            }}
            className={cx("items-center justify-center gap-1 px-2 active:opacity-80", spec.className.solid)}
            style={{ width: ACTION_WIDTH }}
          >
            <Icon size={22} color={colors.onSolid} strokeWidth={2.2} />
            <Text variant="caption1" className={cx("font-semibold", spec.className.onSolid)} numberOfLines={1}>
              {action.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function RowContent({
  title,
  subtitle,
  meta,
  leading,
  trailing,
  showChevron,
  isWrapping = false,
}: {
  title: string;
  subtitle?: string;
  meta?: string;
  leading?: ReactNode;
  trailing?: ReactNode;
  showChevron: boolean;
  isWrapping?: boolean;
}) {
  const lines = isWrapping ? undefined : 2;
  const chevron = useCSSColor("mutedForeground");
  return (
    <View className="flex-row items-center gap-3 px-4 py-3" style={{ minHeight: 56 }}>
      {leading ? <View>{leading}</View> : null}
      <View className="min-w-0 flex-1">
        <Text variant="body" className="font-medium" numberOfLines={lines}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="subhead" color="muted" numberOfLines={lines}>
            {subtitle}
          </Text>
        ) : null}
        {meta ? (
          <Text variant="caption1" color="muted" numberOfLines={1}>
            {meta}
          </Text>
        ) : null}
      </View>
      {trailing ? <View className="items-end">{trailing}</View> : null}
      {showChevron ? <AppIcon name="chevronRight" size={14} color={chevron} /> : null}
    </View>
  );
}

export function ListRow({
  title,
  subtitle,
  meta,
  leading,
  trailing,
  trailingAccessibilityLabel,
  hasChevron,
  onPress,
  onLongPress,
  leadingActions,
  trailingActions,
  accessibilityLabel,
  accessibilityHint,
  isDisabled = false,
  isSelected,
  isWrapping = false,
  className,
}: ListRowProps) {
  // On glass the card under the rows is the surface.
  const surface = useOnGlass() ? "bg-transparent" : "bg-card";
  const swipeRef = useRef<SwipeableMethods>(null);
  const close = () => swipeRef.current?.close();
  const allActions = [...(leadingActions ?? []), ...(trailingActions ?? [])];
  const hasSwipe = allActions.length > 0;
  const showChevron = hasChevron ?? onPress !== undefined;
  const label =
    accessibilityLabel ??
    [title, subtitle, meta, trailingAccessibilityLabel].filter(Boolean).join(", ");

  const a11yActions = allActions.map((a) => ({ name: a.key, label: a.label }));
  const onAccessibilityAction = (event: AccessibilityActionEvent) => {
    const action = allActions.find((a) => a.key === event.nativeEvent.actionName);
    if (action) action.onPress(close);
    else if (event.nativeEvent.actionName === "activate") onPress?.();
  };

  const content = (
    <RowContent
      title={title}
      subtitle={subtitle}
      meta={meta}
      leading={leading}
      trailing={trailing}
      showChevron={showChevron}
      isWrapping={isWrapping}
    />
  );

  const row =
    onPress || onLongPress ? (
      <PressableFeedback
        onPress={onPress}
        onLongPress={onLongPress}
        isDisabled={isDisabled}
        animation={false}
        className={cx(surface, className)}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        accessibilityState={isSelected === undefined ? { disabled: isDisabled } : { disabled: isDisabled, selected: isSelected }}
        accessibilityActions={hasSwipe ? [{ name: "activate" }, ...a11yActions] : undefined}
        onAccessibilityAction={hasSwipe ? onAccessibilityAction : undefined}
      >
        <PressableFeedback.Highlight />
        {content}
      </PressableFeedback>
    ) : (
      <View
        className={cx(surface, className)}
        accessible
        accessibilityLabel={label}
        accessibilityHint={accessibilityHint}
        accessibilityActions={hasSwipe ? a11yActions : undefined}
        onAccessibilityAction={hasSwipe ? onAccessibilityAction : undefined}
      >
        {content}
      </View>
    );

  if (!hasSwipe) return row;

  return (
    <ReanimatedSwipeable
      ref={swipeRef}
      friction={2}
      overshootLeft={false}
      overshootRight={false}
      leftThreshold={ACTION_WIDTH / 2}
      rightThreshold={ACTION_WIDTH / 2}
      onSwipeableWillOpen={() => haptics.selection()}
      renderLeftActions={
        leadingActions && leadingActions.length > 0
          ? () => <ActionButtons actions={leadingActions} close={close} />
          : undefined
      }
      renderRightActions={
        trailingActions && trailingActions.length > 0
          ? () => <ActionButtons actions={trailingActions} close={close} />
          : undefined
      }
    >
      {row}
    </ReanimatedSwipeable>
  );
}

/** Inset hairline between rows (aligned past a 40pt leading slot when `isInset`). */
export function ListSeparator({ isInset = false }: { isInset?: boolean }) {
  const color = useCSSColor("separator");
  return (
    <View style={{ height: StyleSheet.hairlineWidth, marginLeft: isInset ? 68 : 16, backgroundColor: color }} />
  );
}
