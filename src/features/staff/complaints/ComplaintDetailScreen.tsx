/**
 * One complaint for staff (web ComplaintDetailsSheet, as a pushed screen):
 * `?id=` from the list, the Brief, a student's profile or a notification.
 *
 * - Summary: title, number (copy), status / priority / SLA pills (colour +
 *   icon), category.
 * - What was reported, then who / where (an anonymous complaint hides the
 *   student and, in the warden area, the room), assignee, raised, SLA due.
 * - Actions bar pinned under the header (web: the details dialog keeps its
 *   actions top right, outside the scrolling body), so they are always in
 *   reach however long the complaint is: Assign / Reassign warden (Hostel
 *   Admin with B22 deployed; the property's wardens who cover the block,
 *   names from the staff roster) and the status moves this caller may make
 *   (web useStatusTargets): Start working, Resolve (summary required), and
 *   for a Hostel Admin holding the override, Reopen with a reason.
 * - A raised complaint is read-only for everyone (CMP1, owner decision
 *   2026-12-09): no Edit action anywhere; title, description, category,
 *   priority and place never change (the database refuses it for every
 *   role). Only the status and the assigned warden do.
 * - A warden outside the complaint's block sees why the actions are
 *   missing. Without B22 (contract §5.2) the admin gets one "Assign on the
 *   web" hand-off. CLOSED is never a manual move (closes automatically 48 h
 *   after resolution) and only the student can cancel, as on web.
 * - Resolution and the student's rating, the timeline, photos (signed URLs,
 *   full-screen viewer with pinch / swipe / share) and the conversation with
 *   the staff reply box (polled every 30 s while on screen).
 * - The complaint row refreshes through the shell's realtime channel; pull
 *   to refresh re-reads everything. Not found / error / skeleton states.
 */
import * as Clipboard from "expo-clipboard";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import {
  CalendarDays,
  CheckCheck,
  CircleAlert,
  Clock,
  Copy,
  ExternalLink,
  UserPlus,
  EyeOff,
  FileText,
  LayoutGrid,
  Lock,
  MapPin,
  Play,
  RotateCcw,
  SearchX,
  User,
  UserCheck,
  type LucideIcon,
} from "lucide-react-native";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import {
  Banner,
  Button,
  Card,
  EmptyState,
  IconButton,
  IconWell,
  KeyValueRow,
  Reveal,
  ScreenRefreshControl,
  ScreenView,
  SkeletonCard,
  Text,
  Timeline,
  TonePill,
  useNotify,
  useScreenBottomPadding,
} from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { ComplaintPhotoGrid, StarRow } from "@/features/complaints/components";
import { categoryVisual } from "@/features/complaints/model";
import { ComplaintPhotoViewer } from "@/features/complaints/PhotoViewer";
import { useNow } from "@/hooks/use-now";
import { useOpenWebPage } from "@/hooks/use-open-web-page";
import { useFormatters, type Formatters } from "@/lib/format";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { useCSSColor } from "@/theme/use-theme-colors";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import { useStaffRealtime } from "../shared/live";
import { useStaffToday } from "../shared/today";
import { useStaffNavigator } from "../staff-navigator";
import type { StaffModuleProps } from "../staff-scope";
import { ComplaintSlaPill, StaffComplaintPriorityPill, StaffComplaintStatusPill } from "./components/ComplaintBits";
import { ComplaintAssignSheet } from "./components/ComplaintAssignSheet";
import { ComplaintStatusSheet, type StatusSheetRequest } from "./components/ComplaintStatusSheet";
import { ComplaintThread } from "./components/ComplaintThread";
import {
  canAssignComplaint,
  canOpenComplaintStudent,
  complaintPlace,
  complaintSlaVisual,
  isOpenComplaint,
  isOutsideManagedBlock,
  isUuid,
  staffComplaintsPermissions,
  staffComplaintTimeline,
  statusTargets,
  wardenDisplayName,
  type ComplaintsPermissions,
  type StaffComplaint,
  type StatusTarget,
} from "./model";
import {
  useAssignableWardens,
  useCanOverrideReopen,
  useComplaintBedCode,
  useComplaintReopenedAt,
  useResolvedByLabel,
  useStaffComplaint,
  useStaffComplaintAttachments,
  useStaffComplaintComments,
} from "./queries";

