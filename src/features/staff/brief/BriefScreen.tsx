/**
 * Daily Brief (V2-PLAN §4 Warden tab 1, Phase 3.1; web
 * src/components/warden/brief/WardenBriefScreen.tsx at parity, phone layout).
 * A role-agnostic staff module: the Warden Brief tab and the Hostel Admin
 * Operations hub ("Brief" segment) both render it with their StaffScope.
 *
 * 1. Greeting on the property's clock (date, "Good morning, <first name>").
 * 2. KPI tiles: Active students, Present (an active student with no row today
 *    counts as present, web), Absent, Pending complaints, Pending gate passes,
 *    Visitors today, Overdue returns, Late returns. Each opens its module.
 * 3. Quick access: the permitted secondary modules (+ gate scan).
 * 4. Today's priorities: overdue out-passes, pending gate passes (3 newest),
 *    pending complaints (3 nearest SLA), late returns, today's visitors, the
 *    mess menu link.
 * 5. KYC approvals (web KycApprovalsCard, 3 rows, any warden of the property).
 * 6. Recent activity (newest 5 of today; "See all" → Activity).
 *
 * Gating: every tile, panel and link needs the permission of the module it
 * reads or opens (StaffModuleGuard keys, src/features/staff/modules.ts);
 * a closed module's reads never run. Web shows every tile and lets RLS
 * return nothing; mobile hides it instead of showing a misleading 0.
 *
 * Live: one realtime channel (gate passes, complaints, gate events,
 * attendance) + a 60 s clock for "overdue", SLA countdowns and midnight.
 * Pull to refresh refetches everything.
 */
import {
  AlarmClock,
  CalendarClock,
  CircleCheck,
  DoorOpen,
  Hourglass,
  LogIn,
  MessageSquareWarning,
  TriangleAlert,
  UserCheck,
  UserPlus,
  Users,
  UserX,
  Utensils,
} from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Card,
  IconWell,
  ListRow,
  Reveal,
  Screen,
  SectionHeader,
  StatusBadge,
  Text,
  TonePill,
} from "@/design";
import { complaintPriorityVisual } from "@/features/complaints/model";
import { useWorkspace } from "@/features/auth/use-workspace";
import { useMyProfileSummary } from "@/features/shell/header";
import { useNow } from "@/hooks/use-now";
import { minutesNowInTimezone } from "@/features/mess/model";
import { useFormatters } from "@/lib/format";
import type { StatusTone } from "@/theme/status";

import { describeActivity, ACTIVITY_VISUAL } from "../activity/model";
import { useStaffActivity } from "../activity/queries";
import { StaffNoProperty } from "../components/StaffModuleGuard";
import { KycQueueList } from "../kyc/KycQueueList";
import { useStaffUnreadChatCount } from "../messages/queries";
import { canOpenStaffModule } from "../modules";
import { useStaffRealtime } from "../shared/live";
import { useAttendanceDay, useStaffToday } from "../shared/today";
import { resolveGateAccess } from "../gate/model";
import { useStaffNavigator } from "../staff-navigator";
import type { StaffModuleProps } from "../staff-scope";
import { BriefKpiGrid, type BriefKpi } from "./components/BriefKpiGrid";
import { BriefPanel } from "./components/BriefPanel";
import { BriefQuickAccess } from "./components/BriefQuickAccess";
import { attendanceCounts, complaintSla, firstName, greetingKey, hoursLate, pendingPassVisual } from "./model";
import {
  useBriefLateReturns,
  useBriefOutPasses,
  useBriefPendingComplaints,
  useBriefPendingPasses,
  useBriefStudentCount,
  useBriefVisitorsToday,
  type BriefVisitor,
} from "./queries";

const ACTIVITY_PREVIEW = 5;

function visitorVisual(status: string): { tone: StatusTone; icon: typeof LogIn; key: string } {
  switch (status) {
    case "CHECKED_IN":
      return { tone: "success", icon: LogIn, key: "checked_in" };
    case "CHECKED_OUT":
      return { tone: "neutral", icon: CircleCheck, key: "checked_out" };
    case "REJECTED":
    case "CANCELLED":
    case "EXPIRED":
      return { tone: "neutral", icon: UserX, key: status.toLowerCase() };
    default:
      return { tone: "info", icon: UserPlus, key: "expected" };
  }
}

