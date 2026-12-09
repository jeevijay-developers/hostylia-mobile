/**
 * Staff student detail (web /warden/students/$id + /admin/students/$id).
 *
 * - Header: name, admission ID, status / archived / portal-link / KYC pills,
 *   current bed, call.
 * - Actions, each gated exactly like web (`studentPermissions`) and, for
 *   pending backend items, by `backend_capabilities` (V2-BACKEND-CONTRACT
 *   §5.2): when B5 / B11 / B12 are not deployed the action becomes
 *   "Continue on web" instead of a broken button.
 *     verify / back to applicant / reject / restore → fn_set_student_review_status
 *     give notice (ACTIVE stay)                     → fn_staff_give_notice
 *     edit details                                  → B11 (edit screen)
 *     confirm & link account                        → B5 confirm_admission
 *     record offline payment                        → B12 record-cash-payment
 *     move-out inspection / settlement              → web
 * - KPIs (dues, paid this FY, attendance, KYC) and section chips: Overview
 *   (profile + guardians + stay), Activity (web overview timeline), KYC
 *   (viewer + review), Agreement (read-only), Stays, Fees (read-only, with
 *   the security deposit ledger), Attendance (30 days), Complaints, Gate
 *   passes. A section the caller can't read is not offered and its query
 *   never runs.
 *
 * Dates are property-local (`useStaffToday`). Pull to refresh refetches the
 * open section plus the header.
 */
import { Stack, useLocalSearchParams } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  BedDouble,
  CalendarCheck,
  CircleAlert,
  ClipboardList,
  DoorOpen,
  ExternalLink,
  FileBadge,
  FileSignature,
  History,
  IndianRupee,
  Link2,
  MessageSquareWarning,
  Pencil,
  Phone,
  Receipt,
  ShieldCheck,
  Ticket,
  Unlink,
  UserRound,
  Users,
  WalletCards,
  type LucideIcon,
} from "lucide-react-native";
import { Fragment, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Linking, ScrollView, View } from "react-native";

import { LoadErrorState } from "@/components/LoadErrorState";
import {
  Avatar,
  Banner,
  Button,
  Card,
  ChoiceChip,
  EmptyState,
  IconButton,
  IconWell,
  KeyValueRow,
  ListRow,
  ListSeparator,
  Screen,
  SectionHeader,
  SkeletonCard,
  SkeletonListRow,
  SkeletonStatTile,
  StatTile,
  Text,
  TonePill,
  useNotify,
} from "@/design";
import { shareReceiptPdf } from "@/features/fees/documents";
import { isReceivedPayment } from "@/features/fees/model";
import { complaintPriorityVisual } from "@/features/complaints/model";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { useFormatters } from "@/lib/format";
import type { StatusTone } from "@/theme/status";
import { isUuid } from "@/lib/uuid";
import { WEB_APP_ORIGIN } from "@/lib/web-app";

import { canOpenStaffModule } from "../modules";
import { useStaffRealtime } from "../shared/live";
import { useStaffToday } from "../shared/today";
import { useStaffNavigator } from "../staff-navigator";
import type { StaffModuleProps } from "../staff-scope";
import { RecordPaymentSheet } from "./components/RecordPaymentSheet";
import { StudentActivitySection, StudentAgreementSection, StudentDepositSection } from "./components/StudentDetailExtras";
import { StudentKycSection } from "./components/StudentKycSection";
import { ChangeStatusSheet, GiveNoticeSheet, LinkAccountSheet } from "./components/StudentSheets";
import {
  BED_HOLDING,
  displayIndianPhone,
  reviewMoves,
  stayLocation,
  studentPermissions,
  studentStatusLabel,
  studentStatusVisual,
  summarizeKyc,
  telHref,
} from "./model";
import {
  currentStay,
  useStudentAgreement,
  useStudentAllocations,
  useStudentAttendance,
  useStudentComplaints,
  useStudentDepositLedger,
  useStudentDetail,
  useStudentGatePasses,
  useStudentGuardians,
  useStudentInvoices,
  useStudentKycDocs,
  useStudentPayments,
} from "./queries";

type Section = "overview" | "activity" | "kyc" | "agreement" | "stays" | "fees" | "attendance" | "complaints" | "gate";
const SECTIONS: readonly Section[] = [
  "overview",
  "activity",
  "kyc",
  "agreement",
  "stays",
  "fees",
  "attendance",
  "complaints",
  "gate",
];

function parseSection(raw: string | string[] | undefined): Section {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return SECTIONS.find((s) => s === value) ?? "overview";
}

type SheetId = "status" | "notice" | "pay" | "link" | null;

const SECTION_ICON: Readonly<Record<Section, LucideIcon>> = {
  overview: UserRound,
  activity: History,
  kyc: FileBadge,
  agreement: FileSignature,
  stays: BedDouble,
  fees: WalletCards,
  attendance: CalendarCheck,
  complaints: MessageSquareWarning,
  gate: Ticket,
};

