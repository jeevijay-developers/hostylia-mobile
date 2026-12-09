/**
 * Student Home (Phase 1 reference screen 2).
 *
 * Under the native large title "Home": greeting, KYC banner, room/bed card,
 * dues summary with the Pay CTA (→ Fees tab), today's mess, the gate pass
 * that matters now, "Attendance & Leave" (this month's %), the move-out
 * notice (or "Give notice" under the room while the stay is ACTIVE), quick
 * actions and the notice board (pinned / newest four, unread marked).
 *
 * Gates, as web StudentHome: Fees, Gate pass, Mess, Attendance and Notices
 * show only once KYC is verified AND the module is on (web `showFees` …
 * `kycComplete && can(module, "view")`; RLS returns nothing before that
 * anyway). Until then the KYC banner leads and the quick actions offer the
 * KYC upload instead. Every link targets a tab the shell rendered. Pull to
 * refresh reloads every section.
 *
 * Money stays integer paise; the Pay CTA only navigates (payment happens on
 * Fees, confirmed by the Razorpay webhook).
 */
import { useRouter } from "expo-router";
import {
  CalendarOff,
  CircleAlert,
  DoorOpen,
  FileUp,
  IndianRupee,
  Megaphone,
  MessageSquareWarning,
  QrCode,
  ShieldAlert,
  UserRound,
} from "lucide-react-native";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { RoomAllocationSheet } from "@/components/student/RoomAllocationSheet";
import {
  Banner,
  Button,
  Card,
  EmptyState,
  Reveal,
  Screen,
  SectionHeader,
  SkeletonCard,
  Text,
} from "@/design";
import { AttendanceHomeCard } from "@/features/attendance/components";
import { useAttendanceMonthSummary } from "@/features/attendance/queries";
import { pickHeadlinePass } from "@/features/gate-pass/model";
import { useMyGatePasses } from "@/features/gate-pass/queries";
import { MessHomeCard } from "@/features/mess/components";
import { minutesNowInTimezone, scheduleToday } from "@/features/mess/model";
import { usePropertyClock, useTodayMenus } from "@/features/mess/queries";
import { MoveOutHomeCard, stayStage } from "@/features/move-out/components";
import { useMyMoveOutNotice } from "@/features/move-out/queries";
import { NoticeCard } from "@/features/notices/components";
import { homeNotices, isNoticeUnread } from "@/features/notices/model";
import { usePropertyDayKey, useStudentNoticeReads, useStudentNotices } from "@/features/notices/queries";
import { useStudentPermissions } from "@/features/permissions/student";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import {
  DuesCard,
  GatePassStatusCard,
  QuickActions,
  RoomCard,
  type QuickAction,
} from "@/features/student/home-cards";
import { usePropertyToday } from "@/lib/property-time";
import { studentStack, studentTab } from "@/lib/routes";
import { useKycComplete, useStudentSelf } from "@/lib/student-queries";
import { useShellNavigate } from "@/lib/shell-navigation";
import { useStudentInvoices } from "@/features/fees/queries";

function greetingKey(hour: number): string {
  if (hour >= 5 && hour < 12) return "studentHome.greeting.morning";
  if (hour >= 12 && hour < 17) return "studentHome.greeting.afternoon";
  if (hour >= 17 && hour < 21) return "studentHome.greeting.evening";
  return "studentHome.greeting.night";
}