export function BriefScreen({ role, tenantId, propertyId, permissions }: StaffModuleProps) {
  const { t } = useTranslation();
  const nav = useStaffNavigator();
  const now = useNow(60_000);
  const day = useStaffToday(propertyId, now);
  const fmt = useFormatters(day.tz);
  const profile = useMyProfileSummary();
  const { can } = permissions;

  const canStudents = can("students_view");
  const canAttendance = canOpenStaffModule(can, "attendance");
  const canComplaints = canOpenStaffModule(can, "complaints");
  const canPasses = can("gate_passes_view");
  const canVisitors = can("visitors_view");
  const canEvents = can("gate_events");
  const canMess = canOpenStaffModule(can, "mess");
  // Overdue returns open the Gate "currently out" list (Scan tab) when the
  // caller may scan, else the tab that still shows passes.
  const gateAccess = resolveGateAccess(can);
  const overdueTab = gateAccess.scan ? "scan" : gateAccess.feed ? "feed" : "approvals";

  const scope = { tenantId, propertyId };
  const studentsQ = useBriefStudentCount({ ...scope, enabled: canStudents || canAttendance });
  const attendanceQ = useAttendanceDay(tenantId, propertyId, day.today, canAttendance && day.isReady);
  const complaintsQ = useBriefPendingComplaints({ ...scope, enabled: canComplaints });
  const pendingQ = useBriefPendingPasses({ ...scope, enabled: canPasses });
  const outQ = useBriefOutPasses({ ...scope, enabled: canPasses });
  const lateQ = useBriefLateReturns({ ...scope, enabled: canEvents }, day);
  const visitorsQ = useBriefVisitorsToday({ ...scope, enabled: canVisitors }, day);
  const activity = useStaffActivity({ tenantId, propertyId, day, enabled: true });
  // Messages is warden-only (modules.ts); the count follows the shell's messages realtime.
  const { userId } = useWorkspace();
  const unreadChats = useStaffUnreadChatCount({ tenantId, propertyId, userId }, role === "WARDEN");
  useStaffRealtime(propertyId);

  const hasNoProperty = !propertyId;
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  const onRefresh = () => {
    setPullRefreshing(true);
    // refetch() also runs a disabled query, so only the reads this member may run.
    const reads: Array<[boolean, { refetch: () => Promise<unknown> }]> = [
      [canStudents || canAttendance, studentsQ],
      [canAttendance, attendanceQ],
      [canComplaints, complaintsQ],
      [canPasses, pendingQ],
      [canPasses, outQ],
      [canEvents, lateQ],
      [canVisitors, visitorsQ],
      [role === "WARDEN" && !!userId, unreadChats],
    ];
    const runs = hasNoProperty ? [] : [...reads.filter(([on]) => on).map(([, q]) => q.refetch()), activity.refetch()];
    void Promise.allSettled(runs).finally(() => setPullRefreshing(false));
  };

  const isPending = (q: { isPending: boolean; fetchStatus: string }) => q.isPending && q.fetchStatus !== "idle";
  const dayPending = !!propertyId && !day.isReady;
  const studentTotal = studentsQ.data ?? 0;
  const counts = attendanceCounts(attendanceQ.data ?? [], studentTotal);

  // ─── KPIs ────────────────────────────────────────────────────────────────
  const kpis: BriefKpi[] = [];
  if (canStudents) {
    kpis.push({
      key: "students",
      icon: Users,
      tone: "info",
      label: t("staff.brief.kpi.activeStudents"),
      value: studentTotal,
      caption: t("staff.brief.kpi.registered"),
      isLoading: isPending(studentsQ),
      isError: studentsQ.isError,
      onRetry: () => void studentsQ.refetch(),
      onPress: () => nav.toStudents(),
      hint: t("brief.kpi.studentsHint"),
    });
  }
  if (canAttendance) {
    const loading = isPending(studentsQ) || isPending(attendanceQ) || dayPending;
    const failed = studentsQ.isError || attendanceQ.isError;
    const retry = () => {
      if (studentsQ.isError) void studentsQ.refetch();
      if (attendanceQ.isError) void attendanceQ.refetch();
    };
    kpis.push(
      {
        key: "present",
        icon: UserCheck,
        tone: "success",
        label: t("brief.kpi.present"),
        value: counts.PRESENT,
        caption: t("brief.kpi.presentCaption", { total: studentTotal }),
        isLoading: loading,
        isError: failed,
        onRetry: retry,
        onPress: () => nav.toAttendance("PRESENT"),
        hint: t("staffAttendance.briefHint"),
      },
      {
        key: "absent",
        icon: UserX,
        tone: "danger",
        label: t("brief.kpi.absent"),
        value: counts.ABSENT,
        caption: t("brief.kpi.today"),
        isLoading: loading,
        isError: failed,
        onRetry: retry,
        onPress: () => nav.toAttendance("ABSENT"),
        hint: t("staffAttendance.briefHint"),
      },
    );
  }
  if (canComplaints) {
    kpis.push({
      key: "complaints",
      icon: MessageSquareWarning,
      tone: "warning",
      label: t("staff.brief.kpi.pendingComplaints"),
      value: complaintsQ.data?.total ?? 0,
      caption: t("staff.brief.kpi.toResolve"),
      isLoading: isPending(complaintsQ),
      isError: complaintsQ.isError,
      onRetry: () => void complaintsQ.refetch(),
      onPress: () => nav.toComplaints({ status: "PENDING" }),
      hint: t("brief.kpi.complaintsHint"),
    });
  }
  if (canPasses) {
    kpis.push({
      key: "passes",
      icon: DoorOpen,
      tone: "brand",
      label: t("staff.brief.kpi.pendingPasses"),
      value: pendingQ.data?.total ?? 0,
      caption: t("staff.brief.kpi.awaitingApproval"),
      isLoading: isPending(pendingQ),
      isError: pendingQ.isError,
      onRetry: () => void pendingQ.refetch(),
      onPress: () => nav.toGate("approvals"),
      hint: t("brief.kpi.approvalsHint"),
    });
  }
  if (canVisitors) {
    kpis.push({
      key: "visitors",
      icon: UserPlus,
      tone: "info",
      label: t("staff.brief.kpi.visitorsToday"),
      value: visitorsQ.data?.total ?? 0,
      caption: t("staff.brief.kpi.expectedOrIn"),
      isLoading: isPending(visitorsQ) || dayPending,
      isError: visitorsQ.isError,
      onRetry: () => void visitorsQ.refetch(),
      onPress: () => nav.toGate("visitors"),
      hint: t("staff.brief.kpi.visitorsHint"),
    });
  }
  if (canPasses) {
    const overdueTotal = outQ.data?.overdueTotal ?? 0;
    kpis.push({
      key: "overdue",
      icon: TriangleAlert,
      tone: overdueTotal > 0 ? "danger" : "neutral",
      label: t("brief.kpi.overdue"),
      value: overdueTotal,
      caption: t("staff.brief.kpi.outOnPass", { count: outQ.data?.outTotal ?? 0 }),
      isLoading: isPending(outQ),
      isError: outQ.isError,
      onRetry: () => void outQ.refetch(),
      onPress: () => nav.toGate(overdueTab),
      hint: t("brief.kpi.gateHint"),
    });
  }
  if (canEvents) {
    const lateTotal = lateQ.data?.total ?? 0;
    kpis.push({
      key: "late",
      icon: AlarmClock,
      tone: lateTotal > 0 ? "warning" : "neutral",
      label: t("staff.brief.kpi.lateReturns"),
      value: lateTotal,
      caption: t("brief.kpi.today"),
      isLoading: isPending(lateQ) || dayPending,
      isError: lateQ.isError,
      onRetry: () => void lateQ.refetch(),
      onPress: () => nav.toGate("feed", "late-today"),
      hint: t("brief.kpi.gateHint"),
    });
  }

  // ─── Render ──────────────────────────────────────────────────────────────
  const name = firstName(profile.data?.full_name);
  const greeting = t(greetingKey(Math.floor(minutesNowInTimezone(day.tz, new Date(now)) / 60)));

  const kycSection = (
    <Reveal index={5}>
      <View className="gap-3">
        <SectionHeader title={t("warden.kyc.title")} subtitle={t("warden.kyc.subtitle")} />
        {/* Web KycApprovalsCard: the property's queue, any warden of it may decide (RPC re-checks). */}
        <KycQueueList
          tenantId={tenantId}
          propertyId={propertyId}
          canReview
          layout="embedded"
          maxRows={3}
          onSeeAll={canOpenStaffModule(can, "students") ? () => nav.toKycQueue() : undefined}
        />
      </View>
    </Reveal>
  );

  return (
    <Screen refreshing={isPullRefreshing} onRefresh={onRefresh}>
      <Reveal index={0}>
        <View className="gap-0.5 px-1">
          <Text variant="subhead" color="muted">
            {fmt.weekdayDayMonth(new Date(now))}
          </Text>
          <Text variant="title2" accessibilityRole="header">
            {name ? t("staff.brief.greetingName", { greeting, name }) : greeting}
          </Text>
          <Text variant="subhead" color="muted">
            {t("staff.brief.lead")}
          </Text>
        </View>
      </Reveal>

      {hasNoProperty ? (
        <>
          <Card padded={false}>
            <StaffNoProperty isCompact />
          </Card>
          <BriefQuickAccess can={can} role={role} nav={nav} unreadChats={unreadChats.data ?? 0} />
          {canMess ? <MessLinkCard onPress={() => nav.toMess()} /> : null}
          {kycSection}
        </>
      ) : (
        <>
          {kpis.length > 0 ? (
            <Reveal index={1}>
              <BriefKpiGrid kpis={kpis} />
            </Reveal>
          ) : null}

          <Reveal index={2}>
            <BriefQuickAccess can={can} role={role} nav={nav} unreadChats={unreadChats.data ?? 0} />
          </Reveal>

          <Reveal index={3}>
            <View className="gap-5">
              <SectionHeader title={t("staff.brief.priorities")} />

              {canPasses ? (
                <BriefPanel
                  title={t("brief.overdue.title")}
                  subtitle={t("brief.overdue.subtitle")}
                  count={outQ.data?.overdueTotal}
                  onSeeAll={(outQ.data?.overdueTotal ?? 0) > 0 ? () => nav.toGate(overdueTab) : undefined}
                  seeAllA11y={t("staff.brief.seeAllOverdue")}
                  isLoading={isPending(outQ)}
                  isError={outQ.isError}
                  errorTitle={t("staff.brief.errors.overdue")}
                  onRetry={() => void outQ.refetch()}
                  empty={{
                    icon: CircleCheck,
                    title: t("brief.overdue.none"),
                    description:
                      (outQ.data?.outTotal ?? 0) > 0
                        ? t("brief.overdue.outCount", { count: outQ.data?.outTotal ?? 0 })
                        : undefined,
                  }}
                >
                  {(outQ.data?.overdue ?? []).map((p) => {
                    const late = hoursLate(p.expectedInAt, now);
                    const lateLabel = late > 0 ? t("brief.overdue.late", { count: late }) : t("brief.overdue.justNow");
                    return (
                      <ListRow
                        key={p.id}
                        title={p.student.name ?? p.passNumber}
                        subtitle={[p.student.room ? t("brief.room", { room: p.student.room }) : null, p.destination ?? p.reason]
                          .filter(Boolean)
                          .join(" · ")}
                        meta={t("brief.overdue.dueAt", { time: fmt.dateTime(p.expectedInAt) })}
                        leading={<IconWell icon={TriangleAlert} tone="danger" size={40} shape="circle" />}
                        trailing={<TonePill tone="danger" icon={TriangleAlert} label={lateLabel} />}
                        trailingAccessibilityLabel={lateLabel}
                        onPress={() => nav.toGatePassDetail(p.id)}
                      />
                    );
                  })}
                </BriefPanel>
              ) : null}

              {canPasses ? (
                <BriefPanel
                  title={t("staff.brief.pendingPasses.title")}
                  subtitle={t("staff.brief.pendingPasses.subtitle")}
                  count={pendingQ.data?.total}
                  onSeeAll={() => nav.toGate("approvals")}
                  seeAllA11y={t("staff.brief.pendingPasses.seeAllA11y")}
                  isLoading={isPending(pendingQ)}
                  isError={pendingQ.isError}
                  errorTitle={t("staff.brief.errors.passes")}
                  onRetry={() => void pendingQ.refetch()}
                  empty={{ icon: CircleCheck, title: t("staff.brief.pendingPasses.none") }}
                >
                  {(pendingQ.data?.rows ?? []).map((p) => {
                    const visual = pendingPassVisual(p.status, t);
                    return (
                      <ListRow
                        key={p.id}
                        title={p.student.name ?? t("staff.brief.student")}
                        subtitle={[
                          p.student.room ? t("brief.room", { room: p.student.room }) : null,
                          t("staff.brief.pendingPasses.out", { time: fmt.dateTime(p.outAt) }),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                        leading={<IconWell icon={DoorOpen} tone="brand" size={40} shape="circle" />}
                        trailing={<TonePill tone={visual.tone} icon={visual.icon} label={visual.label} />}
                        trailingAccessibilityLabel={visual.label}
                        onPress={() => nav.toGatePassDetail(p.id)}
                      />
                    );
                  })}
                </BriefPanel>
              ) : null}

              {canComplaints ? (
                <BriefPanel
                  title={t("staff.brief.pendingComplaints.title")}
                  subtitle={t("staff.brief.pendingComplaints.subtitle")}
                  count={complaintsQ.data?.total}
                  onSeeAll={() => nav.toComplaints({ status: "PENDING" })}
                  seeAllA11y={t("staff.brief.pendingComplaints.seeAllA11y")}
                  isLoading={isPending(complaintsQ)}
                  isError={complaintsQ.isError}
                  errorTitle={t("staff.brief.errors.complaints")}
                  onRetry={() => void complaintsQ.refetch()}
                  skeletonRows={3}
                  empty={{ icon: CircleCheck, title: t("staff.brief.pendingComplaints.none") }}
                >
                  {(complaintsQ.data?.rows ?? []).map((c) => {
                    const priority = complaintPriorityVisual(c.priority);
                    const priorityLabel = t(priority.labelKey);
                    const sla = complaintSla(c, t, now);
                    return (
                      <ListRow
                        key={c.id}
                        title={c.title}
                        subtitle={[c.complaintNumber, c.room ? t("brief.room", { room: c.room }) : null, c.category]
                          .filter(Boolean)
                          .join(" · ")}
                        leading={<IconWell icon={priority.icon} tone={priority.tone} size={40} shape="circle" />}
                        trailing={<TonePill tone={sla.tone} icon={sla.icon} label={sla.label} />}
                        trailingAccessibilityLabel={`${t("staff.brief.priorityA11y", { priority: priorityLabel })}, ${sla.label}`}
                        onPress={() => nav.toComplaintDetail(c.id)}
                      />
                    );
                  })}
                </BriefPanel>
              ) : null}

              {canEvents ? (
                <BriefPanel
                  title={t("staff.brief.late.title")}
                  subtitle={t("staff.brief.late.subtitle")}
                  count={lateQ.data?.total}
                  onSeeAll={(lateQ.data?.total ?? 0) > 0 ? () => nav.toGate("feed", "late-today") : undefined}
                  seeAllA11y={t("staff.brief.late.seeAllA11y")}
                  isLoading={isPending(lateQ) || dayPending}
                  isError={lateQ.isError}
                  errorTitle={t("staff.brief.errors.late")}
                  onRetry={() => void lateQ.refetch()}
                  skeletonRows={1}
                  empty={{ icon: CircleCheck, title: t("staff.brief.late.none") }}
                >
                  {(lateQ.data?.rows ?? []).map((e) => {
                    const label = t("staff.brief.late.pill");
                    return (
                      <ListRow
                        key={e.id}
                        title={e.student.name ?? t("staff.brief.student")}
                        subtitle={e.student.room ? t("brief.room", { room: e.student.room }) : undefined}
                        meta={t("staff.brief.late.returnedAt", { time: fmt.time(e.eventAt) })}
                        leading={<IconWell icon={AlarmClock} tone="warning" size={40} shape="circle" />}
                        trailing={<TonePill tone="warning" icon={AlarmClock} label={label} />}
                        trailingAccessibilityLabel={label}
                        onPress={() => nav.toGate("feed", "late-today")}
                      />
                    );
                  })}
                </BriefPanel>
              ) : null}

              {canVisitors ? (
                <BriefPanel
                  title={t("brief.visitors.title")}
                  count={visitorsQ.data?.total}
                  onSeeAll={(visitorsQ.data?.total ?? 0) > 0 ? () => nav.toGate("visitors") : undefined}
                  seeAllA11y={t("brief.visitors.seeAllA11y")}
                  isLoading={isPending(visitorsQ) || dayPending}
                  isError={visitorsQ.isError}
                  errorTitle={t("brief.visitors.error")}
                  onRetry={() => void visitorsQ.refetch()}
                  skeletonRows={1}
                  empty={{ icon: CalendarClock, tone: "neutral", title: t("brief.visitors.none") }}
                >
                  {(visitorsQ.data?.rows ?? []).slice(0, 5).map((v) => (
                    <VisitorRow key={v.id} visitor={v} onPress={() => nav.toGate("visitors")} formatTime={fmt.time} />
                  ))}
                </BriefPanel>
              ) : null}

              {canMess ? <MessLinkCard onPress={() => nav.toMess()} /> : null}
            </View>
          </Reveal>

          {kycSection}

          <Reveal index={6}>
            <BriefPanel
              title={t("warden.recentActivity")}
              subtitle={t("staff.brief.activitySubtitle")}
              onSeeAll={activity.items.length > 0 ? () => nav.toActivity() : undefined}
              seeAllA11y={t("staff.brief.activitySeeAllA11y")}
              isLoading={activity.isLoading}
              isError={activity.isError}
              errorTitle={t("staff.brief.errors.activity")}
              onRetry={() => void activity.refetch()}
              skeletonRows={3}
              empty={{ icon: Hourglass, tone: "neutral", title: t("warden.noActivity") }}
            >
              {activity.items.slice(0, ACTIVITY_PREVIEW).map((item) => {
                const text = describeActivity(t, item);
                const visual = ACTIVITY_VISUAL[item.kind];
                return (
                  <ListRow
                    key={item.id}
                    title={text.title}
                    subtitle={text.detail || undefined}
                    meta={fmt.time(item.at)}
                    leading={<IconWell icon={visual.icon} tone={visual.tone} size={36} shape="circle" />}
                    hasChevron={false}
                  />
                );
              })}
            </BriefPanel>
          </Reveal>
        </>
      )}
    </Screen>
  );

}

function VisitorRow({
  visitor,
  onPress,
  formatTime,
}: {
  visitor: BriefVisitor;
  onPress: () => void;
  formatTime: (value: string) => string;
}) {
  const { t } = useTranslation();
  const when = visitor.checkedInAt ?? visitor.expectedAt;
  const visual = visitorVisual(visitor.status);
  const label = t(`staff.brief.visitorStatus.${visual.key}`);
  return (
    <ListRow
      title={visitor.name}
      subtitle={[visitor.host.name ? t("brief.visitors.visiting", { name: visitor.host.name }) : null, visitor.purpose]
        .filter(Boolean)
        .join(" · ")}
      meta={when ? formatTime(when) : undefined}
      leading={<IconWell icon={visual.icon} tone={visual.tone} size={40} shape="circle" />}
      trailing={<StatusBadge status={visitor.status} label={label} tone={visual.tone} />}
      trailingAccessibilityLabel={label}
      onPress={onPress}
    />
  );
}

/** Web MessMenuLinkCard: publish or update today's menu. */
function MessLinkCard({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <Card padded={false}>
      <ListRow
        title={t("warden.manageMess")}
        subtitle={t("staff.brief.messSub")}
        leading={<IconWell icon={Utensils} tone="brand" size={40} />}
        onPress={onPress}
      />
    </Card>
  );
}
