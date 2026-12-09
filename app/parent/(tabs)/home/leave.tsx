/**
 * Parent Leave (`/parent/home/leave`, Parent+ extra "leave visibility",
 * contract B15): the selected child's leave requests, read-only, newest
 * first. Reached from the Home quick action and "on leave" alert, the
 * Attendance tab, Profile & Settings and LEAVE_REQUEST_* notifications.
 *
 * - `ChildContextBar` says whose requests these are (Switch for siblings).
 * - A status hero answers "is my child on leave?" at a glance: on leave now
 *   (until …), waiting for the warden, approved and coming up, or nothing
 *   planned. Dates are the hostel's calendar days (property timezone).
 * - Status segments (All / Pending / Approved / Rejected, with counts), then
 *   one row per request (dates, days, reason, status colour + icon). A row
 *   opens the read-only detail (`leave-detail?id=`); `?id=` here forwards
 *   to that detail once, so Back lands on this list.
 *
 * Needs B15 (`leave_requests_parent_read`: link + `can_view_attendance`).
 * Until B15 is in `backend_capabilities`, the entry points are hidden
 * (contract §5.2) and this screen explains instead of querying.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { Briefcase, CalendarCheck, CalendarOff, CircleAlert, Clock, Info } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Banner,
  Card,
  EmptyState,
  ListSeparator,
  Reveal,
  Screen,
  SegmentedControl,
  SkeletonListRow,
  StatusHero,
  Text,
} from "@/design";
import { formatLeaveRange, LeaveRow } from "@/features/leave/components";
import { currentApprovedLeave, filterLeave, leaveCounts, type LeaveFilter } from "@/features/leave/model";
import { ChildContextBar } from "@/features/parent/ChildContextBar";
import { firstNameOf } from "@/features/parent/format";
import { useChildLeaveRequests } from "@/features/parent/leave";
import { ParentLeaveUnavailable } from "@/features/parent/LeaveUnavailable";
import { ParentScopeGate } from "@/features/parent/ParentScopeGate";
import type { ParentScope } from "@/features/parent/scope";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { APP_LOCALE } from "@/lib/format";
import type { ParentChild } from "@/lib/parent";
import { usePropertyToday } from "@/lib/property-time";
import { parentStack } from "@/lib/routes";
import { useCSSColor } from "@/theme/use-theme-colors";

const FILTERS: readonly LeaveFilter[] = ["all", "pending", "approved", "rejected"];

function LeaveList({ child, scope }: { child: ParentChild; scope: ParentScope }) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const leave = useChildLeaveRequests(child);
  const { today, isLoading: isTodayLoading } = usePropertyToday(child.property_id);
  const [filter, setFilter] = useState<LeaveFilter>("all");
  const name = firstNameOf(child.student_name) || child.student_name;
  const muted = useCSSColor("mutedForeground");

  const rows = useMemo(() => leave.data ?? [], [leave.data]);
  const counts = useMemo(() => leaveCounts(rows), [rows]);
  const visible = useMemo(() => filterLeave(rows, filter), [rows, filter]);

  // `?id=` (Home alert, notification): open that request once, on top of this list.
  const forwarded = useRef<string | null>(null);
  useEffect(() => {
    const id = typeof params.id === "string" && params.id ? params.id : null;
    if (!id || forwarded.current === id) return;
    forwarded.current = id;
    router.push({ pathname: parentStack.leaveDetail, params: { id } });
  }, [params.id, router]);

  const hero = useMemo(() => {
    const onLeave = currentApprovedLeave(rows, today);
    if (onLeave) {
      return {
        key: `on-${onLeave.id}`,
        tone: "info" as const,
        icon: Briefcase,
        title: t("parentLeave.hero.onLeaveTitle", { name }),
        description: t("parentLeave.hero.onLeaveBody", {
          range: formatLeaveRange(onLeave.start_date, onLeave.end_date, locale),
        }),
      };
    }
    const pending = rows.filter((r) => r.status === "PENDING" && r.end_date >= today);
    if (pending.length > 0) {
      return {
        key: `pending-${pending.length}`,
        tone: "warning" as const,
        icon: Clock,
        title: t("parentLeave.hero.pendingTitle", { count: pending.length }),
        description: t("parentLeave.hero.pendingBody", { name }),
      };
    }
    const next = rows
      .filter((r) => r.status === "APPROVED" && r.start_date > today)
      .sort((a, b) => a.start_date.localeCompare(b.start_date))[0];
    if (next) {
      return {
        key: `next-${next.id}`,
        tone: "success" as const,
        icon: CalendarCheck,
        title: t("parentLeave.hero.upcomingTitle", { name }),
        description: formatLeaveRange(next.start_date, next.end_date, locale),
      };
    }
    return {
      key: "none",
      tone: "neutral" as const,
      icon: CalendarOff,
      title: t("parentLeave.hero.noneTitle", { name }),
      description: t("parentLeave.hero.noneBody"),
    };
  }, [locale, name, rows, t, today]);

  const isLoading = leave.isLoading || isTodayLoading;

  return (
    <Screen refreshing={leave.isRefetching} onRefresh={() => void leave.refetch()} contentClassName="gap-4">
      <ChildContextBar child={child} scope={scope} />

      {leave.isError && leave.data === undefined ? (
        <Card>
          <EmptyState
            isCompact
            icon={CircleAlert}
            tone="danger"
            title={t("parentLeave.error")}
            action={{ label: t("common.retry"), onPress: () => void leave.refetch() }}
          />
        </Card>
      ) : (
        <>
          <StatusHero
            tone={hero.tone}
            icon={hero.icon}
            title={hero.title}
            description={hero.description}
            eyebrow={t("parentLeave.hero.eyebrow")}
            stateKey={hero.key}
            isLoading={isLoading}
            loadingLabel={t("common.loading")}
          />

          {leave.isError ? (
            <Banner
              tone="danger"
              icon={CircleAlert}
              description={t("parentLeave.refreshError")}
              action={{ label: t("common.retry"), onPress: () => void leave.refetch() }}
            />
          ) : null}

          {isLoading ? (
            <Card padded={false} accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
              <SkeletonListRow />
              <ListSeparator />
              <SkeletonListRow />
              <ListSeparator />
              <SkeletonListRow />
            </Card>
          ) : rows.length === 0 ? (
            <Card>
              <EmptyState
                icon={CalendarOff}
                title={t("parentLeave.emptyTitle")}
                description={t("parentLeave.emptyBodyNamed", { name })}
              />
            </Card>
          ) : (
            <>
              <SegmentedControl
                options={FILTERS.map((value) => ({ value, label: t(`leave.filters.${value}`, { count: counts[value] }) }))}
                value={filter}
                onChange={setFilter}
                accessibilityLabel={t("leave.filters.label")}
              />
              {visible.length === 0 ? (
                <Card>
                  <EmptyState
                    isCompact
                    icon={CalendarOff}
                    title={t("leave.noneForFilter")}
                    description={t("leave.noneForFilterBody")}
                    action={{ label: t("common.clearFilters"), onPress: () => setFilter("all") }}
                  />
                </Card>
              ) : (
                <Reveal index={0} key={filter}>
                  <Card padded={false}>
                    {visible.map((row, index) => (
                      <View key={row.id}>
                        {index > 0 ? <ListSeparator /> : null}
                        <LeaveRow
                          row={row}
                          onPress={() => router.push({ pathname: parentStack.leaveDetail, params: { id: row.id } })}
                        />
                      </View>
                    ))}
                  </Card>
                </Reveal>
              )}
            </>
          )}
        </>
      )}

      <View className="flex-row items-start gap-2 px-2">
        <Info size={14} color={muted} strokeWidth={2} style={{ marginTop: 2 }} />
        <Text variant="footnote" color="muted" className="min-w-0 flex-1">
          {t("parentLeave.footer")}
        </Text>
      </View>
    </Screen>
  );
}

export default function ParentLeaveScreen() {
  const b15 = useBackendCapability("B15");
  if (b15.status !== "available") return <ParentLeaveUnavailable isLoading={b15.status === "loading"} />;
  return (
    <ParentScopeGate requireFlag="can_view_attendance">
      {(child, scope) => <LeaveList key={child.student_id} child={child} scope={scope} />}
    </ParentScopeGate>
  );
}
