/**
 * Student complaint detail (Phase 2; web student.complaints.$id.tsx +
 * ComplaintDetailsScreen), pushed inside the Complaints tab Stack:
 * `/student/complaints/detail?id=<complaint uuid>`.
 *
 * - Summary: category, title, number (copy), status + priority, what the
 *   status means (incl. the reopen time left), overdue / on-track note.
 * - Reopen inside the 48 h window after resolution (web rule; reason
 *   required, posted as a comment). No cancel / withdraw: web has none and
 *   the DB guard refuses any other student status change.
 * - Details: category, priority, location (block / room / bed), reported on,
 *   resolve by, anonymous, description, on the property's clock.
 * - Status timeline (web buildComplaintTimeline, incl. who resolved it).
 * - Photos: signed-URL thumbnails → full-screen viewer (pinch, swipe).
 *   "Add photos" while active and under 3 photos when B10 (rollback) is not
 *   deployed: contract §5.2's "add it from the complaint" path.
 * - Conversation with the hostel team (polled every 30 s while on screen,
 *   plus the COMPLAINT_MESSAGE notification), composer when allowed.
 * - Rating + feedback once resolved (one rating per complaint).
 * - Not found (bad id, or not the student's own: RLS returns no row), error
 *   + retry, skeleton; pull to refresh.
 * Glass look (2026-12): ambient ground, frosted summary / details / status
 * cards and glass chips; the native header stays.
 */
import * as Clipboard from "expo-clipboard";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import {
  CalendarDays,
  CircleAlert,
  CircleCheck,
  Copy,
  EyeOff,
  FileText,
  ImagePlus,
  LayoutGrid,
  MapPin,
  RotateCcw,
  SearchX,
  TimerOff,
  type LucideIcon,
} from "lucide-react-native";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { KeyboardAwareScroll } from "@/components/ui/KeyboardAwareScroll";
import {
  AmbientGround,
  Banner,
  Button,
  EmptyState,
  FrostCard,
  GlassCardTitle,
  GlassChip,
  GlassIconWell,
  IconButton,
  KeyValueRow,
  Reveal,
  ScreenRefreshControl,
  SkeletonCard,
  Timeline,
  useGlassInk,
  useGlassToneGlyph,
  useNotify,
  useScreenBottomPadding,
} from "@/design";
import {
  AddComplaintPhotosSheet,
  ComplaintConversation,
  ComplaintPhotoGrid,
  ComplaintRatingCard,
  ReopenComplaintSheet,
} from "@/features/complaints/components";
import { ComplaintPriorityChip, ComplaintStatusChip } from "@/features/complaints/glass/ComplaintGlassList";
import {
  categoryVisual,
  complaintLocation,
  complaintPriorityVisual,
  complaintStatusDescription,
  complaintStatusVisual,
  complaintTimeline,
  formatTimeLeft,
  isActiveComplaint,
  isComplaintOverdue,
  isReopenable,
  MAX_COMPLAINT_PHOTOS,
  reopenTimeLeft,
  type StudentComplaint,
} from "@/features/complaints/model";
import { ComplaintPhotoViewer } from "@/features/complaints/PhotoViewer";
import {
  isValidComplaintId,
  useComplaintAttachments,
  useComplaintBedCode,
  useComplaintComments,
  useComplaintReopenedAt,
  useCurrentUserId,
  useMyComplaint,
  useResolvedByLabel,
} from "@/features/complaints/queries";
import { useStudentPermissions } from "@/features/permissions/student";
import { StudentKycGate } from "@/features/student/kyc/components";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { useFormatters, type Formatters } from "@/lib/format";
import { usePropertyToday } from "@/lib/property-time";
import { studentTab } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";
import { useGlassUi } from "@/theme/use-theme-colors";

const longDate = (fmt: Formatters) => (iso: string) => `${fmt.date(iso)}, ${fmt.time(iso)}`;

