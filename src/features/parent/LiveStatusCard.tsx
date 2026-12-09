/**
 * Live in/out (Parent+ extra, V2-PLAN V2): where the child is right now,
 * from the latest gate scan and the active pass, kept live by the realtime
 * channel on `gate_events` / `gate_passes` for THIS child only.
 *
 * The state itself is shown ONCE, on the child hero at the top of Home
 * (`liveHeadline`: ring + badge on the photo, "Aarav is in the hostel ·
 * Since 9:10 pm"). This card carries what goes with it:
 * - Out: "Expected back by 9:00 pm", and past that time "Late by 25 min"
 *   with the whole card tinted danger.
 * - In: a "Returned late" pill when the last return today was late.
 * - Unknown: no scan yet ("You'll see when … leaves or returns").
 * - Recent movements: the last three scans (direction icon + time + late).
 * - The alert promise ("you'll get an alert …") only once B1 is live.
 *
 * The "Live" marker is a freshness cue, so it uses the brand tone (green is
 * reserved for "In hostel"); it pauses when a background refresh failed.
 * Times are on the property's clock.
 */
import {
  BellRing,
  CircleDashed,
  Clock,
  DoorOpen,
  House,
  LogIn,
  LogOut,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react-native";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Button,
  Card,
  Eyebrow,
  IconWell,
  LiveIndicator,
  Skeleton,
  SkeletonText,
  Text,
  TonePill,
  cx,
} from "@/design";
import { useFormatters } from "@/lib/format";
import { propertyDateKey } from "@/lib/property-time";
import type { StatusTone } from "@/theme/status";
import { useCSSColor } from "@/theme/use-theme-colors";

import { splitMinutes, type ChildGateEvent, type LiveStatus } from "./live-status";

const RECENT_COUNT = 3;

export type LiveHeadline = { tone: StatusTone; icon: LucideIcon; title: string };

/** The one-line state for the child hero ("Aarav is in the hostel"). */
export function liveHeadline(status: LiveStatus, firstName: string, t: TFunction): LiveHeadline {
  switch (status.kind) {
    case "in":
      return { tone: "success", icon: House, title: t("parentHome.live.in", { name: firstName }) };
    case "out":
      if (status.isOverdue) {
        return { tone: "danger", icon: TriangleAlert, title: t("parentHome.live.overdue", { name: firstName }) };
      }
      return {
        tone: "info",
        icon: DoorOpen,
        title: status.passNumber
          ? t("parentHome.live.outOnPass", { name: firstName })
          : t("parentHome.live.out", { name: firstName }),
      };
    default:
      return { tone: "neutral", icon: CircleDashed, title: t("parentHome.live.unknown") };
  }
}

function MovementRow({ event, timeText }: { event: ChildGateEvent; timeText: string }) {
  const { t } = useTranslation();
  const isOut = event.direction === "OUT";
  const muted = useCSSColor("mutedForeground");
  const Icon = isOut ? LogOut : LogIn;
  const label = isOut ? t("parentHome.live.left") : t("parentHome.live.returned");
  return (
    <View
      className="min-h-11 flex-row items-center gap-3"
      accessible
      accessibilityLabel={[label, timeText, event.is_late ? t("parentHome.live.late") : null].filter(Boolean).join(", ")}
    >
      <Icon size={16} color={muted} strokeWidth={2} />
      <Text variant="subhead" className="min-w-0 flex-1" numberOfLines={1}>
        {label}
      </Text>
      {event.is_late ? <TonePill tone="warning" icon={Clock} label={t("parentHome.live.late")} /> : null}
      <Text variant="footnote" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
        {timeText}
      </Text>
    </View>
  );
}

