/**
 * Parent complaint detail (web ParentComplaintDetailsSheet, richer), pushed
 * in the Home tab Stack: `/parent/home/complaint-detail?id=<uuid>`.
 *
 * - Summary: category, title, number (copy), status + priority in parent
 *   wording, what the status means (incl. how long the CHILD can still
 *   reopen it), "Raised by you" on the parent's own complaints.
 * - Banners: the hostel is waiting on the child; past the target time.
 * - Details: category, priority, place (only with
 *   `can_view_room_allocation`), raised, resolved, expected by, description,
 *   the resolution note.
 * - Status timeline (student `complaintTimeline`, parent wording).
 * - Photos (B14 only, contract §5.2): signed-URL thumbnails → viewer; "Add
 *   photos" on the parent's own active complaint while B10 is missing.
 * - Conversation: parents have no read access (web), so a card explains it
 *   and opens the warden chat.
 * - The child's rating, read-only. No reopen / rate (web).
 * - Security: reads filter by id AND the selected child's `student_id`
 *   (RLS `complaints parent read`). A complaint of ANOTHER linked child (a
 *   notification without `student_id`) switches to that child first; any
 *   other id is "not found". Live via `complaints` realtime + COMPLAINT_*
 *   notifications; pull to refresh.
 */
import * as Clipboard from "expo-clipboard";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CircleAlert, Copy, ImagePlus, MessageCircleQuestion, SearchX, TimerOff, UserRound } from "lucide-react-native";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Banner,
  Button,
  Card,
  EmptyState,
  IconButton,
  IconWell,
  Reveal,
  Screen,
  SkeletonCard,
  Text,
  Timeline,
  TonePill,
  useNotify,
} from "@/design";
import {
  AddComplaintPhotosSheet,
  ComplaintPhotoGrid,
  ComplaintPriorityPill,
  ComplaintStatusPill,
} from "@/features/complaints/components";
import {
  categoryVisual,
  complaintStatusDescription,
  complaintStatusVisual,
  complaintTimeline,
  isActiveComplaint,
  isComplaintOverdue,
  MAX_COMPLAINT_PHOTOS,
  type StudentComplaint,
} from "@/features/complaints/model";
import { ComplaintPhotoViewer } from "@/features/complaints/PhotoViewer";
import {
  isValidComplaintId,
  useComplaintAttachments,
  useComplaintCreatedBy,
  useComplaintReopenedAt,
  useComplaintsRealtime,
  useMyComplaint,
  useResolvedByLabel,
} from "@/features/complaints/queries";
import { ChildContextCaption } from "@/features/parent/ChildContextBar";
import {
  childFirstName,
  ParentComplaintConversationCard,
  ParentComplaintInfoCard,
  ParentComplaintRatingCard,
  parentComplaintWording,
  useSwitchToComplaintOwner,
} from "@/features/parent/complaints";
import { ParentNotSharedScreen, ParentScopeGate } from "@/features/parent/ParentScopeGate";
import type { ParentScope } from "@/features/parent/scope";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { useFormatters } from "@/lib/format";
import type { ParentChild } from "@/lib/parent";
import { usePropertyToday } from "@/lib/property-time";
import { parentStack } from "@/lib/routes";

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

function SummaryCard({
  complaint,
  child,
  isMine,
}: {
  complaint: StudentComplaint;
  child: ParentChild;
  isMine: boolean;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const status = complaintStatusVisual(complaint.status, "parent");
  const category = categoryVisual(complaint.category_name);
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
    <Card className="gap-4 p-5">
      <View className="flex-row items-start gap-3">
        <IconWell icon={category.icon} tone={category.tone} size={44} />
        <View className="min-w-0 flex-1 gap-1">
          <Text variant="title3" accessibilityRole="header">
            {complaint.title || t("complaints.untitled")}
          </Text>
          <View className="flex-row items-center gap-1">
            <Text variant="subhead" color="muted" style={{ fontVariant: ["tabular-nums"] }} numberOfLines={1}>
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
        <ComplaintStatusPill status={complaint.status} size="md" audience="parent" />
        <ComplaintPriorityPill priority={complaint.priority} size="md" />
        {isMine ? <TonePill tone="brand" icon={UserRound} label={t("parentComplaints.detail.raisedByYou")} size="md" /> : null}
      </View>
      <View className="flex-row items-start gap-3 rounded-xl bg-surface-secondary p-3" style={{ borderCurve: "continuous" }}>
        <IconWell icon={status.icon} tone={status.tone} size={32} shape="circle" />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="subhead" className="font-semibold">
            {t(status.heroKey, { name: childFirstName(child) })}
          </Text>
          <Text variant="footnote" color="muted">
            {complaintStatusDescription(complaint, t, Date.now(), parentComplaintWording(child))}
          </Text>
        </View>
      </View>
    </Card>
  );
}