function SummaryCard({ complaint }: { complaint: StudentComplaint }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const c = useGlassUi();
  const ink = useGlassInk();
  const status = complaintStatusVisual(complaint.status);
  const category = categoryVisual(complaint.category_name);
  const categoryGlyph = useGlassToneGlyph(category.tone);
  const statusGlyph = useGlassToneGlyph(status.tone);
  const number = complaint.complaint_number || t("complaints.numberFallback");

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(complaint.complaint_number);
      notify.success(t("complaints.detail.copied"));
    } catch {
      notify.error(t("complaints.detail.copyFailed"));
    }
  };

  return (
    <FrostCard radius={22} style={styles.card}>
      <View className="flex-row items-start gap-3">
        <GlassIconWell icon={category.icon} color={categoryGlyph.color} fill={categoryGlyph.fill} size={48} iconSize={26} />
        <View className="min-w-0 flex-1 gap-1">
          <Text style={[styles.title, ink.title]} accessibilityRole="header" maxFontSizeMultiplier={1.4}>
            {complaint.title || t("complaints.untitled")}
          </Text>
          <View className="flex-row items-center gap-1">
            <Text style={[styles.number, ink.muted]} numberOfLines={1} maxFontSizeMultiplier={1.4}>
              {number}
            </Text>
            {complaint.complaint_number ? (
              <IconButton
                icon={Copy}
                accessibilityLabel={t("complaints.detail.copy")}
                haptic="selection"
                onPress={() => void copy()}
              />
            ) : null}
          </View>
        </View>
      </View>
      <View className="flex-row flex-wrap gap-2">
        <ComplaintStatusChip status={complaint.status} size="md" />
        <ComplaintPriorityChip priority={complaint.priority} size="md" />
      </View>
      <View style={[styles.statusNote, { backgroundColor: c.fieldFill, borderColor: c.fieldRim }]}>
        <GlassIconWell icon={status.icon} color={statusGlyph.color} fill={statusGlyph.fill} size={34} iconSize={19} />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text style={[styles.noteTitle, ink.title]} maxFontSizeMultiplier={1.4}>
            {t(status.heroKey)}
          </Text>
          <Text style={[styles.noteBody, ink.muted]} maxFontSizeMultiplier={1.4}>
            {complaintStatusDescription(complaint, t)}
          </Text>
        </View>
      </View>
    </FrostCard>
  );
}