const longDate = (fmt: Formatters) => (iso: string) => `${fmt.date(iso)}, ${fmt.time(iso)}`;

function SummaryCard({ complaint, now }: { complaint: StaffComplaint; now: number }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const category = categoryVisual(complaint.category_name);
  const number = complaint.complaint_number || t("staffComplaints.numberFallback");

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(complaint.complaint_number);
      notify.success(t("staffComplaints.detail.copied"));
    } catch {
      notify.error(t("staffComplaints.detail.copyFailed"));
    }
  };

  return (
    <Card className="gap-4 p-5">
      <View className="flex-row items-start gap-3">
        <IconWell icon={category.icon} tone={category.tone} size={44} />
        <View className="min-w-0 flex-1 gap-1">
          <Text variant="title3" accessibilityRole="header">
            {complaint.title || t("staffComplaints.untitled")}
          </Text>
          <View className="flex-row items-center gap-1">
            <Text variant="subhead" color="muted" style={{ fontVariant: ["tabular-nums"] }} numberOfLines={1}>
              {number}
            </Text>
            {complaint.complaint_number ? (
              <IconButton
                icon={Copy}
                accessibilityLabel={t("staffComplaints.detail.copy")}
                haptic="selection"
                onPress={() => void copy()}
              />
            ) : null}
          </View>
        </View>
      </View>
      <View className="flex-row flex-wrap gap-2">
        <StaffComplaintStatusPill status={complaint.status} size="md" />
        <StaffComplaintPriorityPill priority={complaint.priority} size="md" />
        {isOpenComplaint(complaint.status) ? <ComplaintSlaPill complaint={complaint} now={now} size="md" /> : null}
        {complaint.is_anonymous ? (
          <TonePill tone="neutral" icon={EyeOff} label={t("staffComplaints.detail.anonymousPill")} size="md" />
        ) : null}
      </View>
    </Card>
  );
}

