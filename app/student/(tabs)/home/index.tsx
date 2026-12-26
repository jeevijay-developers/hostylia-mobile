/**
 * Student Home — Liquid Glass redesign (2026-12).
 *
 * Over the ambient ground, top to bottom: the glass header (Hostylia
 * lockup, bell, avatar → Profile & Settings; greeting, "Residency • City"), the KYC / error
 * banners when relevant, Room + Attendance tiles, the Fees hero (Pay now →
 * Fees tab), Quick actions (four), Today (next meal, gate pass) and the
 * newest notices. The floating glass tab bar sits above (tabs layout).
 *
 * Gates, as web StudentHome: Fees, Gate pass, Mess, Attendance and Notices
 * show only once KYC is verified AND the module is on (web `showFees` …
 * `kycComplete && can(module, "view")`; RLS returns nothing before that
 * anyway). Until then the KYC banner leads and the quick actions offer the
 * KYC upload instead. Every link targets a tab the shell rendered. Pull to
 * refresh reloads every section.
 *
 * Money stays integer paise; the Pay CTA only navigates (payment happens on
 * Fees, confirmed by the Easebuzz webhook).
 */
import { useRouter } from "expo-router";
import {
  Building2,
  Calendar,
  CircleAlert,
  DoorOpen,
  Droplet,
  FileUp,
  GraduationCap,
  IndianRupee,
  Megaphone,
  PartyPopper,
  ShieldAlert,
  Siren,
  UserRound,
  Utensils,
  Wrench,
  type LucideIcon,
} from "lucide-react-native";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { RoomAllocationSheet } from "@/components/student/RoomAllocationSheet";
import {
  Banner,
  Button,
  EmptyState,
  FrostCard,
  GateIcon,
  GlassRowCard,
  GlassSectionTitle,
  GlassSkeletonCard,
  GlassScreen,
  Reveal,
  RowPillButton,
} from "@/design";
import { useAttendanceMonthRecords } from "@/features/attendance/queries";
import { isOverduePass, pickHeadlinePass } from "@/features/gate-pass/model";
import { useMyGatePasses } from "@/features/gate-pass/queries";
import {
  featuredMeal,
  formatServeTime,
  joinMenuItems,
  mealVisual,
  menuItemNames,
  menuTitle,
  minutesNowInTimezone,
  scheduleToday,
} from "@/features/mess/model";
import { usePropertyClock, useTodayMenus } from "@/features/mess/queries";
import { MoveOutHomeCard, stayStage } from "@/features/move-out/components";
import { useMyMoveOutNotice } from "@/features/move-out/queries";
import { homeNotices, isNoticeUnread, noticeCategory, noticeTime, type NoticeCategory } from "@/features/notices/model";
import { usePropertyDayKey, useStudentNoticeReads, useStudentNotices } from "@/features/notices/queries";
import { useStudentPermissions } from "@/features/permissions/student";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { summariseDues } from "@/features/student/dues";
import {
  FeesHero,
  InfoTile,
  MealCard,
  QuickActionRow,
  type GlassQuickAction,
} from "@/features/student/home-glass";
import { StudentTabHeader } from "@/features/student/StudentTabHeader";
import { useStudentInvoices } from "@/features/fees/queries";
import { useFormatters } from "@/lib/format";
import { usePropertyToday } from "@/lib/property-time";
import { studentStack, studentTab } from "@/lib/routes";
import { useShellNavigate } from "@/lib/shell-navigation";
import { useKycComplete, useStudentSelf } from "@/lib/student-queries";
import { useGlassUi } from "@/theme/use-theme-colors";

function greetingKey(hour: number): string {
  if (hour >= 5 && hour < 12) return "studentHome.greeting.morning";
  if (hour >= 12 && hour < 17) return "studentHome.greeting.afternoon";
  if (hour >= 17 && hour < 21) return "studentHome.greeting.evening";
  return "studentHome.greeting.night";
}

const NOTICE_ICON: Record<NoticeCategory, LucideIcon> = {
  MESS: Utensils,
  MAINTENANCE: Droplet,
  ACADEMIC: GraduationCap,
  FACILITIES: Building2,
  EVENT: PartyPopper,
  EMERGENCY: Siren,
};