function ParentComplaintDetail({ child, scope }: { child: ParentChild; scope: ParentScope }) {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const complaintId = typeof params.id === "string" ? params.id : null;
  const studentId = child.student_id;
  const name = childFirstName(child);
  const canView = child.can_view_complaints;
  const { tz } = usePropertyToday(child.property_id);
  const fmt = useFormatters(tz);
  const media = useBackendCapability("B14");
  const rollback = useBackendCapability("B10");
  const canSeePhotos = media.status === "available";

  // Without the flag RLS returns nothing: read only when it is on.
  const complaintQ = useMyComplaint(canView ? studentId : null, complaintId);
  const complaint = complaintQ.data ?? null;
  const isSwitching = useSwitchToComplaintOwner({
    scope,
    child,
    complaintId,
    isMissing: !canView || (complaintQ.isSuccess && !complaint && !complaintQ.isPlaceholderData),
    isSettled:
      !canView || !isValidComplaintId(complaintId) || (complaintQ.isSuccess && !complaintQ.isPlaceholderData) || complaintQ.isError,
  });
  useComplaintsRealtime(canView ? studentId : null);
  const reopenedAtQ = useComplaintReopenedAt(canView ? studentId : null, complaint?.id ?? "");
  const resolvedByQ = useResolvedByLabel(studentId, complaint?.id, complaint?.resolved_by);
  const createdByQ = useComplaintCreatedBy(canView ? studentId : null, complaint?.id);
  const attachmentsQ = useComplaintAttachments(canView && canSeePhotos ? studentId : null, complaint?.id);

  const [isAddOpen, setAddOpen] = useState(false);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);

  const isMine = !!scope.userId && createdByQ.data === scope.userId;
  const resolvedByLabel =
    resolvedByQ.data?.kind === "support"
      ? t("complaints.timeline.support")
      : resolvedByQ.data?.kind === "name"
        ? resolvedByQ.data.name
        : null;
  const wording = useMemo(() => parentComplaintWording(child), [child]);
  const steps = useMemo(
    () =>
      complaint
        ? complaintTimeline(
            // The resolution note has its own card here.
            { ...complaint, resolution_summary: null },
            reopenedAtQ.data ?? null,
            resolvedByLabel,
            t,
            (iso) => `${fmt.date(iso)}, ${fmt.time(iso)}`,
            wording,
          )
        : [],
    [complaint, fmt, reopenedAtQ.data, resolvedByLabel, t, wording],
  );

  if (isSwitching) {
    return (
      <Screen scrollEnabled={false}>
        <DetailSkeleton />
      </Screen>
    );
  }
  if (!canView) return <ParentNotSharedScreen child={child} scope={scope} />;

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(parentStack.complaints);
  };

  const isNotFound =
    !isValidComplaintId(complaintId) || (complaintQ.isSuccess && !complaint && !complaintQ.isPlaceholderData);
  const attachments = attachmentsQ.data ?? [];
  // Contract §5.2 (B10 missing): the parent adds photos to their OWN active complaint (B14 creator rule).
  const canAddPhotos =
    !!complaint &&
    canSeePhotos &&
    child.can_create_complaints &&
    isMine &&
    isActiveComplaint(complaint) &&
    attachmentsQ.isSuccess &&
    attachments.length < MAX_COMPLAINT_PHOTOS &&
    rollback.status === "unavailable";

  let body: ReactNode;
  if (isNotFound) {
    body = (
      <Card>
        <EmptyState
          icon={SearchX}
          title={t("complaints.detail.notFoundTitle")}
          description={t("parentComplaints.detail.notFoundBody", { name })}
          action={{ label: t("complaints.detail.backToList"), onPress: goBack }}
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
          title={t("complaints.detail.loadError")}
          action={{ label: t("common.retry"), onPress: () => void complaintQ.refetch() }}
          isCompact
        />
      </Card>
    );
  } else if (!complaint) {
    body = <DetailSkeleton />;
  } else {
    body = (
      <>
        <Reveal index={0}>
          <ChildContextCaption child={child} label={t("parentComplaints.detail.for", { name: child.student_name })} />
        </Reveal>
        <Reveal index={1}>
          <SummaryCard complaint={complaint} child={child} isMine={isMine} />
        </Reveal>
        {complaint.status === "WAITING_FOR_STUDENT" ? (
          <Banner
            tone="warning"
            icon={MessageCircleQuestion}
            title={t("parentComplaints.detail.waitingTitle", { name })}
            description={t("parentComplaints.detail.waitingBody", { name })}
          />
        ) : null}
        {isComplaintOverdue(complaint) ? (
          <Banner
            tone="warning"
            icon={TimerOff}
            title={t("complaints.detail.overdueTitle")}
            description={t("parentComplaints.detail.overdueBody")}
          />
        ) : null}
        <Reveal index={2}>
          <ParentComplaintInfoCard complaint={complaint} child={child} fmt={fmt} />
        </Reveal>
        <Reveal index={3}>
          <Card className="gap-4 p-5">
            <Text variant="headline">{t("complaints.timeline.title")}</Text>
            <Timeline steps={steps} />
          </Card>
        </Reveal>
        {canSeePhotos ? (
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
        ) : null}
        <Reveal index={5}>
          <ParentComplaintConversationCard complaint={complaint} child={child} />
        </Reveal>
        <Reveal index={6}>
          <ParentComplaintRatingCard complaint={complaint} child={child} />
        </Reveal>
      </>
    );
  }

  return (
    <>
      <Screen
        contentClassName="gap-4"
        refreshing={complaintQ.isRefetching}
        onRefresh={() => {
          scope.refetch();
          void complaintQ.refetch();
          void reopenedAtQ.refetch();
          if (canSeePhotos) void attachmentsQ.refetch();
          if (complaint?.resolved_by) void resolvedByQ.refetch();
        }}
      >
        {body}
      </Screen>
      {complaint && canAddPhotos ? (
        <AddComplaintPhotosSheet
          complaint={complaint}
          existingCount={attachments.length}
          isOpen={isAddOpen}
          onOpenChange={setAddOpen}
        />
      ) : null}
      {canSeePhotos && attachments.length > 0 ? (
        <ComplaintPhotoViewer
          isOpen={viewerIndex !== null}
          onClose={() => setViewerIndex(null)}
          scopeId={studentId}
          photos={attachments}
          initialIndex={viewerIndex ?? 0}
        />
      ) : null}
    </>
  );
}

export default function ParentComplaintDetailRoute() {
  return (
    <ParentScopeGate>
      {(child, scope) => <ParentComplaintDetail key={child.student_id} child={child} scope={scope} />}
    </ParentScopeGate>
  );
}