function InfoCard({
  complaint,
  permissions,
  bedCode,
  userId,
  assigneeName,
  fmt,
  now,
  onOpenStudent,
}: {
  complaint: StaffComplaint;
  permissions: ComplaintsPermissions;
  bedCode: string | null;
  userId: string | null;
  /** Admin: the assignee's display name from the warden list (null = unknown). */
  assigneeName: string | null;
  fmt: Formatters;
  now: number;
  onOpenStudent: (() => void) | null;
}) {
  const { t } = useTranslation();
  const place = complaintPlace(permissions, complaint);
  const sla = complaintSlaVisual(complaint, t, now);
  const student = complaint.is_anonymous
    ? t("staffComplaints.anonymous")
    : complaint.student_full_name
      ? complaint.student_admission_number
        ? `${complaint.student_full_name} · ${complaint.student_admission_number}`
        : complaint.student_full_name
      : t("staffComplaints.noStudent");
  const where =
    complaint.is_anonymous && permissions.hideAnonymousLocation
      ? t("staffComplaints.detail.placeHidden")
      : [
          place.room ? t("staffComplaints.room", { room: place.room }) : null,
          bedCode ? t("staffComplaints.detail.bed", { bed: bedCode }) : null,
          place.block,
        ]
          .filter(Boolean)
          .join(" · ") || t("staffComplaints.detail.placeUnknown");
  const assigned = !complaint.assigned_to
    ? t("staffComplaints.detail.unassigned")
    : complaint.assigned_to === userId
      ? t("staffComplaints.detail.assignedYou")
      : (assigneeName ?? t("staffComplaints.detail.assignedStaff"));

  const rows: Array<{
    key: string;
    icon: LucideIcon;
    label: string;
    value: string;
    trailing?: ReactNode;
    trailingA11y?: string;
  }> = [
    { key: "student", icon: User, label: t("staffComplaints.detail.student"), value: student },
    { key: "where", icon: MapPin, label: t("staffComplaints.detail.where"), value: where },
    {
      key: "category",
      icon: LayoutGrid,
      label: t("staffComplaints.detail.category"),
      value: complaint.category_name ?? t("staffComplaints.uncategorised"),
    },
    {
      key: "assigned",
      icon: UserCheck,
      label: t("staffComplaints.detail.assigned"),
      value: complaint.assigned_at ? `${assigned} · ${fmt.dateTime(complaint.assigned_at)}` : assigned,
    },
    { key: "raised", icon: CalendarDays, label: t("staffComplaints.detail.raised"), value: fmt.dateTime(complaint.created_at) },
  ];
  if (complaint.sla_due_at) {
    const isOpen = isOpenComplaint(complaint.status);
    rows.push({
      key: "sla",
      icon: Clock,
      label: t("staffComplaints.detail.slaDue"),
      value: fmt.dateTime(complaint.sla_due_at),
      trailing: isOpen ? <TonePill tone={sla.tone} icon={sla.icon} label={sla.label} size="sm" /> : undefined,
      trailingA11y: isOpen ? sla.label : undefined,
    });
  }

  return (
    <Card className="gap-1 p-5">
      <Text variant="headline" className="pb-2" accessibilityRole="header">
        {t("staffComplaints.detail.infoTitle")}
      </Text>
      {rows.map((r, i) => (
        <KeyValueRow
          key={r.key}
          icon={r.icon}
          label={r.label}
          value={r.value}
          layout="stacked"
          hasDivider={i < rows.length - 1}
          trailing={r.trailing}
          trailingAccessibilityLabel={r.trailingA11y}
        />
      ))}
      {onOpenStudent ? (
        <View className="pt-3">
          <Button
            label={t("staffComplaints.detail.openStudent")}
            icon={User}
            variant="outline"
            isFullWidth
            onPress={onOpenStudent}
          />
        </View>
      ) : null}
    </Card>
  );
}

/**
 * The complaint's actions, pinned under the screen header (outside the
 * scroll view) so they stay visible: Assign / Reassign warden, then the
 * status moves. Each button is icon + label.
 */
function ComplaintActionBar({
  complaint,
  canAssign,
  targets,
  onAssign,
  onMove,
}: {
  complaint: StaffComplaint;
  canAssign: boolean;
  targets: readonly StatusTarget[];
  onAssign: () => void;
  onMove: (target: StatusTarget) => void;
}) {
  const { t } = useTranslation();
  return (
    <View
      className="flex-row flex-wrap gap-2 border-b border-border bg-background px-4 py-3"
      accessibilityRole="toolbar"
      accessibilityLabel={t("staffComplaints.detail.actionsLabel")}
    >
      {canAssign ? (
        <Button
          label={complaint.assigned_to ? t("staffComplaints.assign.reassignButton") : t("staffComplaints.assign.button")}
          icon={UserPlus}
          variant={complaint.assigned_to ? "outline" : "secondary"}
          size="sm"
          haptic="selection"
          onPress={onAssign}
        />
      ) : null}
      {targets.includes("IN_PROGRESS") ? (
        <Button
          label={t("staffComplaints.actions.start")}
          icon={Play}
          variant="secondary"
          size="sm"
          haptic="selection"
          onPress={() => onMove("IN_PROGRESS")}
        />
      ) : null}
      {targets.includes("RESOLVED") ? (
        <Button
          label={t("staffComplaints.actions.resolve")}
          icon={CheckCheck}
          size="sm"
          haptic="selection"
          onPress={() => onMove("RESOLVED")}
        />
      ) : null}
      {targets.includes("REOPENED") ? (
        <Button
          label={t("staffComplaints.actions.reopen")}
          icon={RotateCcw}
          variant="outline"
          size="sm"
          haptic="selection"
          onPress={() => onMove("REOPENED")}
        />
      ) : null}
    </View>
  );
}

function DetailSkeleton() {
  const { t } = useTranslation();
  return (
    <View className="gap-4" accessible accessibilityLabel={t("common.loading")}>
      <SkeletonCard />
      <SkeletonCard />
      <SkeletonCard />
    </View>
  );
}