/** Allocation / invoice / payment / attendance / gate-pass status → colour + icon. */
const TONE_BY_STATUS: Readonly<Record<string, StatusTone>> = {
  ACTIVE: "success",
  PAID: "success",
  CAPTURED: "success",
  SUCCESS: "success",
  PRESENT: "success",
  APPROVED: "success",
  RETURNED: "success",
  CLOSED: "neutral",
  COMPLETED: "neutral",
  CANCELLED: "neutral",
  EXPIRED: "neutral",
  NOTICE_GIVEN: "warning",
  MOVE_OUT_INSPECTION: "info",
  PENDING_AGREEMENT: "info",
  PENDING_PAYMENT: "warning",
  PARTIALLY_PAID: "warning",
  ISSUED: "info",
  LATE: "warning",
  ON_LEAVE: "info",
  OUT: "info",
  PENDING_PARENT: "info",
  PENDING_WARDEN: "info",
  OVERDUE: "danger",
  ABSENT: "danger",
  REJECTED: "danger",
  FAILED: "danger",
  VOID: "neutral",
  REFUNDED: "neutral",
  PARTIALLY_REFUNDED: "neutral",
};

function StatusPill({ status, label }: { status: string; label?: string }) {
  const tone = TONE_BY_STATUS[status] ?? "neutral";
  return <TonePill tone={tone} icon={toneIcon(tone)} label={label ?? humanise(status)} size="sm" />;
}

function toneIcon(tone: StatusTone): LucideIcon {
  switch (tone) {
    case "success":
      return ShieldCheck;
    case "danger":
      return CircleAlert;
    case "warning":
      return History;
    case "info":
      return ClipboardList;
    default:
      return DoorOpen;
  }
}

function humanise(value: string): string {
  const spaced = value.replace(/_/g, " ").toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function SectionError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <Card padded={false}>
      <LoadErrorState
        error={error}
        title={t("staffStudents.detail.sectionError")}
        onRetry={onRetry}
        where="StudentDetailScreen.section"
      />
    </Card>
  );
}

function SectionSkeleton({ rows = 3 }: { rows?: number }) {
  const { t } = useTranslation();
  return (
    <Card padded={false}>
      <View accessible accessibilityLabel={t("common.loading")}>
        {Array.from({ length: rows }, (_, i) => (
          <Fragment key={i}>
            {i > 0 ? <ListSeparator isInset /> : null}
            <SkeletonListRow />
          </Fragment>
        ))}
      </View>
    </Card>
  );
}

function Kv({ label, value, first }: { label: string; value: string | null | undefined; first?: boolean }) {
  return <KeyValueRow label={label} value={value && value.length > 0 ? value : "—"} hasDivider={!first} />;
}

