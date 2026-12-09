/**
 * ActivityTimeline: a day-grouped event feed (gate in / out scans, visits,
 * check-ins). Each group has a small uppercase day label ("Today",
 * "Yesterday", "Mon, 7 Dec"); each event is a round tone node with its
 * icon, joined to the next by a rail, the event title, its time and an
 * optional trailing pill (colour + icon, e.g. "Late").
 *
 * Unlike `Timeline` (lifecycle steps of one item), this lists independent
 * events newest first. Groups re-flow with the shared spring when the feed
 * expands ("Show all") or a new event arrives in realtime; new rows fade in.
 *
 * Accessibility: each day is a header; each event is one element read as
 * "<title>, <time>, <extra>". An event with `onPress` is a button (44 pt)
 * with a chevron.
 */
import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import Animated from "react-native-reanimated";

import { cx } from "@/design/cx";
import { AppIcon } from "@/design/icons";
import { fadeIn, layoutTransition } from "@/design/Reveal";
import { Text } from "@/design/Text";
import { toneSpecs, type StatusTone } from "@/theme/status";
import { useCSSColor, useToneColors } from "@/theme/use-theme-colors";

export type ActivityEvent = {
  key: string;
  icon: LucideIcon;
  tone: StatusTone;
  /** Already-translated. */
  title: string;
  /** Formatted time ("9:10 pm"), shown with tabular figures. */
  time: string;
  /** Optional second line (e.g. "On pass GP-0042"). */
  subtitle?: string;
  /** Trailing status pill (must itself be colour + icon). */
  trailing?: ReactNode;
  /** Spoken text for `trailing` (appended to the event label). */
  trailingAccessibilityLabel?: string;
  onPress?: () => void;
  accessibilityHint?: string;
};

export type ActivityGroup = {
  key: string;
  /** Already-translated day label. */
  label: string;
  events: readonly ActivityEvent[];
};

export type ActivityTimelineProps = {
  groups: readonly ActivityGroup[];
  className?: string;
};

const NODE = 36;

function EventNode({ icon: Icon, tone }: { icon: LucideIcon; tone: StatusTone }) {
  const colors = useToneColors(tone);
  return (
    <View
      className={cx("items-center justify-center rounded-full border", toneSpecs[tone].className.bg, toneSpecs[tone].className.border)}
      style={{ width: NODE, height: NODE }}
    >
      <Icon size={17} color={colors.fg} strokeWidth={2.2} />
    </View>
  );
}

function EventRow({ event, isLast }: { event: ActivityEvent; isLast: boolean }) {
  const chevron = useCSSColor("mutedForeground");
  const label = [event.title, event.time, event.subtitle, event.trailingAccessibilityLabel].filter(Boolean).join(", ");
  const body = (
    <View className="flex-row gap-3">
      <View className="items-center" style={{ width: NODE }}>
        <EventNode icon={event.icon} tone={event.tone} />
        {!isLast ? <View className="flex-1 bg-separator" style={{ width: 2, minHeight: 12, marginVertical: 3 }} /> : null}
      </View>
      <View className={cx("min-w-0 flex-1 flex-row items-center gap-2", !isLast && "pb-3")} style={{ minHeight: NODE }}>
        <View className="min-w-0 flex-1">
          <Text variant="subhead" className="font-semibold" numberOfLines={2}>
            {event.title}
          </Text>
          <Text variant="footnote" color="muted" style={{ fontVariant: ["tabular-nums"] }} numberOfLines={1}>
            {event.subtitle ? `${event.time} · ${event.subtitle}` : event.time}
          </Text>
        </View>
        {event.trailing ? <View className="items-end">{event.trailing}</View> : null}
        {event.onPress ? <AppIcon name="chevronRight" size={14} color={chevron} /> : null}
      </View>
    </View>
  );
  return (
    <Animated.View entering={fadeIn} layout={layoutTransition}>
      {event.onPress ? (
        <Pressable
          onPress={event.onPress}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={event.accessibilityHint}
          className="active:opacity-70"
          style={{ minHeight: 44 }}
        >
          {body}
        </Pressable>
      ) : (
        <View accessible accessibilityLabel={label}>
          {body}
        </View>
      )}
    </Animated.View>
  );
}

export function ActivityTimeline({ groups, className }: ActivityTimelineProps) {
  return (
    <View className={cx("gap-5", className)}>
      {groups.map((group) => (
        <Animated.View key={group.key} layout={layoutTransition}>
          <View className="gap-3">
            <Text variant="caption1" color="muted" className="font-semibold uppercase tracking-wide" accessibilityRole="header">
              {group.label}
            </Text>
            <View accessibilityRole="list">
              {group.events.map((event, index) => (
                <EventRow key={event.key} event={event} isLast={index === group.events.length - 1} />
              ))}
            </View>
          </View>
        </Animated.View>
      ))}
    </View>
  );
}