export function ComplaintDetailScreen({ role, tenantId, propertyId, blockId, permissions }: StaffModuleProps) {
  const { t } = useTranslation();
  const openWebPage = useOpenWebPage();
  const router = useRouter();
  const nav = useStaffNavigator();
  const muted = useCSSColor("mutedForeground");
  const bottomPadding = useScreenBottomPadding();
  const { userId } = useWorkspace();
  const params = useLocalSearchParams<{ id?: string }>();
  const complaintId = typeof params.id === "string" ? params.id : null;
  const perms = useMemo(() => staffComplaintsPermissions(role, permissions.can, blockId), [role, permissions, blockId]);
  const scope = { tenantId, propertyId };
  const day = useStaffToday(propertyId);
  const fmt = useFormatters(day.tz);
  const now = useNow(60_000);
  useStaffRealtime(propertyId);

  const [isFocused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const complaintQ = useStaffComplaint(scope, complaintId);
  const complaint = complaintQ.data ?? null;
  const reopenedAtQ = useComplaintReopenedAt(scope, complaint?.id ?? null);
  const resolvedByQ = useResolvedByLabel(scope, complaint?.id ?? null, complaint?.resolved_by ?? null);
  const place = complaint ? complaintPlace(perms, complaint) : null;
  const bedQ = useComplaintBedCode(scope, complaint?.bed_id ?? null, !!place?.room);
  const attachmentsQ = useStaffComplaintAttachments(scope, complaint?.id ?? null);
  const commentsQ = useStaffComplaintComments(scope, complaint?.id ?? null, isFocused);
  const overrideQ = useCanOverrideReopen(scope, complaint, perms.canReopenOverride);

  const [statusRequest, setStatusRequest] = useState<StatusSheetRequest | null>(null);
  const [assignTarget, setAssignTarget] = useState<StaffComplaint | null>(null);
  const b22 = useBackendCapability("B22");
  const canAssignHere = perms.canAssign && b22.status === "available";
  const wardensQ = useAssignableWardens(scope, perms.canAssign);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const steps = useMemo(
    () => (complaint ? staffComplaintTimeline(complaint, reopenedAtQ.data ?? null, t, longDate(fmt), now) : []),
    [complaint, fmt, reopenedAtQ.data, t, now],
  );

  if (!propertyId) return <StaffNoProperty />;

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else nav.toComplaints();
  };

  const openWeb = (id: string) =>
    openWebPage(`${WEB_APP_ORIGIN}/admin/complaints?complaintId=${encodeURIComponent(id)}`, () => void complaintQ.refetch());

  const isNotFound = !isUuid(complaintId) || (complaintQ.isSuccess && !complaint && !complaintQ.isPlaceholderData);
  const attachments = attachmentsQ.data ?? [];
  const targets = complaint && !isNotFound ? statusTargets(complaint, perms, overrideQ.data === true) : [];
  const showAssign = !!complaint && !isNotFound && canAssignHere && canAssignComplaint(perms, complaint);
  const move = (target: StatusTarget) => {
    if (complaint) setStatusRequest({ complaint, target });
  };

  let body: ReactNode;
  if (isNotFound) {
    body = (
      <Card>
        <EmptyState
          icon={SearchX}
          title={t("staffComplaints.detail.notFoundTitle")}
          description={t("staffComplaints.detail.notFoundBody")}
          action={{ label: t("staffComplaints.detail.backToList"), onPress: goBack }}
          isCompact
        />
      </Card>
    );
  } else if (complaintQ.isError && !complaint) {
    body = (
      <Card>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("staffComplaints.errors.loadOne")}
          action={{ label: t("common.retry"), onPress: () => void complaintQ.refetch() }}
          isCompact
        />
      </Card>
    );
  } else if (!complaint) {
    body = <DetailSkeleton />;
  } else {
    const isOutside = isOutsideManagedBlock(perms, complaint);
    const canOpenStudent = canOpenComplaintStudent(perms, complaint);
    const studentId = complaint.student_id;
    const resolvedBy =
      resolvedByQ.data?.kind === "support"
        ? t("staffComplaints.detail.support")
        : resolvedByQ.data?.kind === "name"
          ? complaint.resolved_by === userId
            ? t("staffComplaints.chat.you")
            : resolvedByQ.data.name
          : null;
    // Without B22 the admin assigns on web (contract §5.2); nothing else is managed there now.
    const showAssignOnWeb = perms.canAssign && !canAssignHere && canAssignComplaint(perms, complaint);
    const hasNoMoves = !isOutside && targets.length === 0 && !showAssign;
    const closesNote = complaint.status === "RESOLVED" && targets.length > 0;
    const assignee = complaint.assigned_to ? wardensQ.data?.find((w) => w.userId === complaint.assigned_to) : undefined;
    const assigneeName = assignee ? wardenDisplayName(assignee, wardensQ.data ?? [], userId, t) : null;

    body = (
      <>
        <Reveal index={0}>
          <SummaryCard complaint={complaint} now={now} />
        </Reveal>

        {isOutside || hasNoMoves || closesNote || showAssignOnWeb ? (
          <Reveal index={1}>
            <Card className="gap-3 p-5">
              <Text variant="headline" accessibilityRole="header">
                {t("staffComplaints.detail.actionsTitle")}
              </Text>
              {isOutside ? (
                <Banner tone="info" icon={Lock} description={t("staffComplaints.detail.outsideBlock")} />
              ) : null}
              {hasNoMoves ? (
                <Text variant="subhead" color="muted">
                  {isOpenComplaint(complaint.status)
                    ? t("staffComplaints.detail.noMovesOpen")
                    : t("staffComplaints.detail.noMovesDone")}
                </Text>
              ) : null}
              {closesNote ? (
                <Text variant="footnote" color="muted">
                  {t("staffComplaints.detail.closesAutomatically")}
                </Text>
              ) : null}
              {showAssignOnWeb ? (
                <Button
                  label={t("staffComplaints.detail.manageOnWeb")}
                  icon={ExternalLink}
                  variant="outline"
                  isFullWidth
                  accessibilityHint={t("staffComplaints.detail.manageOnWebHint")}
                  onPress={() => openWeb(complaint.id)}
                />
              ) : null}
            </Card>
          </Reveal>
        ) : null}

        <Reveal index={2}>
          <Card className="gap-2 p-5">
            <View className="flex-row items-center gap-2">
              <FileText size={18} color={muted} strokeWidth={2} />
              <Text variant="headline" accessibilityRole="header">
                {t("staffComplaints.detail.descriptionTitle")}
              </Text>
            </View>
            <Text variant="body" selectable>
              {complaint.description.trim() || t("staffComplaints.detail.noDescription")}
            </Text>
            <View className="flex-row items-start gap-2 pt-1">
              <Lock size={14} color={muted} strokeWidth={2} />
              <Text variant="footnote" color="muted" className="flex-1">
                {t("staffComplaints.detail.readOnly")}
              </Text>
            </View>
          </Card>
        </Reveal>

        <Reveal index={3}>
          <InfoCard
            complaint={complaint}
            permissions={perms}
            bedCode={bedQ.data ?? null}
            userId={userId}
            assigneeName={assigneeName}
            fmt={fmt}
            now={now}
            onOpenStudent={
              canOpenStudent && studentId
                ? () => nav.toStudentDetail({ id: studentId, name: complaint.student_full_name ?? "" })
                : null
            }
          />
        </Reveal>

        {complaint.resolution_summary || complaint.resolved_at ? (
          <Reveal index={4}>
            <Card className="gap-2 p-5">
              <View className="flex-row items-center gap-2">
                <IconWell icon={CheckCheck} tone="success" size={32} shape="circle" />
                <Text variant="headline" className="flex-1" accessibilityRole="header">
                  {t("staffComplaints.detail.resolutionTitle")}
                </Text>
              </View>
              {complaint.resolution_summary ? (
                <Text variant="body" selectable>
                  {complaint.resolution_summary}
                </Text>
              ) : null}
              {complaint.resolved_at ? (
                <Text variant="footnote" color="muted">
                  {resolvedBy
                    ? t("staffComplaints.detail.resolvedByAt", { name: resolvedBy, at: fmt.dateTime(complaint.resolved_at) })
                    : t("staffComplaints.detail.resolvedAt", { at: fmt.dateTime(complaint.resolved_at) })}
                </Text>
              ) : null}
            </Card>
          </Reveal>
        ) : null}

        {complaint.rating !== null ? (
          <Reveal index={5}>
            <Card className="gap-2 p-5">
              <Text variant="headline" accessibilityRole="header">
                {t("staffComplaints.detail.ratingTitle")}
              </Text>
              <View className="flex-row items-center gap-2">
                <StarRow value={complaint.rating} size={24} />
                <Text variant="subhead" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
                  {t("staffComplaints.detail.ratingValue", { rating: complaint.rating })}
                </Text>
              </View>
              {complaint.rating_comment ? (
                <Text variant="body" selectable>
                  {complaint.rating_comment}
                </Text>
              ) : null}
            </Card>
          </Reveal>
        ) : null}

        <Reveal index={6}>
          <Card className="gap-4 p-5">
            <Text variant="headline" accessibilityRole="header">
              {t("staffComplaints.timeline.title")}
            </Text>
            <Timeline steps={steps} />
          </Card>
        </Reveal>

        <Reveal index={7}>
          <ComplaintPhotoGrid
            scopeId={propertyId}
            photos={attachments}
            isLoading={attachmentsQ.isLoading}
            isError={attachmentsQ.isError && !attachmentsQ.data}
            onRetry={() => void attachmentsQ.refetch()}
            onOpen={(i) => setViewerIndex(i)}
          />
        </Reveal>

        <Reveal index={8}>
          <ComplaintThread
            complaint={complaint}
            comments={commentsQ.data ?? []}
            isLoading={commentsQ.isLoading}
            isError={commentsQ.isError && !commentsQ.data}
            onRetry={() => void commentsQ.refetch()}
            userId={userId}
            fmt={fmt}
          />
        </Reveal>
      </>
    );
  }

  return (
    <ScreenView>
      {complaint && (showAssign || targets.length > 0) ? (
        <ComplaintActionBar
          complaint={complaint}
          canAssign={showAssign}
          targets={targets}
          onAssign={() => setAssignTarget(complaint)}
          onMove={move}
        />
      ) : null}
      <KeyboardAwareScroll
        contentContainerStyle={{ padding: 16, paddingBottom: bottomPadding, gap: 16 }}
        refreshControl={
          <ScreenRefreshControl
            refreshing={complaintQ.isRefetching && !complaintQ.isPlaceholderData}
            onRefresh={() => {
              void complaintQ.refetch();
              if (complaint) {
                void reopenedAtQ.refetch();
                void attachmentsQ.refetch();
                void commentsQ.refetch();
                if (complaint.resolved_by) void resolvedByQ.refetch();
                if (perms.canAssign) void wardensQ.refetch();
                if (complaint.bed_id && place?.room) void bedQ.refetch();
              }
            }}
          />
        }
      >
        {body}
      </KeyboardAwareScroll>
      <ComplaintStatusSheet request={statusRequest} role={role} onClose={() => setStatusRequest(null)} />
      {perms.canAssign ? (
        <ComplaintAssignSheet
          complaint={assignTarget}
          wardens={wardensQ}
          selfId={userId}
          onClose={() => setAssignTarget(null)}
          onOpenWeb={() => {
            const id = assignTarget?.id;
            setAssignTarget(null);
            if (id) openWeb(id);
          }}
        />
      ) : null}
      {attachments.length > 0 ? (
        <ComplaintPhotoViewer
          isOpen={viewerIndex !== null}
          onClose={() => setViewerIndex(null)}
          scopeId={propertyId}
          photos={attachments}
          initialIndex={viewerIndex ?? 0}
        />
      ) : null}
    </ScreenView>
  );
}
