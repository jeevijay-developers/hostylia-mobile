/**
 * Leave requests of one property (web LeaveReviewPanel, extended with the
 * decided lists): Pending (oldest first) · Approved · Rejected, paged in the
 * database.
 *
 * Review (attendance_edit, admin always), pending rows only:
 * - swipe right = approve (sent at once, like web's one-click Approve);
 * - swipe left = reject (asks for the reason the student will see, 3–500);
 * - tap = the request with both decisions (DecisionSheet).
 * Decided rows (and every row without review rights) open a read-only detail.
 * One decision per request at a time; success / failure land after the server
 * answered, with the matching haptic. Nothing is optimistic.
 *
 * `focusRequestId` (a LEAVE_REQUEST_* notification) opens that request once.
 *
 * Layouts: `list` (the screen's own FlashList, the warden leave screen) and
 * `embedded` (rows in a Card with "Load more", admin Approvals).
 */
import { FlashList } from "@shopify/flash-list";
import { CalendarRange, Check, CircleAlert, X } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import { LoadErrorState } from "@/components/LoadErrorState";
import {
  Banner,
  Button,
  Card,
  cx,
  EmptyState,
  IconWell,
  KeyValueRow,
  ListRow,
  ListSeparator,
  ScreenRefreshControl,
  SegmentedControl,
  Sheet,
  SheetScrollView,
  SkeletonListRow,
  Text,
  useNotify,
  useScreenListProps,
  type SegmentOption,
  type SwipeAction,
} from "@/design";
import { DecisionSheet, type Decision } from "@/features/approvals/DecisionSheet";
import { formatLeaveRange, LeaveStatusPill } from "@/features/leave/components";
import { leaveVisual } from "@/features/leave/model";
import { APP_LOCALE, useFormatters } from "@/lib/format";
import { leaveDayCount } from "@/schemas/leave";
import { useThemeColors } from "@/theme/use-theme-colors";

import { useStaffToday } from "../shared/today";
import { LeaveReviewError, useReviewLeave } from "./mutations";
import { STAFF_LEAVE_STATUSES, type StaffLeaveRow, type StaffLeaveStatus } from "./model";
import { useLeavePendingCount, useStaffLeaveRequest, useStaffLeaveRequests } from "./queries";

function SkeletonRows({ rows }: { rows: number }) {
  const { t } = useTranslation();
  return (
    <View accessible accessibilityLabel={t("common.loading")}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i}>
          {i > 0 ? <ListSeparator isInset /> : null}
          <SkeletonListRow />
        </View>
      ))}
    </View>
  );
}

