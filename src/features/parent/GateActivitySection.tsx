/**
 * "Gate activity" section (web GateActivityList on Attendance and
 * ParentGateActivityTimeline on Gate Pass): the child's latest 30 gate
 * scans, grouped by the hostel's calendar day, newest first.
 *
 * - Left (OUT, brand, LogOut) / Came back (IN, success, LogIn), time on the
 *   property's clock, "Late" pill (warning + Clock) when the gate flagged it.
 * - A scan made on a pass shows the pass number and opens the pass detail.
 * - Collapsed to `collapsedCount` rows with Show all / Show less (web: 5 on
 *   Attendance, 8 on Gate Pass); a note when the 30-scan bound is reached.
 * - Skeleton, error + retry, friendly empty state.
 *
 * Data: `useChildGateActivity` (RLS `ge_parent_read`, this child only),
 * kept live by the screen's `useChildGateRealtime`. Mount only with
 * `can_view_gate_events`.
 */
import { CircleAlert, Clock, DoorOpen, LogIn, LogOut } from "lucide-react-native";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  ActivityTimeline,
  Button,
  Card,
  EmptyState,
  SectionHeader,
  Skeleton,
  SkeletonCircle,
  Text,
  TonePill,
  type ActivityEvent,
  type ActivityGroup,
} from "@/design";
import { APP_LOCALE, useFormatters } from "@/lib/format";
import { formatInProperty } from "@/lib/property-time";

import { countLate, GATE_ACTIVITY_LIMIT, groupEventsByDay, isOutEvent } from "./gate-activity";
import type { ChildGateEvent } from "./live-status";
import { useChildGateActivity } from "./queries";

export function GateEventsSkeleton({ rows = 3 }: { rows?: number }) {
  const { t } = useTranslation();
  return (
    <Card className="gap-4" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <Skeleton className="h-3 w-20" />
      {Array.from({ length: rows }, (_, i) => (
        <View key={i} className="flex-row items-center gap-3">
          <SkeletonCircle size={36} />
          <View className="flex-1 gap-1.5">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-16" />
          </View>
        </View>
      ))}
    </Card>
  );
}

/** One scan as a timeline event (shared by the activity list and the selected-day card). */
export function useGateEventPresenter(timeZone: string | null, passNumbers?: ReadonlyMap<string, string>) {
  const { t } = useTranslation();
  const fmt = useFormatters(timeZone);
  return (event: ChildGateEvent, onOpenPass?: (passId: string) => void): ActivityEvent => {
    const isOut = isOutEvent(event);
    const passNumber = event.gate_pass_id ? passNumbers?.get(event.gate_pass_id) : undefined;
    const passId = event.gate_pass_id;
    return {
      key: event.id,
      icon: isOut ? LogOut : LogIn,
      tone: isOut ? "brand" : "success",
      title: isOut ? t("parentGatePass.activity.left") : t("parentGatePass.activity.entered"),
      time: fmt.time(event.event_at),
      subtitle: passNumber ? t("parentGatePass.activity.onPass", { number: passNumber }) : undefined,
      trailing: event.is_late ? <TonePill tone="warning" icon={Clock} label={t("parentGatePass.activity.late")} /> : undefined,
      trailingAccessibilityLabel: event.is_late ? t("parentGatePass.activity.late") : undefined,
      onPress: passId && onOpenPass ? () => onOpenPass(passId) : undefined,
      accessibilityHint: passId && onOpenPass ? t("parentGatePass.activity.openPassHint") : undefined,
    };
  };
}

export function GateActivitySection({
  tenantId,
  studentId,
  firstName,
  timeZone,
  todayKey,
  collapsedCount,
  passNumbers,
  onOpenPass,
}: {
  tenantId: string;
  studentId: string;
  firstName: string;
  timeZone: string | null;
  todayKey: string;
  collapsedCount: number;
  passNumbers?: ReadonlyMap<string, string>;
  onOpenPass?: (passId: string) => void;
}) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const q = useChildGateActivity(tenantId, studentId);
  const [isExpanded, setExpanded] = useState(false);
  const present = useGateEventPresenter(timeZone, passNumbers);

  const events = useMemo(() => q.data ?? [], [q.data]);
  const visible = isExpanded ? events : events.slice(0, collapsedCount);
  const late = countLate(events);

  const groups: ActivityGroup[] = groupEventsByDay(visible, todayKey, timeZone).map((g) => ({
    key: g.dayKey,
    label:
      g.relative === "today"
        ? t("parentGatePass.activity.today")
        : g.relative === "yesterday"
          ? t("parentGatePass.activity.yesterday")
          : formatInProperty(g.dayKey, null, { weekday: "short", day: "numeric", month: "short" }, locale),
    events: g.events.map((e) => present(e, onOpenPass)),
  }));

  const subtitle =
    events.length > 0
      ? late > 0
        ? t("parentGatePass.activity.subtitleLate", { count: events.length, late })
        : t("parentGatePass.activity.subtitle", { count: events.length })
      : undefined;

  return (
    <View className="gap-3">
      <SectionHeader title={t("parentGatePass.activity.title")} subtitle={q.isSuccess ? subtitle : undefined} />
      {q.isLoading ? (
        <GateEventsSkeleton />
      ) : q.isError && q.data === undefined ? (
        <Card>
          <EmptyState
            icon={CircleAlert}
            tone="danger"
            title={t("parentGatePass.activity.error")}
            action={{ label: t("common.retry"), onPress: () => void q.refetch() }}
            isCompact
          />
        </Card>
      ) : events.length === 0 ? (
        <Card>
          <EmptyState
            icon={DoorOpen}
            tone="brand"
            title={t("parentGatePass.activity.emptyTitle")}
            description={t("parentGatePass.activity.emptyBody", { name: firstName })}
            isCompact
          />
        </Card>
      ) : (
        <>
          <Card className="p-5">
            <ActivityTimeline groups={groups} />
          </Card>
          {events.length > collapsedCount ? (
            <Button
              label={
                isExpanded
                  ? t("parentGatePass.activity.showLess")
                  : t("parentGatePass.activity.showAll", { count: events.length })
              }
              variant="ghost"
              size="md"
              isFullWidth
              haptic="selection"
              onPress={() => setExpanded((v) => !v)}
            />
          ) : null}
          {isExpanded && events.length >= GATE_ACTIVITY_LIMIT ? (
            <Text variant="footnote" color="muted" className="text-center">
              {t("parentGatePass.activity.limitNote", { count: GATE_ACTIVITY_LIMIT })}
            </Text>
          ) : null}
        </>
      )}
    </View>
  );
}