export function StudentDetailScreen({ role, tenantId, propertyId, permissions }: StaffModuleProps) {
  const { t } = useTranslation();
  const notify = useNotify();
  const nav = useStaffNavigator();
  const params = useLocalSearchParams<{ id?: string; name?: string; section?: string }>();
  const studentId = isUuid(params.id) ? params.id : null;
  const perms = studentPermissions(role, permissions.can);
  const scope = { tenantId, propertyId };
  const day = useStaffToday(propertyId);
  const fmt = useFormatters(day.tz);
  // Calendar dates ("YYYY-MM-DD") are formatted on UTC so they never shift a day.
  const cal = useFormatters("UTC");
  useStaffRealtime(propertyId);

  const [section, setSection] = useState<Section>(() => parseSection(params.section));
  const [sheet, setSheet] = useState<SheetId>(null);
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  const [sharingId, setSharingId] = useState<string | null>(null);

  const detail = useStudentDetail(scope, studentId);
  // Every per-student read waits for the property-pinned detail row, so a
  // student of another property never loads into this workspace's cache.
  const scopedId = detail.data ? studentId : null;
  const allocations = useStudentAllocations(scope, scopedId);
  const guardians = useStudentGuardians(scope, scopedId);
  const kyc = useStudentKycDocs(scope, scopedId, perms.canViewKyc);
  const invoices = useStudentInvoices(scope, scopedId, perms.canViewDues);
  const payments = useStudentPayments(scope, scopedId, day.today, perms.canViewPayments && day.isReady);
  const attendance = useStudentAttendance(scope, scopedId, day.today, perms.canViewAttendance && day.isReady);
  // The Activity timeline also lists complaints (web StudentActivityPanel).
  const complaints = useStudentComplaints(
    scope,
    scopedId,
    perms.canViewComplaints && (section === "complaints" || section === "activity"),
  );
  const agreement = useStudentAgreement(scope, scopedId, section === "agreement");
  const deposit = useStudentDepositLedger(scope, scopedId, perms.canViewPayments && section === "fees");
  const gatePasses = useStudentGatePasses(scope, scopedId, perms.canViewGatePasses && section === "gate");
  const b5 = useBackendCapability("B5");
  const b11 = useBackendCapability("B11");
  const b12 = useBackendCapability("B12");

  const student = detail.data ?? null;
  const title = student?.full_name ?? (typeof params.name === "string" && params.name ? params.name : t("warden.studentDetail.title"));
  const header = <Stack.Screen options={{ title }} />;

  if (!studentId) {
    return (
      <Screen bottomInset="safe">
        {header}
        <EmptyState icon={UserRound} title={t("staffStudents.detail.notFound")} />
      </Screen>
    );
  }
  if (detail.isLoading) {
    return (
      <Screen bottomInset="safe">
        {header}
        <View accessible accessibilityLabel={t("common.loading")} className="gap-4">
          <SkeletonCard lines={3} />
          <View className="flex-row gap-3">
            <View className="flex-1">
              <SkeletonStatTile />
            </View>
            <View className="flex-1">
              <SkeletonStatTile />
            </View>
          </View>
          <SkeletonCard lines={4} />
        </View>
      </Screen>
    );
  }
  if (detail.isError || !student) {
    return (
      <Screen bottomInset="safe">
        {header}
        {detail.isError ? (
          <LoadErrorState
            error={detail.error}
            title={t("staffStudents.detail.loadError")}
            onRetry={() => void detail.refetch()}
            where="StudentDetailScreen"
            isCompact={false}
          />
        ) : (
          <EmptyState
            icon={UserRound}
            title={t("staffStudents.detail.notFound")}
            description={t("staffStudents.detail.notFoundBody")}
          />
        )}
      </Screen>
    );
  }

  const isArchived = student.deleted_at !== null;
  const stay = currentStay(allocations.data);
  const statusKey = isArchived ? "ARCHIVED" : student.status;
  const statusVisual = studentStatusVisual(statusKey);
  const kycSummary = kyc.data ? summarizeKyc(kyc.data) : null;
  const primaryGuardian = guardians.data?.find((g) => g.isPrimary) ?? guardians.data?.[0] ?? null;
  const webUrl = `${WEB_APP_ORIGIN}/${role === "HOSTEL_ADMIN" ? "admin" : "warden"}/students/${encodeURIComponent(student.id)}`;
  const openWeb = () => {
    void WebBrowser.openBrowserAsync(webUrl).catch(() => notify.error(t("staffStudents.errors.webFailed")));
  };
  // Web studentDetailMoveOutLink: the move-out flow itself, per area.
  const moveOutUrl =
    role === "HOSTEL_ADMIN"
      ? `${WEB_APP_ORIGIN}/admin/students/${encodeURIComponent(student.id)}/move-out`
      : `${WEB_APP_ORIGIN}/warden/move-out/${encodeURIComponent(student.id)}`;
  const openMoveOutWeb = () => {
    void WebBrowser.openBrowserAsync(moveOutUrl).catch(() => notify.error(t("staffStudents.errors.webFailed")));
  };
  const call = (phone: string) => {
    void Linking.openURL(telHref(phone)).catch(() => notify.error(t("staffStudents.errors.callFailed")));
  };

  // ─── Actions ───────────────────────────────────────────────────────────────
  type Action = { key: string; label: string; icon: LucideIcon; onPress: () => void; isWeb?: boolean };
  const actions: Action[] = [];
  const hasBedHolding = (allocations.data ?? []).some((a) => BED_HOLDING.includes(a.status));
  if (!isArchived && perms.canChangeStatus && reviewMoves(student.status).length > 0) {
    actions.push({ key: "status", label: t("staffStudents.actions.changeStatus"), icon: ShieldCheck, onPress: () => setSheet("status") });
  }
  if (!isArchived && perms.canEdit && b11.status !== "loading") {
    actions.push(
      b11.status === "available"
        ? {
            key: "edit",
            label: t("staffStudents.actions.edit"),
            icon: Pencil,
            onPress: () => nav.toStudentEdit({ id: student.id, name: student.full_name }),
          }
        : { key: "edit", label: t("staffStudents.actions.editOnWeb"), icon: Pencil, onPress: openWeb, isWeb: true },
    );
  }
  if (!isArchived && perms.canLinkAccount && !student.profile_id && b5.status !== "loading") {
    actions.push(
      b5.status === "available"
        ? { key: "link", label: t("staffStudents.actions.link"), icon: Link2, onPress: () => setSheet("link") }
        : { key: "link", label: t("staffStudents.actions.linkOnWeb"), icon: Link2, onPress: openWeb, isWeb: true },
    );
  }
  const payable = invoices.data?.payable ?? [];
  // Web StudentDetailHeader: showPayment = canRecordPayment && !isArchived && dues > 0.
  const canPay = perms.canRecordPayment && !isArchived;
  if (canPay && payable.length > 0 && b12.status !== "loading") {
    actions.push(
      b12.status === "available"
        ? { key: "pay", label: t("staffStudents.actions.recordPayment"), icon: IndianRupee, onPress: () => setSheet("pay") }
        : { key: "pay", label: t("staffStudents.actions.recordPaymentOnWeb"), icon: IndianRupee, onPress: openWeb, isWeb: true },
    );
  }
  // Web StudentDetailHeader: move-out actions only for a living (ACTIVE /
  // NOTICE_GIVEN), non-archived student; notice only from an ACTIVE stay.
  const isLiving = student.status === "ACTIVE" || student.status === "NOTICE_GIVEN";
  const canMoveOut = perms.canMoveOut && !isArchived && isLiving;
  const canGiveNotice = canMoveOut && student.status === "ACTIVE" && stay?.status === "ACTIVE";
  if (canGiveNotice) {
    actions.push({ key: "notice", label: t("staffStudents.actions.giveNotice"), icon: DoorOpen, onPress: () => setSheet("notice") });
  }
  if (canMoveOut) {
    actions.push({ key: "moveout", label: t("staffStudents.actions.moveOutOnWeb"), icon: DoorOpen, onPress: openMoveOutWeb, isWeb: true });
  }

  // ─── Sections offered ─────────────────────────────────────────────────────
  const sections = SECTIONS.filter((s) => {
    switch (s) {
      case "kyc":
        return perms.canViewKyc;
      case "fees":
        return perms.canViewDues || perms.canViewPayments;
      case "attendance":
        return perms.canViewAttendance;
      case "complaints":
        return perms.canViewComplaints;
      case "gate":
        return perms.canViewGatePasses;
      default:
        return true;
    }
  });
  const activeSection = sections.includes(section) ? section : "overview";

  const onRefresh = () => {
    setPullRefreshing(true);
    const work: Array<Promise<unknown>> = [detail.refetch(), allocations.refetch(), guardians.refetch()];
    if (perms.canViewKyc) work.push(kyc.refetch());
    if (perms.canViewDues) work.push(invoices.refetch());
    if (perms.canViewPayments) work.push(payments.refetch());
    if (perms.canViewAttendance) work.push(attendance.refetch());
    if (activeSection === "complaints" || activeSection === "activity") work.push(complaints.refetch());
    if (activeSection === "agreement") work.push(agreement.refetch());
    if (activeSection === "fees" && perms.canViewPayments) work.push(deposit.refetch());
    if (activeSection === "gate") work.push(gatePasses.refetch());
    void Promise.all(work).finally(() => setPullRefreshing(false));
  };

  const shareReceipt = async (paymentId: string) => {
    if (sharingId) return;
    setSharingId(paymentId);
    try {
      await shareReceiptPdf(paymentId, student.id);
    } catch (e) {
      notify.error(t("staffStudents.pay.receiptFailed"), e instanceof Error ? e.message : undefined);
    } finally {
      setSharingId(null);
    }
  };

  // ─── KPIs ──────────────────────────────────────────────────────────────────
  const kpis: Array<{ key: string; node: ReactNode }> = [];
  if (perms.canViewDues) {
    const dues = invoices.data?.duesPaise ?? 0;
    kpis.push({
      key: "dues",
      node: invoices.isLoading ? (
        <SkeletonStatTile />
      ) : (
        <StatTile
          icon={IndianRupee}
          tone={invoices.isError ? "neutral" : dues > 0 ? "danger" : "success"}
          label={t("staffStudents.kpi.dues")}
          value={invoices.isError ? "—" : fmt.money(dues)}
          caption={invoices.isError ? t("staffStudents.kpi.unavailable") : dues > 0 ? t("staffStudents.kpi.duesOpen") : t("staffStudents.kpi.duesClear")}
          onPress={() => setSection("fees")}
        />
      ),
    });
  }
  if (perms.canViewPayments) {
    kpis.push({
      key: "paid",
      node: payments.isLoading ? (
        <SkeletonStatTile />
      ) : (
        <StatTile
          icon={Receipt}
          tone="brand"
          label={t("staffStudents.kpi.paidYear")}
          value={payments.isError ? "—" : fmt.money(payments.data?.thisYearPaise ?? 0)}
          caption={t("staffStudents.kpi.paidTotal", { amount: fmt.money(payments.data?.totalPaise ?? 0) })}
          onPress={() => setSection("fees")}
        />
      ),
    });
  }
  if (perms.canViewAttendance) {
    const pct = attendance.data?.pct ?? null;
    kpis.push({
      key: "attendance",
      node: attendance.isLoading ? (
        <SkeletonStatTile />
      ) : (
        <StatTile
          icon={CalendarCheck}
          tone={pct === null ? "neutral" : pct >= 75 ? "success" : "warning"}
          label={t("staffStudents.kpi.attendance")}
          value={pct === null ? "—" : `${pct}%`}
          caption={t("staffStudents.kpi.attendanceWindow")}
          onPress={() => setSection("attendance")}
        />
      ),
    });
  }
  if (perms.canViewKyc) {
    kpis.push({
      key: "kyc",
      node: kyc.isLoading ? (
        <SkeletonStatTile />
      ) : (
        <StatTile
          icon={FileBadge}
          tone={kycSummary?.tone ?? "neutral"}
          label={t("staffStudents.kpi.kyc")}
          value={kycSummary ? `${kycSummary.verified}/${kycSummary.total}` : "—"}
          caption={kycSummary ? t(`staffStudents.kyc.summary.${kycSummary.key}`) : undefined}
          onPress={() => setSection("kyc")}
        />
      ),
    });
  }

  // ─── Section bodies ────────────────────────────────────────────────────────
  const overview = (
    <View className="gap-4">
      {stay ? (
        <View className="gap-2">
          <SectionHeader title={t("warden.studentDetail.currentStay")} />
          <Card padded={false} className="px-4">
            <KeyValueRow
              label={t("staffStudents.stay.where")}
              value={stayLocation(t, stay.bed) ?? "—"}
              icon={BedDouble}
              trailing={<StatusPill status={stay.status} label={t(`staffStudents.stay.status.${stay.status}`, { defaultValue: humanise(stay.status) })} />}
              trailingAccessibilityLabel={t(`staffStudents.stay.status.${stay.status}`, { defaultValue: humanise(stay.status) })}
              layout="stacked"
            />
            <Kv label={t("warden.studentDetail.startDate")} value={cal.date(stay.start_date)} />
            {stay.expected_end_date ? <Kv label={t("staffStudents.stay.expectedEnd")} value={cal.date(stay.expected_end_date)} /> : null}
            {stay.notice_given_at ? <Kv label={t("staffStudents.stay.noticeGiven")} value={fmt.date(stay.notice_given_at)} /> : null}
            {stay.requested_move_out_date ? (
              <Kv label={t("staffStudents.stay.moveOutOn")} value={cal.date(stay.requested_move_out_date)} />
            ) : null}
          </Card>
        </View>
      ) : null}

      <View className="gap-2">
        <SectionHeader title={t("warden.studentDetail.contact")} />
        <Card padded={false} className="px-4">
          <KeyValueRow
            label={t("warden.studentDetail.phone")}
            value={student.phone ? displayIndianPhone(student.phone) : "—"}
            trailing={
              student.phone ? (
                <IconButton
                  icon={Phone}
                  variant="ghost"
                  accessibilityLabel={t("staffStudents.actions.callName", { name: student.full_name })}
                  onPress={() => student.phone && call(student.phone)}
                />
              ) : undefined
            }
          />
          <Kv label={t("warden.studentDetail.email")} value={student.email} />
          <Kv label={t("warden.studentDetail.dateOfBirth")} value={student.date_of_birth ? cal.date(student.date_of_birth) : null} />
          <Kv
            label={t("warden.studentDetail.gender")}
            value={student.gender ? t(`staffStudents.gender.${student.gender}`, { defaultValue: humanise(student.gender) }) : null}
          />
          <Kv label={t("warden.studentDetail.minor")} value={student.is_minor ? t("warden.studentDetail.yes") : t("warden.studentDetail.no")} />
          <Kv label={t("warden.studentDetail.enrolled")} value={fmt.date(student.joined_at ?? student.created_at)} />
        </Card>
      </View>

      <View className="gap-2">
        <SectionHeader title={t("warden.studentDetail.academics")} />
        <Card padded={false} className="px-4">
          <Kv label={t("warden.studentDetail.institute")} value={student.academic_institute} first />
          <Kv label={t("warden.studentDetail.course")} value={student.course_name} />
          <Kv label={t("warden.studentDetail.academicYear")} value={student.academic_year} />
        </Card>
      </View>

      <View className="gap-2">
        <SectionHeader title={t("warden.studentDetail.guardians")} />
        {guardians.isLoading ? (
          <SectionSkeleton rows={1} />
        ) : guardians.isError ? (
          <SectionError error={guardians.error} onRetry={() => void guardians.refetch()} />
        ) : (guardians.data ?? []).length === 0 ? (
          <Card padded={false}>
            <EmptyState icon={Users} title={t("staffStudents.guardians.empty")} isCompact />
          </Card>
        ) : (
          <Card padded={false}>
            {(guardians.data ?? []).map((g, i) => {
              const phone = g.guardian?.phone ?? null;
              const portalLabel = g.portalAccessEnabled && g.guardian?.profile_id
                ? t("staffStudents.guardians.portalOn")
                : t("staffStudents.guardians.portalOff");
              return (
                <Fragment key={g.linkId}>
                  {i > 0 ? <ListSeparator isInset /> : null}
                  <ListRow
                    title={g.guardian?.full_name ?? "—"}
                    subtitle={[
                      g.relationship,
                      g.isPrimary ? t("warden.studentDetail.primaryGuardian") : null,
                      phone ? displayIndianPhone(phone) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                    meta={portalLabel}
                    leading={<Avatar name={g.guardian?.full_name ?? "?"} size="md" isDecorative />}
                    trailing={
                      phone ? (
                        <IconButton
                          icon={Phone}
                          variant="ghost"
                          accessibilityLabel={t("staffStudents.actions.callName", { name: g.guardian?.full_name ?? "" })}
                          onPress={() => call(phone)}
                        />
                      ) : undefined
                    }
                    hasChevron={false}
                  />
                </Fragment>
              );
            })}
          </Card>
        )}
      </View>
    </View>
  );

  const staysBody = allocations.isLoading ? (
    <SectionSkeleton />
  ) : allocations.isError ? (
    <SectionError error={allocations.error} onRetry={() => void allocations.refetch()} />
  ) : (allocations.data ?? []).length === 0 ? (
    <Card padded={false}>
      <EmptyState icon={BedDouble} title={t("warden.studentDetail.noAllocation")} isCompact />
    </Card>
  ) : (
    <Card padded={false}>
      {(allocations.data ?? []).map((a, i) => {
        const label = t(`staffStudents.stay.status.${a.status}`, { defaultValue: humanise(a.status) });
        const end = a.actual_end_date ?? a.expected_end_date;
        return (
          <Fragment key={a.id}>
            {i > 0 ? <ListSeparator isInset /> : null}
            <ListRow
              title={stayLocation(t, a.bed) ?? "—"}
              subtitle={
                end
                  ? t("staffStudents.stay.range", { from: cal.date(a.start_date), to: cal.date(end) })
                  : t("staffStudents.stay.since", { date: cal.date(a.start_date) })
              }
              leading={<IconWell icon={BedDouble} tone={BED_HOLDING.includes(a.status) ? "success" : "neutral"} size={40} shape="circle" />}
              trailing={<StatusPill status={a.status} label={label} />}
              trailingAccessibilityLabel={label}
              hasChevron={false}
            />
          </Fragment>
        );
      })}
    </Card>
  );

  const feesBody = (
    <View className="gap-4">
      {perms.canViewDues ? (
        <View className="gap-2">
          <SectionHeader title={t("staffStudents.fees.invoices")} subtitle={t("staffStudents.fees.readOnly")} />
          {invoices.isLoading ? (
            <SectionSkeleton />
          ) : invoices.isError ? (
            <SectionError error={invoices.error} onRetry={() => void invoices.refetch()} />
          ) : (invoices.data?.rows ?? []).length === 0 ? (
            <Card padded={false}>
              <EmptyState icon={Receipt} title={t("staffStudents.fees.noInvoices")} isCompact />
            </Card>
          ) : (
            <Card padded={false}>
              {(invoices.data?.rows ?? []).map((inv, i) => {
                const label = t(`staffStudents.fees.invoiceStatus.${inv.status}`, { defaultValue: humanise(inv.status) });
                return (
                  <Fragment key={inv.id}>
                    {i > 0 ? <ListSeparator isInset /> : null}
                    <ListRow
                      title={inv.invoice_number}
                      subtitle={t("staffStudents.fees.invoiceLine", {
                        total: fmt.money(inv.total_paise),
                        date: cal.date(inv.due_date),
                      })}
                      meta={inv.balance_paise > 0 ? t("staffStudents.list.due", { amount: fmt.money(inv.balance_paise) }) : undefined}
                      leading={<IconWell icon={Receipt} tone={inv.balance_paise > 0 ? "warning" : "success"} size={40} shape="circle" />}
                      trailing={<StatusPill status={inv.status} label={label} />}
                      trailingAccessibilityLabel={label}
                      hasChevron={false}
                    />
                  </Fragment>
                );
              })}
            </Card>
          )}
          {(invoices.data?.unpayablePaise ?? 0) > 0 ? (
            <Banner tone="info" description={t("staffStudents.fees.unpayable", { amount: fmt.money(invoices.data?.unpayablePaise ?? 0) })} />
          ) : null}
        </View>
      ) : null}
      {perms.canViewPayments ? (
        <View className="gap-2">
          <SectionHeader title={t("staffStudents.fees.payments")} />
          {payments.isLoading ? (
            <SectionSkeleton />
          ) : payments.isError ? (
            <SectionError error={payments.error} onRetry={() => void payments.refetch()} />
          ) : (payments.data?.rows ?? []).length === 0 ? (
            <Card padded={false}>
              <EmptyState icon={WalletCards} title={t("staffStudents.fees.noPayments")} isCompact />
            </Card>
          ) : (
            <Card padded={false}>
              {(payments.data?.rows ?? []).map((p, i) => {
                const label = t(`fees.paymentStatus.${p.status}`, { defaultValue: humanise(p.status) });
                const canShare = isReceivedPayment(p.status);
                return (
                  <Fragment key={p.id}>
                    {i > 0 ? <ListSeparator isInset /> : null}
                    <ListRow
                      title={fmt.money(p.amount_paise)}
                      subtitle={[
                        p.payment_number,
                        t(`fees.modes.${p.mode}`, { defaultValue: humanise(p.mode) }),
                        fmt.date(p.paid_at ?? p.created_at),
                      ].join(" · ")}
                      leading={<IconWell icon={IndianRupee} tone="brand" size={40} shape="circle" />}
                      trailing={<StatusPill status={p.status} label={label} />}
                      trailingAccessibilityLabel={label}
                      onPress={canShare ? () => void shareReceipt(p.id) : undefined}
                      accessibilityHint={canShare ? t("staffStudents.fees.receiptHint") : undefined}
                      isDisabled={sharingId !== null}
                      hasChevron={canShare}
                    />
                  </Fragment>
                );
              })}
            </Card>
          )}
        </View>
      ) : null}
      {perms.canViewPayments ? (
        <StudentDepositSection
          data={deposit.data}
          isLoading={deposit.isLoading}
          isError={deposit.isError}
          onRetry={() => void deposit.refetch()}
          tz={day.tz}
        />
      ) : null}
    </View>
  );

  const attendanceBody = attendance.isLoading ? (
    <SectionSkeleton />
  ) : attendance.isError ? (
    <SectionError error={attendance.error} onRetry={() => void attendance.refetch()} />
  ) : (
    <View className="gap-3">
      <View className="flex-row flex-wrap gap-2">
        {(["PRESENT", "ABSENT", "LATE", "ON_LEAVE"] as const).map((s) => (
          <StatusPill
            key={s}
            status={s}
            label={t("staffStudents.attendance.countLabel", {
              status: t(`warden.attendanceScreen.status.${s}`),
              count: attendance.data?.counts[s] ?? 0,
            })}
          />
        ))}
      </View>
      {(attendance.data?.days ?? []).length === 0 ? (
        <Card padded={false}>
          <EmptyState icon={CalendarCheck} title={t("staffStudents.attendance.empty")} isCompact />
        </Card>
      ) : (
        <Card padded={false}>
          {(attendance.data?.days ?? []).map((d, i) => {
            const label = t(`warden.attendanceScreen.status.${d.status}`, { defaultValue: humanise(d.status) });
            return (
              <Fragment key={d.date}>
                {i > 0 ? <ListSeparator isInset /> : null}
                <ListRow
                  title={fmt.weekdayDayMonth(`${d.date}T12:00:00Z`)}
                  subtitle={d.notes ?? undefined}
                  trailing={<StatusPill status={d.status} label={label} />}
                  trailingAccessibilityLabel={label}
                  hasChevron={false}
                />
              </Fragment>
            );
          })}
        </Card>
      )}
    </View>
  );

  const canOpenComplaints = canOpenStaffModule(permissions.can, "complaints");
  const complaintsBody = complaints.isLoading ? (
    <SectionSkeleton />
  ) : complaints.isError ? (
    <SectionError error={complaints.error} onRetry={() => void complaints.refetch()} />
  ) : (complaints.data ?? []).length === 0 ? (
    <Card padded={false}>
      <EmptyState icon={MessageSquareWarning} title={t("staffStudents.complaints.empty")} isCompact />
    </Card>
  ) : (
    <Card padded={false}>
      {(complaints.data ?? []).map((c, i) => {
        const priority = complaintPriorityVisual(c.priority);
        const label = t(`complaints.status.${c.status}`, { defaultValue: humanise(c.status) });
        return (
          <Fragment key={c.id}>
            {i > 0 ? <ListSeparator isInset /> : null}
            <ListRow
              title={c.title}
              subtitle={`${c.complaintNumber} · ${fmt.date(c.createdAt)}`}
              leading={<IconWell icon={priority.icon} tone={priority.tone} size={40} shape="circle" />}
              trailing={<StatusPill status={c.status} label={label} />}
              trailingAccessibilityLabel={label}
              onPress={canOpenComplaints ? () => nav.toComplaintDetail(c.id) : undefined}
              hasChevron={canOpenComplaints}
            />
          </Fragment>
        );
      })}
    </Card>
  );

  const gateBody = gatePasses.isLoading ? (
    <SectionSkeleton />
  ) : gatePasses.isError ? (
    <SectionError error={gatePasses.error} onRetry={() => void gatePasses.refetch()} />
  ) : (gatePasses.data ?? []).length === 0 ? (
    <Card padded={false}>
      <EmptyState icon={Ticket} title={t("staffStudents.gate.empty")} isCompact />
    </Card>
  ) : (
    <Card padded={false}>
      {(gatePasses.data ?? []).map((g, i) => {
        const label = t(`parent.gatePass.status.${g.status}`, { defaultValue: humanise(g.status) });
        return (
          <Fragment key={g.id}>
            {i > 0 ? <ListSeparator isInset /> : null}
            <ListRow
              title={g.destination ?? g.pass_number}
              subtitle={t("staffStudents.gate.window", { out: fmt.dateTime(g.out_at), back: fmt.dateTime(g.expected_in_at) })}
              meta={g.pass_number}
              leading={<IconWell icon={Ticket} tone="info" size={40} shape="circle" />}
              trailing={<StatusPill status={g.status} label={label} />}
              trailingAccessibilityLabel={label}
              hasChevron={false}
            />
          </Fragment>
        );
      })}
    </Card>
  );

  const sectionBody: Record<Section, ReactNode> = {
    overview,
    activity: (
      <StudentActivitySection
        student={student}
        allocations={allocations.data ?? []}
        invoices={perms.canViewDues ? (invoices.data?.rows ?? []) : []}
        payments={perms.canViewPayments ? (payments.data?.rows ?? []) : []}
        complaints={perms.canViewComplaints ? (complaints.data ?? []) : []}
        isLoading={
          allocations.isLoading ||
          (perms.canViewDues && invoices.isLoading) ||
          (perms.canViewPayments && payments.isLoading) ||
          (perms.canViewComplaints && complaints.isLoading)
        }
        tz={day.tz}
      />
    ),
    agreement: (
      <StudentAgreementSection
        agreement={agreement.data}
        isLoading={agreement.isLoading}
        isError={agreement.isError}
        onRetry={() => void agreement.refetch()}
        tz={day.tz}
      />
    ),
    kyc: (
      <StudentKycSection
        student={{ id: student.id, fullName: student.full_name, admissionNumber: student.admission_number }}
        docs={kyc.data ?? []}
        isLoading={kyc.isLoading}
        error={kyc.isError ? kyc.error : null}
        onRetry={() => void kyc.refetch()}
        canReview={perms.canReviewKyc && !isArchived}
      />
    ),
    stays: staysBody,
    fees: feesBody,
    attendance: attendanceBody,
    complaints: complaintsBody,
    gate: gateBody,
  };

  const statusLabel = studentStatusLabel(t, statusKey);
  const linkedLabel = student.profile_id ? t("staffStudents.detail.linked") : t("staffStudents.detail.notLinked");

  return (
    <>
      {header}
      <Screen bottomInset="safe" refreshing={isPullRefreshing} onRefresh={onRefresh}>
        {/* Profile */}
        <Card className="gap-4">
          <View className="flex-row items-center gap-3">
            <Avatar name={student.full_name} size="lg" isDecorative />
            <View className="min-w-0 flex-1 gap-0.5">
              <Text variant="title3" numberOfLines={2} accessibilityRole="header">
                {student.full_name}
              </Text>
              <Text variant="subhead" color="muted" numberOfLines={1}>
                {t("staffStudents.detail.admission", { id: student.admission_number })}
              </Text>
            </View>
          </View>
          <View className="flex-row flex-wrap gap-2">
            <TonePill tone={statusVisual.tone} icon={statusVisual.icon} label={statusLabel} size="sm" />
            <TonePill
              tone={student.profile_id ? "success" : "neutral"}
              icon={student.profile_id ? Link2 : Unlink}
              label={linkedLabel}
              size="sm"
            />
            {kycSummary ? (
              <TonePill
                tone={kycSummary.tone}
                icon={kycSummary.icon}
                label={t(`staffStudents.kyc.summary.${kycSummary.key}`)}
                size="sm"
              />
            ) : null}
          </View>
          {stay ? (
            <View className="flex-row items-center gap-2" accessible>
              <IconWell icon={BedDouble} tone="brand" size={32} />
              <Text variant="subhead" className="min-w-0 flex-1" numberOfLines={2}>
                {stayLocation(t, stay.bed)}
              </Text>
            </View>
          ) : null}
          {student.phone ? (
            <Button
              label={t("staffStudents.actions.callNumber", { phone: displayIndianPhone(student.phone) })}
              icon={Phone}
              variant="secondary"
              size="md"
              isFullWidth
              onPress={() => student.phone && call(student.phone)}
            />
          ) : null}
        </Card>

        {isArchived ? <Banner tone="neutral" icon={DoorOpen} description={t("staffStudents.detail.archived")} /> : null}

        {/* Actions */}
        {actions.length > 0 ? (
          <Card className="gap-2">
            {actions.map((a) => (
              <Button
                key={a.key}
                label={a.label}
                icon={a.isWeb ? ExternalLink : a.icon}
                variant={a.isWeb ? "outline" : "secondary"}
                isFullWidth
                accessibilityHint={a.isWeb ? t("staffStudents.actions.webHint") : undefined}
                onPress={a.onPress}
              />
            ))}
            {actions.some((a) => a.isWeb) ? (
              <Text variant="footnote" color="muted" className="px-1">
                {t("staffStudents.actions.webNote")}
              </Text>
            ) : null}
          </Card>
        ) : null}

        {/* KPIs */}
        {kpis.length > 0 ? (
          <View className="flex-row flex-wrap" style={{ marginHorizontal: -6 }}>
            {kpis.map((k) => (
              <View key={k.key} className="w-1/2" style={{ padding: 6 }}>
                {k.node}
              </View>
            ))}
          </View>
        ) : null}

        {/* Sections */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerClassName="gap-2"
          accessibilityRole="tablist"
          accessibilityLabel={t("staffStudents.detail.sectionsLabel")}
        >
          {sections.map((s) => (
            <ChoiceChip
              key={s}
              label={t(`staffStudents.sections.${s}`)}
              icon={SECTION_ICON[s]}
              isSelected={activeSection === s}
              onPress={() => setSection(s)}
            />
          ))}
        </ScrollView>
        {sectionBody[activeSection]}
      </Screen>

      {perms.canChangeStatus ? (
        <ChangeStatusSheet
          isOpen={sheet === "status"}
          onOpenChange={(open) => setSheet(open ? "status" : null)}
          student={{ id: student.id, fullName: student.full_name, status: student.status }}
          hasBedHolding={hasBedHolding}
        />
      ) : null}
      {canMoveOut && stay ? (
        <GiveNoticeSheet
          isOpen={sheet === "notice"}
          onOpenChange={(open) => setSheet(open ? "notice" : null)}
          scope={scope}
          allocationId={stay.id}
          studentName={student.full_name}
        />
      ) : null}
      {canPay ? (
        <RecordPaymentSheet
          isOpen={sheet === "pay"}
          onOpenChange={(open) => setSheet(open ? "pay" : null)}
          studentId={student.id}
          studentName={student.full_name}
          invoices={payable}
          canShareReceipt={perms.canViewPayments}
          onContinueOnWeb={openWeb}
        />
      ) : null}
      {perms.canLinkAccount && !student.profile_id ? (
        <LinkAccountSheet
          isOpen={sheet === "link"}
          onOpenChange={(open) => setSheet(open ? "link" : null)}
          student={{ id: student.id, fullName: student.full_name, phone: student.phone, email: student.email }}
          onContinueOnWeb={openWeb}
        />
      ) : null}
    </>
  );
}