export default function StudentHomeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const shellNavigate = useShellNavigate();
  const c = useGlassUi();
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
  const fmt = useFormatters(tz);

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
  const noticeFmt = useFormatters(noticeDay.tz);
  const reads = useStudentNoticeReads();
  const boardNotices = useMemo(
    () => homeNotices(notices.data ?? [], notices.now, noticeDay.dayKey).slice(0, 2),
    [notices.data, notices.now, noticeDay.dayKey],
  );
  // Attendance tile: whether today has a mark, only once KYC is verified (RLS needs it too).
  const showAttendance = canAttendance && kycComplete;
  const attendance = useAttendanceMonthRecords(showAttendance ? studentId : null, today.slice(0, 7));
  const markedToday = (attendance.data ?? []).some((r) => r.attendance_date === today);
  // A failed first read is not an answer ("No menu published", "No active pass", "Not marked yet"):
  // the tile says so and a tap retries it. Cached data still shows after a failed background refetch.
  const isMenuError = menus.isError && menus.data === undefined;
  const isPassError = passes.isError && passes.data === undefined;
  const isAttendanceError = attendance.isError && attendance.data === undefined;
  const attendanceValue = isAttendanceError
    ? t("studentHome.couldNotLoad")
    : markedToday
      ? t("studentHome.attendance.marked")
      : t("studentHome.attendance.notMarked");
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

  const canRequestPass = canWriteGatePass && kycComplete;
  const requestPass = () => shellNavigate({ pathname: studentTab.gatePass, params: { new: "1" } });

  // Each action opens a screen the student can actually use: module on, KYC
  // verified where web gates it, and the edit permission for "raise" / "request".
  const candidates: Array<GlassQuickAction | null> = [
    kycMissing && studentId && canProfile
      ? { key: "kyc", label: t("studentHome.quick.kyc"), icon: FileUp, color: c.actionKyc, onPress: () => router.push(studentStack.kyc) }
      : null,
    showGatePass && canRequestPass
      ? { key: "pass", label: t("studentHome.quick.pass"), icon: GateIcon, color: c.actionPass, onPress: requestPass }
      : null,
    canComplaints && kycComplete && canWriteComplaint
      ? { key: "complaint", label: t("studentHome.quick.complaint"), icon: Wrench, color: c.actionIssue, onPress: () => shellNavigate({ pathname: studentTab.complaints, params: { new: "1" } }) }
      : null,
    showAttendance
      ? { key: "leave", label: t("studentHome.quick.leave"), icon: Calendar, color: c.actionLeave, onPress: () => router.push({ pathname: studentStack.leave, params: { new: "1" } }) }
      : null,
    showNotices && propertyId
      ? { key: "notices", label: t("studentHome.quick.notices"), icon: Megaphone, color: c.actionNotices, onPress: () => router.push(studentStack.notices) }
      : null,
    showFees
      ? { key: "fees", label: t("studentHome.quick.fees"), icon: IndianRupee, color: c.actionIssue, onPress: () => shellNavigate(studentTab.fees) }
      : null,
    canProfile
      ? { key: "profile", label: t("studentHome.quick.profile"), icon: UserRound, color: c.actionNotices, onPress: () => router.push(studentStack.profile) }
      : null,
  ];
  const actions = candidates.filter((a): a is GlassQuickAction => a !== null).slice(0, 4);

  // ─── Derived card content ─────────────────────────────────────────────────

  const bed = s?.allocation?.beds ?? null;
  const roomNumber = bed?.rooms?.room_number;
  const place = [s?.property_name, s?.property_city].filter(Boolean).join(" • ") || null;
  const greeting = t(greetingKey(Math.floor(minutesNowInTimezone(tz, new Date()) / 60)));

  const dues = summariseDues(invoices.data ?? [], today);
  const duesChip = dues.count === 0 ? "paid" : dues.overdue > 0 ? "overdue" : "upcoming";

  const featured = featuredMeal(messSchedule);
  const mealKey = featured ? mealVisual(featured.meal.menu.meal).key : null;
  const mealName = mealKey
    ? mealKey === "OTHER"
      ? (menuTitle(featured!.meal.menu) ?? t("studentHome.mess.other"))
      : t(`studentHome.mess.meal.${mealKey.toLowerCase()}`)
    : null;
  const mealItems = featured
    ? joinMenuItems(menuItemNames(featured.meal.menu)) || menuTitle(featured.meal.menu) || t("studentHome.mess.noItems")
    : null;

  const passOverdue = headlinePass ? isOverduePass(headlinePass) : false;
  const passLine = headlinePass
    ? headlinePass.status === "ACTIVE"
      ? t(passOverdue ? "studentHome.pass.wasDue" : "studentHome.pass.backBy", { time: fmt.dateTime(headlinePass.expected_in_at) })
      : headlinePass.status === "APPROVED"
        ? t("studentHome.pass.leaveFrom", { time: fmt.dateTime(headlinePass.out_at) })
        : t("studentHome.pass.requestedFor", { time: fmt.dateTime(headlinePass.out_at) })
    : t("studentHome.pass.noneShort");

  // Cached data survives a failed background refetch: only a first-load failure blocks Home.
  if (student.isError && !s) {
    return (
      <GlassScreen header={<StudentTabHeader title={greeting} />}>
        <FrostCard>
          <EmptyState
            icon={CircleAlert}
            tone="danger"
            title={t("studentHome.loadErrorTitle")}
            description={t("studentHome.loadErrorBody")}
            action={{ label: t("common.retry"), onPress: () => void student.refetch() }}
            isCompact
          />
        </FrostCard>
      </GlassScreen>
    );
  }

  return (
    <>
      <GlassScreen
        header={
          <StudentTabHeader
            title={firstName ? t("studentHome.greetingName", { greeting, name: firstName }) : greeting}
            subtitle={place}
          />
        }
        refreshing={refreshing}
        onRefresh={onRefresh}
      >

        {!student.isLoading && !s ? (
          <FrostCard>
            <EmptyState icon={CircleAlert} title={t("studentHome.noRecordTitle")} description={t("student.noStudentRecord")} isCompact />
          </FrostCard>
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
              action={canProfile ? { label: t("studentKyc.homeAction"), onPress: () => router.push(studentStack.kyc) } : undefined}
            />
          </Reveal>
        ) : null}

        {/* Room · Attendance */}
        <Reveal index={1}>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <InfoTile
              kind="room"
              label={t("studentHome.room.title")}
              value={bed ? (roomNumber ?? t("studentHome.room.bedOnly")) : t("studentHome.room.none")}
              valueSuffix={bed ? t("studentHome.room.valueBed", { bed: bed.code }) : undefined}
              isLoading={student.isLoading}
              onPress={s ? () => setRoomSheetOpen(true) : undefined}
              accessibilityLabel={
                bed ? t("studentHome.room.a11y", { room: roomNumber ?? "—", bed: bed.code }) : t("student.noAllocation")
              }
              accessibilityHint={t("studentHome.room.hint")}
            />
            {showAttendance ? (
              <InfoTile
                kind="attendance"
                label={t("studentHome.attendance.title")}
                value={attendanceValue}
                isLoading={attendance.isLoading}
                onPress={isAttendanceError ? () => void attendance.refetch() : () => router.push(studentStack.attendance)}
                accessibilityLabel={t("studentHome.attendance.a11y", { status: attendanceValue })}
                accessibilityHint={isAttendanceError ? t("studentHome.retryHint") : t("studentHome.attendance.hint")}
              />
            ) : null}
          </View>
          {/* Web: "Give Notice" on the Room tile while the stay is ACTIVE. */}
          {notice?.status === "ACTIVE" ? (
            <Button
              label={t("moveOut.give")}
              icon={DoorOpen}
              variant="ghost"
              size="sm"
              className="mt-2 self-start"
              onPress={() => router.push(studentStack.giveNotice)}
            />
          ) : null}
        </Reveal>

        {notice && stayStage(notice.status) ? (
          <Reveal index={1}>
            <MoveOutHomeCard notice={notice} onPress={() => router.push(studentStack.giveNotice)} />
          </Reveal>
        ) : null}

        {/* Fees hero */}
        {showFees && (student.isLoading || s) ? (
          <Reveal index={2}>
            <FeesHero
              title={t("student.tileFees")}
              chip={invoices.isError ? undefined : duesChip}
              chipLabel={
                duesChip === "paid"
                  ? t("studentHome.dues.allClearChip")
                  : duesChip === "overdue"
                    ? t("studentHome.dues.overdueChip")
                    : t("studentHome.dues.upcoming")
              }
              amount={fmt.money(dues.total)}
              amountA11y={t("studentHome.dues.a11yTotal", { amount: fmt.money(dues.total) })}
              dueLine={
                dues.count === 0
                  ? t("studentHome.dues.allClearBody")
                  : dues.nextDue
                    ? t("studentHome.dues.dueOn", { date: fmt.dayMonth(dues.nextDue) })
                    : null
              }
              buttonLabel={dues.count === 0 ? t("studentHome.dues.viewFees") : t("studentHome.dues.pay")}
              buttonHint={dues.count === 0 ? t("studentHome.dues.openFeesHint") : t("studentHome.dues.payHint")}
              onPress={() => shellNavigate(studentTab.fees)}
              isLoading={student.isLoading || invoices.isLoading}
              errorText={invoices.isError ? t("studentHome.dues.error") : null}
              retryLabel={t("common.retry")}
              onRetry={() => void invoices.refetch()}
            />
          </Reveal>
        ) : null}

        {/* Quick actions */}
        {s && actions.length > 0 ? (
          <Reveal index={3}>
            <View style={{ gap: 12 }}>
              <GlassSectionTitle>{t("studentHome.actions.title")}</GlassSectionTitle>
              <QuickActionRow actions={actions} />
            </View>
          </Reveal>
        ) : null}

        {/* Today: next meal + gate pass */}
        {s && (showMess || showGatePass) ? (
          <Reveal index={4}>
            <View style={{ gap: 12 }}>
              <GlassSectionTitle>{t("studentHome.today")}</GlassSectionTitle>
              {showMess ? (
                <MealCard
                  title={
                    mealName
                      ? t(featured?.isNext ? "studentHome.mess.nextMeal" : "studentHome.mess.todayMeal", { meal: mealName })
                      : t("studentHome.mess.title")
                  }
                  time={featured ? formatServeTime(featured.meal.menu.serve_time, fmt.locale) : null}
                  items={
                    isMenuError
                      ? t("studentHome.couldNotLoad")
                      : featured
                        ? mealItems
                        : t("studentHome.mess.empty")
                  }
                  actionLabel={isMenuError ? t("common.retry") : t("studentHome.mess.viewMenu")}
                  onPress={isMenuError ? () => void menus.refetch() : () => shellNavigate(studentTab.mess)}
                  isLoading={messClock.isLoading || menus.isLoading}
                  showPhoto={!!featured}
                />
              ) : null}
              {showGatePass ? (
                <GlassRowCard
                  icon={GateIcon}
                  iconColor={passOverdue ? c.alertDot : c.actionPass}
                  title={t("studentHome.pass.title")}
                  subtitle={
                    passes.isLoading ? t("common.loading") : isPassError ? t("studentHome.tapToRetry") : passLine
                  }
                  onPress={
                    isPassError
                      ? () => void passes.refetch()
                      : headlinePass
                        ? () => router.push({ pathname: studentStack.gatePassDetail, params: { id: headlinePass.id } })
                        : () => shellNavigate(studentTab.gatePass)
                  }
                  accessibilityHint={
                    isPassError ? t("studentHome.retryHint") : headlinePass ? t("studentHome.pass.hint") : undefined
                  }
                  trailing={
                    !headlinePass && !passes.isLoading && !isPassError && canRequestPass ? (
                      <RowPillButton label={t("studentHome.pass.request")} onPress={requestPass} />
                    ) : undefined
                  }
                />
              ) : null}
            </View>
          </Reveal>
        ) : null}

        {/* Notices */}
        {showNotices && propertyId ? (
          <Reveal index={5}>
            <View style={{ gap: 12 }}>
              <GlassSectionTitle>{t("studentHome.notices.title")}</GlassSectionTitle>
              {notices.isLoading ? (
                <View accessibilityRole="progressbar" accessibilityLabel={t("common.loading")} style={{ gap: 10 }}>
                  <GlassSkeletonCard lines={1} />
                </View>
              ) : notices.isError && notices.data === undefined ? (
                <FrostCard>
                  <EmptyState
                    icon={CircleAlert}
                    tone="danger"
                    title={t("studentHome.notices.error")}
                    action={{ label: t("common.retry"), onPress: () => void notices.refetch() }}
                    isCompact
                  />
                </FrostCard>
              ) : boardNotices.length === 0 ? (
                <GlassRowCard
                  icon={Megaphone}
                  iconColor={c.actionNotices}
                  title={t("student.noticePlaceholder")}
                  onPress={() => router.push(studentStack.notices)}
                />
              ) : (
                <View style={{ gap: 10 }}>
                  {boardNotices.map((n) => {
                    const category = noticeCategory(n.category);
                    const unreadNotice = reads.scope ? isNoticeUnread(n, reads.scope) : false;
                    return (
                      <GlassRowCard
                        key={n.id}
                        icon={category ? NOTICE_ICON[category] : Megaphone}
                        iconColor={category === "EMERGENCY" ? c.alertDot : c.actionIssue}
                        title={n.title}
                        subtitle={noticeFmt.dayMonth(noticeTime(n))}
                        leadingDot={unreadNotice}
                        onPress={() => router.push({ pathname: studentStack.noticeDetail, params: { id: n.id } })}
                        accessibilityLabel={[unreadNotice ? t("notices.new") : null, n.title, noticeFmt.dayMonth(noticeTime(n))]
                          .filter(Boolean)
                          .join(", ")}
                        accessibilityHint={t("notices.openHint")}
                      />
                    );
                  })}
                </View>
              )}
            </View>
          </Reveal>
        ) : null}
      </GlassScreen>

      <RoomAllocationSheet isOpen={roomSheetOpen} onOpenChange={setRoomSheetOpen} student={s} />
    </>
  );
}