function LeaveRowView({
  row,
  canReview,
  isBusy,
  onApprove,
  onOpen,
}: {
  row: StaffLeaveRow;
  canReview: boolean;
  isBusy: boolean;
  onApprove: (row: StaffLeaveRow) => void;
  onOpen: (row: StaffLeaveRow, decision: Decision | null) => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const v = leaveVisual(row.status);
  const isPending = row.status === "PENDING";
  const swipeable = canReview && isPending && !isBusy;
  const approve: SwipeAction = {
    key: "approve",
    label: t("approvals.approve"),
    icon: Check,
    tone: "success",
    onPress: (close) => {
      close();
      onApprove(row);
    },
  };
  const reject: SwipeAction = {
    key: "reject",
    label: t("approvals.reject"),
    icon: X,
    tone: "danger",
    onPress: (close) => {
      close();
      onOpen(row, "reject");
    },
  };
  const days = leaveDayCount(row.startDate, row.endDate);
  const range = formatLeaveRange(row.startDate, row.endDate, APP_LOCALE);
  const statusLabel = t(v.labelKey);
  return (
    <ListRow
      title={row.studentName ?? t("staffLeave.unknownStudent")}
      subtitle={`${range} · ${t("staffLeave.days", { count: days })}`}
      meta={
        row.status === "REJECTED" && row.rejectionReason
          ? t("staffLeave.rejectedBecause", { reason: row.rejectionReason })
          : row.reason
      }
      leading={<IconWell icon={CalendarRange} tone={v.tone} size={40} shape="circle" />}
      trailing={isBusy ? <ActivityIndicator color={colors.mutedForeground} /> : <LeaveStatusPill status={row.status} />}
      trailingAccessibilityLabel={isBusy ? t("staffLeave.saving") : statusLabel}
      onPress={() => onOpen(row, null)}
      accessibilityHint={swipeable ? t("approvals.swipeHint") : t("staffLeave.openHint")}
      leadingActions={swipeable ? [approve] : undefined}
      trailingActions={swipeable ? [reject] : undefined}
      isDisabled={isBusy}
    />
  );
}

export interface LeaveReviewListProps {
  tenantId: string | null;
  propertyId: string | null;
  canReview: boolean;
  layout: "list" | "embedded";
  status: StaffLeaveStatus;
  onStatusChange: (status: StaffLeaveStatus) => void;
  /** Open this request's detail once it has loaded (notification deep link). */
  focusRequestId?: string | null;
  onFocusHandled?: () => void;
  /** List only: rendered above the rows (scrolls with them). */
  header?: ReactNode;
}

export function LeaveReviewList({
  tenantId,
  propertyId,
  canReview,
  layout,
  status,
  onStatusChange,
  focusRequestId = null,
  onFocusHandled,
  header,
}: LeaveReviewListProps) {
  const { t } = useTranslation();
  const notify = useNotify();
  const listProps = useScreenListProps();
  const day = useStaffToday(propertyId);
  const fmt = useFormatters(day.tz);
  const queue = useStaffLeaveRequests(tenantId, propertyId, status);
  const pendingCount = useLeavePendingCount(tenantId, propertyId);
  const focusQ = useStaffLeaveRequest(tenantId, propertyId, focusRequestId);
  const { review, isBusy } = useReviewLeave();
  const [target, setTarget] = useState<{ row: StaffLeaveRow; decision: Decision | null } | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  const handledFocus = useRef<string | null>(null);

  // Deep link: open the request once it loads (any status), then forget the param.
  useEffect(() => {
    if (!focusRequestId || handledFocus.current === focusRequestId) return;
    if (focusQ.isPending) return;
    handledFocus.current = focusRequestId;
    if (focusQ.data) {
      setSheetError(null);
      setTarget({ row: focusQ.data, decision: null });
      if (focusQ.data.status !== status && (STAFF_LEAVE_STATUSES as readonly string[]).includes(focusQ.data.status)) {
        onStatusChange(focusQ.data.status as StaffLeaveStatus);
      }
    } else {
      notify.error(t("staffLeave.errors.notFound"));
    }
    onFocusHandled?.();
  }, [focusRequestId, focusQ.isPending, focusQ.data, status, onStatusChange, onFocusHandled, notify, t]);

  const rows = queue.data?.pages.flatMap((p) => p.rows) ?? [];
  const total = queue.data?.pages[0]?.total ?? 0;
  const locale = APP_LOCALE;

  const send = (row: StaffLeaveRow, decision: Decision, reason: string, fromSheet: boolean) => {
    setSheetError(null);
    void (async () => {
      try {
        const res = await review({
          requestId: row.id,
          decision: decision === "approve" ? "APPROVED" : "REJECTED",
          reason,
        });
        if (res === "ignored") return;
        notify.success(
          decision === "approve" ? t("staffLeave.approved") : t("staffLeave.rejected"),
          row.studentName ?? undefined,
        );
        if (fromSheet) setTarget(null);
      } catch (e) {
        const message =
          e instanceof LeaveReviewError
            ? e.code === "generic"
              ? e.message
              : t(`staffLeave.errors.${e.code}`)
            : t("common.errorGeneric");
        if (fromSheet) setSheetError(message);
        else notify.error(t("staffLeave.failed"), message);
      }
    })();
  };

  const statusOptions: ReadonlyArray<SegmentOption<StaffLeaveStatus>> = STAFF_LEAVE_STATUSES.map((s) => {
    const label = t(`staffLeave.tabs.${s}`);
    const n = s === "PENDING" ? pendingCount.data : undefined;
    return { value: s, label: n ? t("staffLeave.withCount", { label, count: n }) : label };
  });
  const segmented = (
    <SegmentedControl<StaffLeaveStatus>
      options={statusOptions}
      value={status}
      onChange={onStatusChange}
      accessibilityLabel={t("staffLeave.tabsLabel")}
    />
  );

  const renderRow = (row: StaffLeaveRow) => (
    <LeaveRowView
      row={row}
      canReview={canReview}
      isBusy={isBusy(row.id)}
      onApprove={(r) => send(r, "approve", "", false)}
      onOpen={(r, decision) => {
        setSheetError(null);
        setTarget({ row: r, decision });
      }}
    />
  );

  const errorState = (
    <LoadErrorState error={queue.error} title={t("staffLeave.loadError")} onRetry={() => void queue.refetch()} where="LeaveReviewList" />
  );
  const emptyState = (
    <EmptyState
      icon={CalendarRange}
      tone={status === "PENDING" ? "success" : "neutral"}
      title={t(`staffLeave.empty.${status}`)}
      description={status === "PENDING" ? t("staffLeave.emptyPendingBody") : undefined}
      isCompact
    />
  );

  // ─── Detail ───────────────────────────────────────────────────────────────
  const detail = target?.row ?? null;
  const isReviewable = !!detail && detail.status === "PENDING" && canReview;
  const summary = detail
    ? [
        { label: t("approvals.fields.student"), value: detail.studentName ?? "—" },
        { label: t("approvals.fields.admission"), value: detail.admissionNumber ?? "—" },
        { label: t("staffLeave.fields.dates"), value: formatLeaveRange(detail.startDate, detail.endDate, locale) },
        { label: t("staffLeave.fields.days"), value: t("staffLeave.days", { count: leaveDayCount(detail.startDate, detail.endDate) }) },
        { label: t("staffLeave.fields.requested"), value: fmt.dateTime(detail.createdAt) },
        { label: t("staffLeave.fields.reason"), value: detail.reason },
        ...(detail.remarks ? [{ label: t("staffLeave.fields.remarks"), value: detail.remarks }] : []),
      ]
    : [];

  const sheets = (
    <>
      <DecisionSheet
        isOpen={isReviewable}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
        title={t("staffLeave.reviewTitle")}
        description={detail?.studentName ?? undefined}
        summary={summary}
        decision={target?.decision ?? null}
        reasonRequired={{ approve: false, reject: true }}
        isPending={detail ? isBusy(detail.id) : false}
        notice={t("staffLeave.approveNotice")}
        errorMessage={sheetError}
        onConfirm={(decision, reason) => {
          if (detail) send(detail, decision, reason, true);
        }}
      />
      <Sheet
        isOpen={!!detail && !isReviewable}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
        title={t("staffLeave.detailTitle")}
        description={detail?.studentName ?? undefined}
        snapPoints={["75%"]}
      >
        {detail ? (
          <SheetScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
            <View className="flex-row">
              <LeaveStatusPill status={detail.status} size="md" />
            </View>
            <Card padded={false}>
              {summary.map((r, i) => (
                <KeyValueRow key={r.label} label={r.label} value={r.value} hasDivider={i > 0} />
              ))}
              {detail.reviewedAt ? (
                <KeyValueRow label={t("staffLeave.fields.decided")} value={fmt.dateTime(detail.reviewedAt)} hasDivider />
              ) : null}
              {detail.status === "REJECTED" && detail.rejectionReason ? (
                <KeyValueRow
                  label={t("staffLeave.fields.rejectionReason")}
                  value={detail.rejectionReason}
                  layout="stacked"
                  hasDivider
                />
              ) : null}
            </Card>
            {detail.status === "PENDING" && !canReview ? (
              <Banner tone="info" description={t("staffLeave.noReviewPermission")} />
            ) : detail.status === "APPROVED" ? (
              <Banner tone="info" description={t("staffLeave.approvedNote")} />
            ) : null}
          </SheetScrollView>
        ) : null}
      </Sheet>
    </>
  );

  if (layout === "embedded") {
    return (
      <>
        {segmented}
        <Card padded={false}>
          {queue.isLoading ? (
            <SkeletonRows rows={2} />
          ) : queue.isError && rows.length === 0 ? (
            errorState
          ) : rows.length === 0 ? (
            emptyState
          ) : (
            rows.map((row, i) => (
              <View key={row.id}>
                {i > 0 ? <ListSeparator isInset /> : null}
                {renderRow(row)}
              </View>
            ))
          )}
        </Card>
        {queue.hasNextPage ? (
          <Button
            label={t("staffLeave.loadMore")}
            variant="secondary"
            isLoading={queue.isFetchingNextPage}
            onPress={() => void queue.fetchNextPage()}
          />
        ) : null}
        {sheets}
      </>
    );
  }

  return (
    <>
      <View className="px-4 pb-2 pt-3">{segmented}</View>
      <FlashList
        {...listProps}
        data={queue.isLoading || (queue.isError && rows.length === 0) ? [] : rows}
        keyExtractor={(row) => row.id}
        renderItem={({ item, index }) => (
          <View
            className={cx(
              "mx-4 overflow-hidden bg-card",
              index === 0 && "rounded-t-2xl",
              index === rows.length - 1 && "rounded-b-2xl",
            )}
          >
            {index > 0 ? <ListSeparator isInset /> : null}
            {renderRow(item)}
          </View>
        )}
        ListHeaderComponent={
          <View className="gap-3 pb-3">
            {header}
            {rows.length > 0 ? (
              <Text variant="footnote" color="muted" className="px-5" accessibilityLiveRegion="polite">
                {t(`staffLeave.count.${status}`, { count: total })}
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <View className="px-4">
            <Card padded={false}>
              {queue.isLoading ? <SkeletonRows rows={4} /> : queue.isError ? errorState : emptyState}
            </Card>
          </View>
        }
        ListFooterComponent={
          queue.isFetchingNextPage ? (
            <View className="py-4">
              <ActivityIndicator />
            </View>
          ) : null
        }
        onEndReached={() => {
          if (queue.hasNextPage && !queue.isFetchingNextPage) void queue.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        refreshControl={
          <ScreenRefreshControl
            refreshing={isPullRefreshing}
            onRefresh={() => {
              setPullRefreshing(true);
              void Promise.all([queue.refetch(), pendingCount.refetch()]).finally(() => setPullRefreshing(false));
            }}
          />
        }
      />
      {sheets}
    </>
  );
}
