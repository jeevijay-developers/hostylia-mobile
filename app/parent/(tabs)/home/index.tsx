/**
 * Parent Home (Phase 5; web /parent/overview + the Parent+ extras of V2).
 *
 * Under the native large title, for the SELECTED linked child (parent scope):
 *  1. Greeting: date on the hostel's clock, "Good evening, <parent>",
 *     "Here's how <child> is doing".
 *  2. Child hero: photo (signed URL) with the LIVE in/out state as a ring +
 *     badge and a status line under the name (realtime `gate_events` +
 *     `gate_passes` for THIS child only, `can_view_gate_events`), ID,
 *     status / stay / KYC pills, Hostel · Block · Room, Switch.
 *  3. Alerts: only what no card below already shows — unread messages from
 *     the hostel about this child (→ Chat), a complaint waiting for the
 *     child's reply, approved leave today (B15). Two at most, "N more".
 *     (Overdue / late return, a pass awaiting the warden and overdue fees
 *     are on the live card, the pass tile and the fees card.)
 *  4. Live card: expected back / late by, returned late, recent movements.
 *  5. Stat tiles, two-up (web ParentHomeStatTiles): today's attendance (+
 *     this month's %), the gate pass, open complaints (open + in progress,
 *     danger when one is past its target time). An odd last tile spans the
 *     row.
 *  6. Fees due with the Pay CTA (`can_view_finance`; Pay needs `can_pay_fees`
 *     and verified KYC, and opens Fees, where the payment is confirmed by
 *     the webhook).
 *  7. Quick actions: Raise complaint, Chat with warden, Leave (B15),
 *     Emergency contact, Notices.
 *  8. Notice board: the newest three (`can_view_notices`) with "New" from
 *     the same device read state as the Notices list, See all.
 *
 * Each section's query runs only with its link flag (web parity: the tile is
 * not mounted otherwise). Pull to refresh reloads everything, including the
 * linked-children list (a child unlinked meanwhile disappears). The whole
 * screen is keyed by the child, so a switch re-enters with fresh data.
 */