export function LiveStatusCard({
  firstName,
  status,
  events,
  timeZone,
  todayKey,
  isLoading,
  isError,
  isStale,
  alertsLive,
  onRetry,
  onOpen,
}: {
  firstName: string;
  status: LiveStatus;
  events: readonly ChildGateEvent[];
  timeZone: string | null;
  todayKey: string;
  isLoading: boolean;
  isError: boolean;
  /** A background refresh failed: the live marker pauses (data may be old). */
  isStale: boolean;
  /** B1 deployed: in-app alerts for every scan. */
  alertsLive: boolean;
  onRetry: () => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters(timeZone);
  const muted = useCSSColor("mutedForeground");

  /** Time only for today (property clock), else day + time. */
  const when = (iso: string) => (propertyDateKey(iso, timeZone) === todayKey ? fmt.time(iso) : fmt.dateTime(iso));

  if (isLoading) {
    return (
      <Card className="gap-4" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
        <View className="flex-row items-center justify-between">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-5 w-14 rounded-full" />
        </View>
        <SkeletonText lines={3} />
      </Card>
    );
  }

  if (isError) {
    return (
      <Card className="gap-3">
        <View className="flex-row items-center gap-3">
          <IconWell icon={DoorOpen} tone="neutral" size={44} />
          <Text variant="headline" className="min-w-0 flex-1">
            {t("parentHome.live.title")}
          </Text>
        </View>
        <Text variant="subhead" color="muted">
          {t("parentHome.live.error")}
        </Text>
        <Button label={t("common.retry")} variant="outline" size="sm" onPress={onRetry} className="self-start" />
      </Card>
    );
  }

  const headline = liveHeadline(status, firstName, t);
  const sinceText = status.kind === "unknown" ? null : t("parentHome.live.since", { time: when(status.since) });
  const overdue = status.kind === "out" && status.isOverdue ? splitMinutes(status.overdueMinutes) : null;
  const overdueText = overdue
    ? overdue.hours > 0
      ? t("parentHome.live.lateByHours", { hours: overdue.hours, minutes: overdue.minutes })
      : t("parentHome.live.lateByMinutes", { count: Math.max(1, overdue.minutes) })
    : null;
  const expectedText =
    status.kind === "out" && status.expectedBack ? t("parentHome.live.expected", { time: when(status.expectedBack) }) : null;
  const returnedLate =
    status.kind === "in" && status.wasLate && propertyDateKey(status.since, timeZone) === todayKey
      ? t("parentHome.live.returnedLate")
      : null;
  const unknownBody = sinceText ? null : t("parentHome.live.unknownBody", { name: firstName });
  const recent = events.slice(0, RECENT_COUNT);
  // One button: every word a sighted parent sees on the card, warnings included.
  const summary = [headline.title, sinceText, expectedText, overdueText, returnedLate, unknownBody]
    .filter(Boolean)
    .join(", ");

  return (
    <Card
      onPress={onOpen}
      accessibilityLabel={summary}
      accessibilityHint={t("parentHome.live.hint")}
      className={cx("gap-4", overdue && "border-tone-danger-border bg-tone-danger-bg")}
    >
      <View className="flex-row items-center justify-between gap-3">
        <Eyebrow variant="footnote">{t("parentHome.live.title")}</Eyebrow>
        <LiveIndicator label={t("parentHome.live.live")} tone="brand" isPaused={isStale} />
      </View>

      {expectedText ? (
        <View className="flex-row flex-wrap items-center gap-2">
          <View className="flex-row items-center gap-1.5">
            <Clock size={15} color={muted} strokeWidth={2} />
            <Text variant="subhead">{expectedText}</Text>
          </View>
          {overdueText ? <TonePill tone="danger" icon={TriangleAlert} label={overdueText} size="md" /> : null}
        </View>
      ) : null}

      {returnedLate ? (
        <View className="flex-row">
          <TonePill tone="warning" icon={Clock} label={returnedLate} size="md" />
        </View>
      ) : null}

      {recent.length > 0 ? (
        <View className="gap-0.5">
          <Eyebrow>{t("parentHome.live.recent")}</Eyebrow>
          {recent.map((e) => (
            <MovementRow key={e.id} event={e} timeText={when(e.event_at)} />
          ))}
        </View>
      ) : unknownBody ? (
        <Text variant="subhead" color="muted">
          {unknownBody}
        </Text>
      ) : null}

      {alertsLive ? (
        <View className="flex-row items-center gap-2 border-t border-border pt-3">
          <BellRing size={14} color={muted} strokeWidth={2} />
          <Text variant="footnote" color="muted" className="min-w-0 flex-1">
            {t("parentHome.live.alertsOn", { name: firstName })}
          </Text>
        </View>
      ) : null}
    </Card>
  );
}