function InfoCard({
  complaint,
  bedCode,
  fmt,
}: {
  complaint: StudentComplaint;
  bedCode: string | null;
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const ink = useGlassInk();
  const isOverdue = isComplaintOverdue(complaint);
  const location = complaintLocation(complaint, bedCode, t);
  const priority = complaintPriorityVisual(complaint.priority);
  const rows: Array<{
    key: string;
    icon: LucideIcon;
    label: string;
    value: string;
    trailing?: ReactNode;
    trailingA11y?: string;
  }> = [
    {
      key: "category",
      icon: LayoutGrid,
      label: t("complaints.detail.category"),
      value: complaint.category_name ?? t("complaints.filters.uncategorised"),
    },
    { key: "priority", icon: priority.icon, label: t("complaints.detail.priority"), value: t(priority.labelKey) },
    {
      key: "location",
      icon: MapPin,
      label: t("complaints.detail.location"),
      value: location ?? t("complaints.detail.propertyWide"),
    },
    {
      key: "reported",
      icon: CalendarDays,
      label: t("complaints.detail.reported"),
      value: longDate(fmt)(complaint.created_at),
    },
  ];
  if (complaint.sla_due_at && isActiveComplaint(complaint)) {
    rows.push({
      key: "due",
      icon: isOverdue ? TimerOff : CircleCheck,
      label: t("complaints.detail.resolveBy"),
      value: longDate(fmt)(complaint.sla_due_at),
      trailingA11y: t(isOverdue ? "complaints.detail.overdue" : "complaints.detail.onTrack"),
      trailing: (
        <View className="flex-row">
          {isOverdue ? (
            <GlassChip size="sm" tone="danger" icon={TimerOff} label={t("complaints.detail.overdue")} />
          ) : (
            <GlassChip size="sm" tone="success" icon={CircleCheck} label={t("complaints.detail.onTrack")} />
          )}
        </View>
      ),
    });
  }
  if (complaint.is_anonymous) {
    rows.push({
      key: "anonymous",
      icon: EyeOff,
      label: t("complaints.detail.anonymous"),
      value: t("complaints.detail.anonymousValue"),
    });
  }

  return (
    <FrostCard radius={22} style={[styles.card, styles.infoCard]}>
      <GlassCardTitle title={t("complaints.detail.infoTitle")} />
      <View>
        {rows.map((row, i) => (
          <KeyValueRow
            key={row.key}
            icon={row.icon}
            label={row.label}
            value={row.value}
            hasDivider={i > 0}
            trailing={row.trailing}
            trailingAccessibilityLabel={row.trailingA11y}
          />
        ))}
      </View>
      <View style={[styles.description, { borderTopColor: c.divider }]}>
        <View className="flex-row items-center gap-2">
          <FileText size={18} color={c.accentInk} strokeWidth={2} />
          <Text style={[styles.noteBody, ink.muted]} maxFontSizeMultiplier={1.4}>
            {t("complaints.detail.description")}
          </Text>
        </View>
        <Text style={[styles.body, ink.body]} selectable maxFontSizeMultiplier={1.5}>
          {complaint.description}
        </Text>
      </View>
    </FrostCard>
  );
}

function DetailSkeleton() {
  const { t } = useTranslation();
  return (
    <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <SkeletonCard lines={3} />
      <SkeletonCard lines={5} className="min-h-56" />
      <SkeletonCard lines={4} />
    </View>
  );
}

function StudentComplaintDetailScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const bottomPadding = useScreenBottomPadding();
  const params = useLocalSearchParams<{ id?: string }>();
  const complaintId = typeof params.id === "string" ? params.id : null;
  const student = useStudentSelf();
  const studentId = student.data?.id ?? null;
  const { tz } = usePropertyToday(student.data?.property_id);
  const fmt = useFormatters(tz);
  const userId = useCurrentUserId();
  const permissions = useStudentPermissions();
  const canWrite = !permissions.isLoading && permissions.can("complaints", "edit");
  const rollback = useBackendCapability("B10");

  const complaintQ = useMyComplaint(studentId, complaintId);
  const complaint = complaintQ.data ?? null;
  const reopenedAtQ = useComplaintReopenedAt(studentId, complaint?.id ?? "");
  const resolvedByQ = useResolvedByLabel(studentId, complaint?.id, complaint?.resolved_by);
  const bedQ = useComplaintBedCode(studentId, complaint?.bed_id);
  const attachmentsQ = useComplaintAttachments(studentId, complaint?.id);
  // Same cache entry as ComplaintConversation (which polls); here only so pull
  // to refresh also fetches a new warden reply (comments are not on realtime).
  const commentsQ = useComplaintComments(studentId, complaint?.id, false);

  const [isFocused, setFocused] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );

  const [isReopenOpen, setReopenOpen] = useState(false);
  const [isAddOpen, setAddOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const resolvedByLabel =
    resolvedByQ.data?.kind === "support"
      ? t("complaints.timeline.support")
      : resolvedByQ.data?.kind === "name"
        ? resolvedByQ.data.name
        : null;

  const steps = useMemo(
    () => (complaint ? complaintTimeline(complaint, reopenedAtQ.data ?? null, resolvedByLabel, t, longDate(fmt)) : []),
    [complaint, fmt, reopenedAtQ.data, resolvedByLabel, t],
  );

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(studentTab.complaints);
  };

  const isNotFound =
    !isValidComplaintId(complaintId) ||
    (!student.isLoading && !studentId) ||
    (complaintQ.isSuccess && !complaint && !complaintQ.isPlaceholderData);

  const attachments = attachmentsQ.data ?? [];
  const canAddPhotos =
    !!complaint &&
    canWrite &&
    isActiveComplaint(complaint) &&
    attachmentsQ.isSuccess &&
    attachments.length < MAX_COMPLAINT_PHOTOS &&
    rollback.status === "unavailable";

  let body: ReactNode;
  if (isNotFound) {
    body = (
      <FrostCard>
        <EmptyState
          icon={SearchX}
          title={t("complaints.detail.notFoundTitle")}
          description={t("complaints.detail.notFoundBody")}
          action={{ label: t("complaints.detail.backToList"), onPress: goBack }}
          isCompact
        />
      </FrostCard>
    );
  } else if (complaintQ.isError && !complaint) {
    body = (
      <FrostCard>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("complaints.detail.loadError")}
          action={{ label: t("common.retry"), onPress: () => void complaintQ.refetch() }}
          isCompact
        />
      </FrostCard>
    );
  } else if (!complaint || !studentId) {
    body = <DetailSkeleton />;
  } else {
    const left = reopenTimeLeft(complaint);
    const timeLeft = left ? formatTimeLeft(left, t) : null;
    body = (
      <>
        <Reveal index={0}>
          <SummaryCard complaint={complaint} />
        </Reveal>
        {isComplaintOverdue(complaint) ? (
          <Banner
            tone="warning"
            icon={TimerOff}
            title={t("complaints.detail.overdueTitle")}
            description={canWrite ? t("complaints.detail.overdueBodyWrite") : t("complaints.detail.overdueBodyView")}
          />
        ) : null}
        {canWrite && isReopenable(complaint) ? (
          <Reveal index={1}>
            <Banner
              tone="info"
              icon={RotateCcw}
              title={t("complaints.reopen.promptTitle")}
              description={
                timeLeft ? t("complaints.reopen.bodyLeft", { time: timeLeft }) : t("complaints.reopen.body")
              }
              action={{ label: t("complaints.reopen.cta"), onPress: () => setReopenOpen(true) }}
            />
          </Reveal>
        ) : null}
        <Reveal index={2}>
          <InfoCard complaint={complaint} bedCode={bedQ.data ?? null} fmt={fmt} />
        </Reveal>
        <Reveal index={3}>
          <FrostCard radius={22} style={styles.card}>
            <GlassCardTitle title={t("complaints.timeline.title")} />
            <Timeline steps={steps} />
          </FrostCard>
        </Reveal>
        <Reveal index={4}>
          <ComplaintPhotoGrid
            scopeId={studentId}
            photos={attachments}
            isLoading={attachmentsQ.isLoading}
            isError={attachmentsQ.isError && !attachmentsQ.data}
            onRetry={() => void attachmentsQ.refetch()}
            onOpen={(i) => setViewerIndex(i)}
            footer={
              canAddPhotos ? (
                <Button
                  label={t("complaints.photos.addCta")}
                  icon={ImagePlus}
                  variant="outline"
                  isFullWidth
                  onPress={() => setAddOpen(true)}
                />
              ) : undefined
            }
          />
        </Reveal>
        <Reveal index={5}>
          <ComplaintConversation
            complaint={complaint}
            studentId={studentId}
            userId={userId}
            canWrite={canWrite}
            isPolling={isFocused}
            fmt={fmt}
          />
        </Reveal>
        <Reveal index={6}>
          <ComplaintRatingCard complaint={complaint} canWrite={canWrite} />
        </Reveal>
      </>
    );
  }

  return (
    <AmbientGround>
      <KeyboardAwareScroll
        contentContainerStyle={{ padding: 16, paddingBottom: bottomPadding, gap: 16 }}
        refreshControl={
          <ScreenRefreshControl
            refreshing={complaintQ.isRefetching || commentsQ.isRefetching}
            onRefresh={() => {
              void complaintQ.refetch();
              void reopenedAtQ.refetch();
              void attachmentsQ.refetch();
              if (complaint) {
                void commentsQ.refetch();
                if (complaint.resolved_by) void resolvedByQ.refetch();
                if (complaint.bed_id) void bedQ.refetch();
              }
            }}
          />
        }
      >
        {body}
      </KeyboardAwareScroll>
      {complaint && canWrite && isReopenable(complaint) ? (
        <ReopenComplaintSheet
          complaint={complaint}
          isOpen={isReopenOpen}
          onOpenChange={setReopenOpen}
          timeLeft={(() => {
            const left = reopenTimeLeft(complaint);
            return left ? formatTimeLeft(left, t) : null;
          })()}
        />
      ) : null}
      {complaint && canAddPhotos ? (
        <AddComplaintPhotosSheet
          complaint={complaint}
          existingCount={attachments.length}
          isOpen={isAddOpen}
          onOpenChange={setAddOpen}
        />
      ) : null}
      {studentId && attachments.length > 0 ? (
        <ComplaintPhotoViewer
          isOpen={viewerIndex !== null}
          onClose={() => setViewerIndex(null)}
          scopeId={studentId}
          photos={attachments}
          initialIndex={viewerIndex ?? 0}
        />
      ) : null}
    </AmbientGround>
  );
}

/** Web gates complaints until KYC is verified (src/lib/kyc.ts): the screen never mounts. */
export default function StudentComplaintDetailRoute() {
  return (
    <StudentKycGate>
      <StudentComplaintDetailScreen />
    </StudentKycGate>
  );
}

const styles = StyleSheet.create({
  card: { gap: 16, padding: 20 },
  infoCard: { gap: 4 },
  title: { fontSize: 16.8, lineHeight: 21.6, letterSpacing: -0.2 },
  number: { fontSize: 12, lineHeight: 16, fontVariant: ["tabular-nums"], flexShrink: 1 },
  statusNote: { flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 12, borderRadius: 16, borderWidth: 1, borderCurve: "continuous" },
  noteTitle: { fontSize: 12.4, lineHeight: 16 },
  noteBody: { fontSize: 11.2, lineHeight: 15.2 },
  description: { gap: 6, borderTopWidth: StyleSheet.hairlineWidth * 2, paddingTop: 12, marginTop: 4 },
  body: { fontSize: 12.8, lineHeight: 17.6 },
});