export default function StudentHomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const shellNavigate = useShellNavigate();
  const [roomSheetOpen, setRoomSheetOpen] = useState(false);
  // Links only target tabs the shell rendered (module flags, resolved before mount).
  const can = useShellWorkspace().permissions.can;
  const canFees = can("finance_view");
  const canGatePass = can("gate_passes_view");
  const canMess = can("mess_view");
  const canComplaints = can("complaints_view");
  const canNotices = can("notices_view");
  const canAttendance = can("attendance_view");
  // The allocation (and its notice fields) is readable with profile view.
  const canNotice = can("profile_view");
  // Requesting a pass needs the `gate_passes` edit permission (same check as
  // the Gate Pass tab), not just view access.
  const studentPerms = useStudentPermissions();
  const canWriteGatePass = !studentPerms.isLoading && studentPerms.can("gate_passes", "edit");
  const canWriteComplaint = !studentPerms.isLoading && studentPerms.can("complaints", "edit");
  const canProfile = can("profile_view");

  const student = useStudentSelf();
  const s = student.data;
  const studentId = s?.id ?? null;
  const propertyId = s?.property_id ?? null;
  const { today, tz } = usePropertyToday(propertyId);

  const {
    complete: kycComplete,
    isLoading: kycLoading,
    isError: kycError,
    refetch: refetchKyc,
  } = useKycComplete(studentId);
  // A failed KYC read is not "KYC not done": show a retry, not the upload prompt.
  const kycMissing = !kycLoading && !kycError && !kycComplete;
  // Web StudentHome: every module tile waits for verified KYC.
  const showFees = canFees && kycComplete;
  const showGatePass = canGatePass && kycComplete;
  const showNotices = canNotices && kycComplete;
  const invoices = useStudentInvoices(showFees ? studentId : null);
  const passes = useMyGatePasses(showGatePass ? studentId : null);
  // Web TodaysMessTile: only once KYC is verified (RLS mm_student_read needs it too),
  // on the property's clock, same query + cache entry as the Mess tab.
  const showMess = canMess && kycComplete;
  const messClock = usePropertyClock(showMess ? propertyId : null);
  const menus = useTodayMenus(showMess ? propertyId : null, messClock.today, !messClock.isLoading);
  const messSchedule = useMemo(
    () => scheduleToday(menus.data ?? [], messClock.nowMinutes),
    [menus.data, messClock.nowMinutes],
  );
  // Notices module off or KYC pending: no section, no read (same feed + cache as the Notices screen).
  const notices = useStudentNotices(showNotices ? propertyId : null);
  const noticeDay = usePropertyDayKey(showNotices ? propertyId : null);
  const reads = useStudentNoticeReads();
  const boardNotices = useMemo(
    () => homeNotices(notices.data ?? [], notices.now, noticeDay.dayKey),
    [notices.data, notices.now, noticeDay.dayKey],
  );
  // Web AttendanceLeaveSummary: this month's %, only once KYC is verified (RLS needs it too).
  const showAttendance = canAttendance && kycComplete;
  const attendance = useAttendanceMonthSummary(showAttendance ? studentId : null, today.slice(0, 7));
  const moveOut = useMyMoveOutNotice(canNotice ? studentId : null);
  const notice = moveOut.data ?? null;

  const firstName = s?.full_name?.trim().split(/\s+/)[0];
  const headlinePass = pickHeadlinePass(passes.data ?? []);

  const refreshing =
    student.isRefetching ||
    invoices.isRefetching ||
    passes.isRefetching ||
    notices.isRefetching ||
    attendance.isRefetching ||
    moveOut.isRefetching ||
    menus.isRefetching;
  const onRefresh = () => {
    void student.refetch();
    if (studentId) refetchKyc();
    void attendance.refetch();
    void moveOut.refetch();
    if (showFees) void invoices.refetch();
    if (showGatePass) void passes.refetch();
    if (showMess) void menus.refetch();
    if (showNotices) void notices.refetch();
  };

  const openNotice = (id: string) => {
    router.push({ pathname: studentStack.noticeDetail, params: { id } });
  };
  const canRequestPass = canWriteGatePass && kycComplete;
  const requestPass = () => shellNavigate({ pathname: studentTab.gatePass, params: { new: "1" } });

  // Each action opens a screen the student can actually use: module on, KYC
  // verified where web gates it, and the edit permission for "raise" / "request".
  const candidates: Array<QuickAction | null> = [
    kycMissing && studentId && canProfile
      ? { key: "kyc", label: t("studentHome.actions.kyc"), icon: FileUp, tone: "danger", onPress: () => router.push(studentStack.kyc) }
      : null,
    showFees
      ? { key: "fees", label: t("studentHome.actions.fees"), icon: IndianRupee, tone: "brand", onPress: () => shellNavigate(studentTab.fees) }
      : null,
    showGatePass && canRequestPass
      ? { key: "pass", label: t("studentHome.actions.pass"), icon: QrCode, tone: "info", onPress: requestPass }
      : null,
    canComplaints && kycComplete && canWriteComplaint
      ? { key: "complaint", label: t("studentHome.actions.complaint"), icon: MessageSquareWarning, tone: "warning", onPress: () => shellNavigate({ pathname: studentTab.complaints, params: { new: "1" } }) }
      : null,
    showAttendance
      ? { key: "leave", label: t("studentHome.actions.leave"), icon: CalendarOff, tone: "info", onPress: () => router.push({ pathname: studentStack.leave, params: { new: "1" } }) }
      : null,
    showNotices && propertyId
      ? { key: "notices", label: t("studentHome.actions.notices"), icon: Megaphone, tone: "neutral", onPress: () => router.push(studentStack.notices) }
      : null,
    canProfile
      ? { key: "profile", label: t("studentHome.actions.profile"), icon: UserRound, tone: "neutral", onPress: () => router.push(studentStack.profile) }
      : null,
  ];
  const available = candidates.filter((a): a is QuickAction => a !== null);
  // Two-column grid: keep an even count (at most six).
  const actions = available.slice(0, Math.min(6, available.length - (available.length % 2 === 1 && available.length > 1 ? 1 : 0)));

  // Cached data survives a failed background refetch: only a first-load failure blocks Home.
  if (student.isError && !s) {
    return (
      <Screen>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("studentHome.loadErrorTitle")}
          description={t("studentHome.loadErrorBody")}
          action={{ label: t("common.retry"), onPress: () => void student.refetch() }}
        />
      </Screen>
    );
  }

  return (
    <>
      <Screen refreshing={refreshing} onRefresh={onRefresh}>
        <Reveal index={0}>
          <View className="gap-0.5 px-1">
            <Text variant="subhead" color="muted">
              {t(greetingKey(Math.floor(minutesNowInTimezone(tz, new Date()) / 60)))}
            </Text>
            <Text variant="title2" numberOfLines={2}>
              {firstName ? t("studentHome.hello", { name: firstName }) : t("studentHome.helloNoName")}
            </Text>
          </View>
        </Reveal>

        {!student.isLoading && !s ? (
          <Card>
            <EmptyState
              icon={CircleAlert}
              title={t("studentHome.noRecordTitle")}
              description={t("student.noStudentRecord")}
              isCompact
            />
          </Card>
        ) : null}

        {kycError && studentId ? (
          <Reveal index={1}>
            <Banner
              tone="danger"
              icon={CircleAlert}
              title={t("studentHome.kycCheckErrorTitle")}
              description={t("studentHome.kycCheckErrorBody")}
              action={{ label: t("common.retry"), onPress: refetchKyc }}
            />
          </Reveal>
        ) : null}

        {kycMissing && studentId ? (
          <Reveal index={1}>
            <Banner
              tone="danger"
              icon={ShieldAlert}
              title={t("student.kycBannerTitle")}
              description={t("student.kycBannerDesc")}
              action={
                canProfile
                  ? { label: t("studentKyc.homeAction"), onPress: () => router.push(studentStack.kyc) }
                  : undefined
              }
            />
          </Reveal>
        ) : null}

        <Reveal index={1}>
          <View className="gap-2">
            <RoomCard student={s} isLoading={student.isLoading} onPress={() => setRoomSheetOpen(true)} />
            {/* Web: "Give Notice" on the Room tile while the stay is ACTIVE. */}
            {notice?.status === "ACTIVE" ? (
              <Button
                label={t("moveOut.give")}
                icon={DoorOpen}
                variant="ghost"
                size="sm"
                className="self-start"
                onPress={() => router.push(studentStack.giveNotice)}
              />
            ) : null}
          </View>
        </Reveal>

        {notice && stayStage(notice.status) ? (
          <Reveal index={1}>
            <MoveOutHomeCard notice={notice} onPress={() => router.push(studentStack.giveNotice)} />
          </Reveal>
        ) : null}

        {showFees && (student.isLoading || s) ? (
          <Reveal index={2}>
            <DuesCard
              invoices={invoices.data ?? []}
              todayKey={today}
              isLoading={student.isLoading || invoices.isLoading}
              isError={invoices.isError}
              onRetry={() => void invoices.refetch()}
              onPay={() => shellNavigate(studentTab.fees)}
            />
          </Reveal>
        ) : null}

        {showGatePass && (student.isLoading || s) ? (
          <Reveal index={3}>
            <GatePassStatusCard
              pass={headlinePass}
              isLoading={student.isLoading || passes.isLoading}
              canRequest={canRequestPass}
              timeZone={tz}
              onOpen={() =>
                headlinePass
                  ? router.push({ pathname: studentStack.gatePassDetail, params: { id: headlinePass.id } })
                  : shellNavigate(studentTab.gatePass)
              }
              onRequest={requestPass}
            />
          </Reveal>
        ) : null}

        {showMess && s ? (
          <Reveal index={4}>
            <MessHomeCard
              schedule={messSchedule}
              isLoading={messClock.isLoading || menus.isLoading}
              isError={menus.isError && menus.data === undefined}
              onRetry={() => void menus.refetch()}
              onPress={() => shellNavigate(studentTab.mess)}
            />
          </Reveal>
        ) : null}

        {showAttendance && s ? (
          <Reveal index={5}>
            <AttendanceHomeCard
              summary={attendance.data}
              isLoading={attendance.isLoading}
              isError={attendance.isError && attendance.data === undefined}
              onRetry={() => void attendance.refetch()}
              onRequestLeave={() => router.push({ pathname: studentStack.leave, params: { new: "1" } })}
              onOpen={() => router.push(studentStack.attendance)}
            />
          </Reveal>
        ) : null}

        {s ? (
          <Reveal index={5}>
            <View className="gap-3">
              <SectionHeader title={t("studentHome.actions.title")} />
              <QuickActions actions={actions} />
            </View>
          </Reveal>
        ) : null}

        {showNotices && propertyId ? (
          <Reveal index={6}>
            <View className="gap-3">
              <SectionHeader
                title={t("student.noticeTitle")}
                actionLabel={t("student.noticeSeeAll")}
                onAction={() => router.push(studentStack.notices)}
                actionAccessibilityLabel={t("studentHome.notices.seeAllA11y")}
              />
              {notices.isLoading ? (
                <View accessibilityRole="progressbar" accessibilityLabel={t("common.loading")} className="gap-2">
                  <SkeletonCard lines={2} />
                  <SkeletonCard lines={2} />
                </View>
              ) : notices.isError && notices.data === undefined ? (
                <Card>
                  <EmptyState
                    icon={CircleAlert}
                    tone="danger"
                    title={t("studentHome.notices.error")}
                    action={{ label: t("common.retry"), onPress: () => void notices.refetch() }}
                    isCompact
                  />
                </Card>
              ) : boardNotices.length === 0 ? (
                <Card>
                  <EmptyState icon={Megaphone} title={t("student.noticePlaceholder")} isCompact />
                </Card>
              ) : (
                <View className="gap-2">
                  {boardNotices.map((n) => (
                    <NoticeCard
                      key={n.id}
                      notice={n}
                      isUnread={reads.scope ? isNoticeUnread(n, reads.scope) : false}
                      now={notices.now}
                      tz={noticeDay.tz}
                      dayKey={noticeDay.dayKey}
                      onPress={() => openNotice(n.id)}
                    />
                  ))}
                </View>
              )}
            </View>
          </Reveal>
        ) : null}
      </Screen>

      <RoomAllocationSheet isOpen={roomSheetOpen} onOpenChange={setRoomSheetOpen} student={s} />
    </>
  );
}