import { useRouter, type Href } from "expo-router";
import {
  Briefcase,
  CircleAlert,
  Megaphone,
  MessageCircle,
  MessageCircleQuestion,
  MessageSquarePlus,
  MessageSquareWarning,
  Siren,
  CalendarOff,
} from "lucide-react-native";
import { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";
import Animated from "react-native-reanimated";

import {
  ActionGrid,
  Card,
  EmptyState,
  Eyebrow,
  layoutTransition,
  Reveal,
  Screen,
  SectionHeader,
  Text,
  type ActionItem,
} from "@/design";
import { groupByDay } from "@/features/attendance/model";
import { useMyComplaints } from "@/features/complaints/queries";
import {
  useAttendanceMonthRecords,
  useAttendanceMonthSummary,
  useAttendanceRealtime,
} from "@/features/attendance/queries";
import { pickHeadlinePass } from "@/features/gate-pass/model";
import { useMyGatePasses } from "@/features/gate-pass/queries";
import { currentApprovedLeave } from "@/features/leave/model";
import { formatLeaveRange } from "@/features/leave/components";
import { minutesNowInTimezone } from "@/features/mess/model";
import { NoticeCard } from "@/features/notices/components";
import { isNoticeUnread, sortNotices } from "@/features/notices/model";
import { useNoticesRealtime, usePropertyDayKey } from "@/features/notices/queries";
import { useParentChatUnread } from "@/features/parent/chat";
import { canSwitchChild } from "@/features/parent/ChildContextBar";
import { firstNameOf } from "@/features/parent/format";
import {
  AlertsStrip,
  AttendanceTodayTile,
  ChildHeroCard,
  ComplaintsTile,
  FeesDueCard,
  GatePassTile,
  NoticeSkeletons,
  type ChildHeroLive,
  type HomeAlert,
} from "@/features/parent/home-cards";
import { useChildLeaveRequests } from "@/features/parent/leave";
import { deriveLiveStatus } from "@/features/parent/live-status";
import { liveHeadline, LiveStatusCard } from "@/features/parent/LiveStatusCard";
import { useParentNoticeReads } from "@/features/parent/notices";
import { ParentLoadingSkeleton, ParentScopeGate } from "@/features/parent/ParentScopeGate";
import { useChildGateEvents, useChildGateRealtime, useChildKyc, useParentNotices } from "@/features/parent/queries";
import type { ParentScope } from "@/features/parent/scope";
import { summariseDues } from "@/features/student/home-cards";
import { useStudentInvoices } from "@/features/fees/queries";
import { useMyProfileSummary } from "@/features/shell/header";
import { useNow } from "@/hooks/use-now";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { APP_LOCALE, useFormatters } from "@/lib/format";
import type { ParentChild } from "@/lib/parent";
import { formatInProperty, propertyDateKey, usePropertyToday } from "@/lib/property-time";
import { parentStack, parentTab } from "@/lib/routes";
import { useShellNavigate } from "@/lib/shell-navigation";

const BOARD_COUNT = 3;

function greetingKey(hour: number): string {
  if (hour >= 5 && hour < 12) return "studentHome.greeting.morning";
  if (hour >= 12 && hour < 17) return "studentHome.greeting.afternoon";
  if (hour >= 17 && hour < 21) return "studentHome.greeting.evening";
  return "studentHome.greeting.night";
}

function ParentHome({ child, scope }: { child: ParentChild; scope: ParentScope }) {
  const { t } = useTranslation();
  const router = useRouter();
  const shellNavigate = useShellNavigate();
  const locale = APP_LOCALE;
  const studentId = child.student_id;
  const tenantId = child.tenant_id;
  const { tz, today } = usePropertyToday(child.property_id);
  const fmt = useFormatters(tz);
  const now = useNow(30_000);
  const profile = useMyProfileSummary();
  const b1 = useBackendCapability("B1");
  const b15 = useBackendCapability("B15");

  const canGate = child.can_view_gate_events;
  const canFinance = child.can_view_finance;
  const canAttendance = child.can_view_attendance;
  const canNotices = child.can_view_notices;
  const canLeave = canAttendance && b15.status === "available";

  // Live in/out (gate scans + passes, realtime, this child only).
  const events = useChildGateEvents(canGate ? tenantId : null, canGate ? studentId : null);
  const passes = useMyGatePasses(canGate ? studentId : null);
  useChildGateRealtime(canGate ? studentId : null);
  const live = useMemo(
    () => deriveLiveStatus(events.data ?? [], passes.data ?? [], now),
    [events.data, passes.data, now],
  );
  const headlinePass = useMemo(() => {
    const list = passes.data ?? [];
    return pickHeadlinePass(list) ?? list[0] ?? null;
  }, [passes.data]);

  // Attendance: today's mark + this month's %, on the hostel's calendar.
  const month = today.slice(0, 7);
  const records = useAttendanceMonthRecords(canAttendance ? studentId : null, month);
  const summary = useAttendanceMonthSummary(canAttendance ? studentId : null, month);
  useAttendanceRealtime(canAttendance ? studentId : null);
  const todayMark = useMemo(() => groupByDay(records.data ?? []).get(today), [records.data, today]);

  // Fees (paise; payment happens on Fees, confirmed by the webhook).
  const invoices = useStudentInvoices(canFinance ? studentId : null);
  const dues = useMemo(() => summariseDues(invoices.data ?? [], today), [invoices.data, today]);

  // KYC (only when the hostel shares documents with the parent).
  const kyc = useChildKyc(child.can_view_documents ? tenantId : null, child.can_view_documents ? studentId : null);
  // Pay online needs the hostel's permission AND verified KYC (web locks it
  // otherwise); without it the card offers "View fees", where the reason shows.
  const canPayOnline = child.can_pay_fees && child.can_view_documents && kyc.data === "verified";

  // Leave visibility (B15).
  const leave = useChildLeaveRequests(canLeave ? child : null);
  const onLeave = canLeave ? currentApprovedLeave(leave.data ?? [], today) : null;

  // Complaints waiting on the child (same cache entry as the Complaints list).
  const complaints = useMyComplaints(child.can_view_complaints ? studentId : null);
  const waitingComplaints = (complaints.data ?? []).filter((c) => c.status === "WAITING_FOR_STUDENT");

  // Unread messages from the hostel about this child (same entry as the Chat tab badge).
  const chatUnread = useParentChatUnread(scope);
  const unreadChat = chatUnread.data?.byStudent.get(studentId) ?? 0;

  // Notice board.
  const notices = useParentNotices(canNotices ? child : null);
  useNoticesRealtime(canNotices ? child.property_id : null);
  const day = usePropertyDayKey(child.property_id);
  const board = useMemo(() => sortNotices(notices.data ?? []).slice(0, BOARD_COUNT), [notices.data]);
  const reads = useParentNoticeReads(scope);

  const childFirst = firstNameOf(child.student_name);
  const parentFirst = firstNameOf(profile.data?.full_name);
  const greeting = t(greetingKey(Math.floor(minutesNowInTimezone(tz, new Date(now)) / 60)));
  const dateEyebrow = formatInProperty(new Date(now), tz, { weekday: "long", day: "numeric", month: "long" }, locale);

  const go = (href: Href) => router.push(href);

  // ─── Live state (shown once, on the hero) ─────────────────────────────────
  const firstOrName = childFirst || child.student_name;
  let heroLive: ChildHeroLive | null = null;
  if (canGate && !events.isLoading && !passes.isLoading && !(events.isError && events.data === undefined)) {
    const head = liveHeadline(live, firstOrName, t);
    const at = (iso: string) => (propertyDateKey(iso, tz) === today ? fmt.time(iso) : fmt.dateTime(iso));
    heroLive = {
      ...head,
      detail:
        live.kind === "unknown"
          ? t("parentHome.live.unknownBody", { name: firstOrName })
          : t("parentHome.live.since", { time: at(live.since) }),
    };
  }

  // ─── Alerts (only what no card on screen shows) ───────────────────────────
  const alerts: HomeAlert[] = [];
  if (unreadChat > 0) {
    alerts.push({
      key: "chat",
      tone: "brand",
      icon: MessageCircle,
      title: t("parentChat.homeAlertTitle", { count: unreadChat }),
      description: t("parentChat.homeAlertBody", { name: childFirst }),
      onPress: () => shellNavigate(parentTab.chat),
      hint: t("parentChat.homeAlertHint"),
    });
  }
  const firstWaiting = waitingComplaints[0];
  if (firstWaiting) {
    alerts.push({
      key: "complaint",
      tone: "warning",
      icon: MessageCircleQuestion,
      title: t("parentComplaints.summary.waitingTitle", { name: childFirst }),
      description:
        waitingComplaints.length > 1
          ? t("parentComplaints.summary.waitingBody", { count: waitingComplaints.length, name: childFirst })
          : firstWaiting.title,
      onPress: () =>
        go(
          waitingComplaints.length > 1
            ? parentStack.complaints
            : { pathname: parentStack.complaintDetail, params: { id: firstWaiting.id } },
        ),
      hint: t("parentComplaints.homeAlertHint"),
    });
  }
  if (onLeave) {
    alerts.push({
      key: "leave",
      tone: "info",
      icon: Briefcase,
      title: t("parentHome.alerts.leaveTitle", { name: childFirst }),
      description: formatLeaveRange(onLeave.start_date, onLeave.end_date, locale),
      onPress: () => go({ pathname: parentStack.leaveDetail, params: { id: onLeave.id } }),
      hint: t("parentHome.alerts.openLeaveHint"),
    });
  }

  // ─── Quick actions ────────────────────────────────────────────────────────
  const actions: ActionItem[] = [];
  if (child.can_view_complaints) {
    const canRaise = child.can_create_complaints;
    actions.push({
      key: "complaint",
      label: canRaise ? t("parentHome.actions.complaint") : t("parentHome.actions.complaints"),
      subtitle: t("parentHome.actions.complaintSub"),
      icon: canRaise ? MessageSquarePlus : MessageSquareWarning,
      tone: "warning",
      // Raise → the list with `?new=1`, which pushes the form (Back lands on the list).
      onPress: () => go(canRaise ? { pathname: parentStack.complaints, params: { new: "1" } } : parentStack.complaints),
    });
  }
  actions.push({
    key: "chat",
    label: t("parentHome.actions.chat"),
    subtitle: t("parentHome.actions.chatSub"),
    icon: MessageCircle,
    tone: "brand",
    onPress: () => shellNavigate(parentTab.chat),
  });
  if (canLeave) {
    actions.push({
      key: "leave",
      label: t("parentHome.actions.leave"),
      subtitle: t("parentHome.actions.leaveSub"),
      icon: CalendarOff,
      tone: "info",
      onPress: () => go(parentStack.leave),
    });
  }
  actions.push({
    key: "emergency",
    label: t("parentHome.actions.emergency"),
    subtitle: t("parentHome.actions.emergencySub"),
    icon: Siren,
    tone: "danger",
    onPress: () => go(parentStack.emergency),
  });
  if (canNotices) {
    actions.push({
      key: "notices",
      label: t("parentHome.actions.notices"),
      subtitle: t("parentHome.actions.noticesSub"),
      icon: Megaphone,
      tone: "neutral",
      onPress: () => go(parentStack.notices),
    });
  }

  const refreshing =
    scope.isRefetching ||
    events.isRefetching ||
    passes.isRefetching ||
    records.isRefetching ||
    invoices.isRefetching ||
    complaints.isRefetching ||
    notices.isRefetching;
  const onRefresh = () => {
    scope.refetch();
    void chatUnread.refetch();
    void profile.refetch();
    if (canGate) {
      void events.refetch();
      void passes.refetch();
    }
    if (canAttendance) {
      void records.refetch();
      void summary.refetch();
    }
    if (canFinance) void invoices.refetch();
    if (child.can_view_documents) void kyc.refetch();
    if (canLeave) void leave.refetch();
    if (canNotices) void notices.refetch();
    if (child.can_view_complaints) void complaints.refetch();
  };

  // ─── Stat tiles (web ParentHomeStatTiles; each only with its flag) ─────────
  // Two-up rows; an odd last tile spans the row and lays out horizontally.
  const tiles: Array<{ key: string; render: (isWide: boolean) => ReactNode }> = [];
  if (canAttendance) {
    tiles.push({
      key: "attendance",
      render: (isWide) => (
        <AttendanceTodayTile
          today={todayMark}
          month={summary.data}
          isLoading={records.isLoading}
          isError={records.isError && records.data === undefined}
          onRetry={() => {
            void records.refetch();
            void summary.refetch();
          }}
          onPress={() => shellNavigate(parentTab.attendance)}
          isWide={isWide}
        />
      ),
    });
  }
  if (canGate) {
    tiles.push({
      key: "pass",
      render: (isWide) => (
        <GatePassTile
          pass={headlinePass}
          isLoading={passes.isLoading}
          isError={passes.isError && passes.data === undefined}
          onRetry={() => void passes.refetch()}
          onPress={() =>
            headlinePass
              ? go({ pathname: parentStack.gatePassDetail, params: { id: headlinePass.id } })
              : shellNavigate(parentTab.gatePass)
          }
          timeZone={tz}
          isWide={isWide}
        />
      ),
    });
  }
  if (child.can_view_complaints) {
    tiles.push({
      key: "complaints",
      render: (isWide) => (
        <ComplaintsTile
          complaints={complaints.data ?? []}
          isLoading={complaints.isLoading}
          isError={complaints.isError && complaints.data === undefined}
          onRetry={() => void complaints.refetch()}
          onPress={() => go(parentStack.complaints)}
          now={now}
          isWide={isWide}
        />
      ),
    });
  }
  const tileRows: Array<typeof tiles> = [];
  for (let i = 0; i < tiles.length; i += 2) tileRows.push(tiles.slice(i, i + 2));

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      <Reveal index={0}>
        <View className="gap-0.5 px-1">
          <Eyebrow variant="footnote">{dateEyebrow}</Eyebrow>
          <Text variant="title2" numberOfLines={2}>
            {parentFirst ? t("parentHome.greetingWithName", { greeting, name: parentFirst }) : greeting}
          </Text>
          {childFirst ? (
            <Text variant="subhead" color="muted">
              {t("parentHome.childLine", { name: childFirst })}
            </Text>
          ) : null}
        </View>
      </Reveal>

      <Reveal index={1}>
        <ChildHeroCard
          child={child}
          kyc={child.can_view_documents ? (kyc.data ?? null) : null}
          live={heroLive}
          canSwitch={canSwitchChild(scope)}
        />
      </Reveal>

      {alerts.length > 0 ? (
        <Reveal index={2}>
          <AlertsStrip alerts={alerts} />
        </Reveal>
      ) : null}

      {canGate ? (
        <Reveal index={3}>
          <LiveStatusCard
            firstName={firstOrName}
            status={live}
            events={events.data ?? []}
            timeZone={tz}
            todayKey={today}
            isLoading={events.isLoading || passes.isLoading}
            isError={events.isError && events.data === undefined}
            isStale={events.isError && events.data !== undefined}
            alertsLive={b1.status === "available"}
            onRetry={() => {
              void events.refetch();
              void passes.refetch();
            }}
            onOpen={() => shellNavigate(parentTab.gatePass)}
          />
        </Reveal>
      ) : null}

      {tiles.length > 0 ? (
        <Reveal index={4}>
          <View className="gap-3">
            {tileRows.map((row) => (
              <View key={row.map((tile) => tile.key).join("-")} className="flex-row gap-3">
                {row.map((tile) => (
                  <Animated.View key={tile.key} style={{ flex: 1 }} layout={layoutTransition}>
                    {tile.render(row.length === 1)}
                  </Animated.View>
                ))}
              </View>
            ))}
          </View>
        </Reveal>
      ) : null}

      {canFinance ? (
        <Reveal index={5}>
          <FeesDueCard
            invoices={invoices.data ?? []}
            todayKey={today}
            canPay={canPayOnline}
            isLoading={invoices.isLoading}
            isError={invoices.isError && invoices.data === undefined}
            onRetry={() => void invoices.refetch()}
            onOpen={() => shellNavigate(parentTab.fees)}
            // A fresh token per tap: the Fees tab stays mounted and must act every time.
            onPay={() => shellNavigate({ pathname: parentTab.fees, params: { pay: String(Date.now()) } })}
          />
        </Reveal>
      ) : null}

      <Reveal index={6}>
        <View className="gap-3">
          <SectionHeader title={t("parentHome.actions.title")} />
          <ActionGrid actions={actions} accessibilityLabel={t("parentHome.actions.title")} isStaggered={false} />
        </View>
      </Reveal>

      {canNotices ? (
        <Reveal index={7}>
          <View className="gap-3">
            <SectionHeader
              title={t("parentHome.notices.title")}
              actionLabel={board.length > 0 ? t("parentHome.notices.seeAll") : undefined}
              onAction={board.length > 0 ? () => go(parentStack.notices) : undefined}
              actionAccessibilityLabel={t("parentHome.notices.seeAllA11y")}
            />
            {notices.isLoading ? (
              <NoticeSkeletons />
            ) : notices.isError && notices.data === undefined ? (
              <Card>
                <EmptyState
                  isCompact
                  icon={CircleAlert}
                  tone="danger"
                  title={t("parentHome.notices.error")}
                  action={{ label: t("common.retry"), onPress: () => void notices.refetch() }}
                />
              </Card>
            ) : board.length === 0 ? (
              <Card>
                <EmptyState isCompact icon={Megaphone} title={t("parentHome.notices.emptyTitle")} description={t("parentHome.notices.emptyBody")} />
              </Card>
            ) : (
              <View className="gap-2">
                {board.map((n) => (
                  <NoticeCard
                    key={n.id}
                    notice={n}
                    isUnread={reads.scope ? isNoticeUnread(n, reads.scope) : false}
                    now={notices.now}
                    tz={day.tz}
                    dayKey={day.dayKey}
                    onPress={() => go({ pathname: parentStack.noticeDetail, params: { id: n.id } })}
                  />
                ))}
              </View>
            )}
          </View>
        </Reveal>
      ) : null}
    </Screen>
  );
}

export default function ParentHomeScreen() {
  return (
    <ParentScopeGate skeleton={<ParentLoadingSkeleton />}>
      {(child, scope) => <ParentHome key={child.student_id} child={child} scope={scope} />}
    </ParentScopeGate>
  );
}
