/**
 * A property's refunds as an inset-grouped FlashList, paged in the database
 * (range + exact count): Pending (waiting for deposit clearance or for a
 * Hostel Admin) · History.
 *
 * With `canDecide` (Hostel Admin), rows waiting for approval swipe (deposit
 * clearance is confirmed on web, from the refund's banner):
 * - right = approve, left = reject. Money is always confirmed, so a swipe
 *   only opens the confirm sheet with that decision preset (reason 3–500);
 * - your own request (maker-checker) only offers reject.
 * Both swipes are screen-reader actions too (ListRow). Tapping a row opens
 * the refund (`onOpen`). Without `canDecide` (accountant) the list is read-only.
 *
 * Refreshes: pull to refresh, focus (stale after 30 s), REFUND_* notifications
 * (src/lib/notifications.ts) and after every decision. Nothing is optimistic.
 */
import { FlashList } from "@shopify/flash-list";
import { Check, ExternalLink, History, IndianRupee, ShieldCheck, X } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import {
  Banner,
  Card,
  EmptyState,
  IconWell,
  ListRow,
  ScreenRefreshControl,
  SegmentedControl,
  Text,
  useScreenListProps,
  type SegmentOption,
  type SwipeAction,
} from "@/design";
import { RefundStatusPill } from "@/features/fees/components";
import { refundVisual } from "@/features/fees/model";
import { GroupedCell, SkeletonRows } from "@/features/staff/shared/GroupedCell";
import { useFormatters, type Formatters } from "@/lib/format";
import { useOpenWebPage } from "@/hooks/use-open-web-page";

import { canDecideRefund, isOwnRefund, REFUND_QUEUE_VIEWS, type RefundListRow, type RefundQueueView } from "./model";
import { useRefundPendingCount, useRefundQueue, type RefundScope } from "./queries";
import { RefundDecisionSheet, type RefundDecisionTarget } from "./RefundDecisionSheet";
import { FinanceErrorState } from "../components/FinanceBits";

function rowMeta(row: RefundListRow, isOwn: boolean, fmt: Formatters, t: (key: string, opts?: Record<string, unknown>) => string): string {
  if (canDecideRefund(row.status)) {
    return isOwn ? t("approvals.refunds.raisedByYou") : t("approvals.submitted", { date: fmt.dayMonth(row.initiatedAt) });
  }
  if ((row.status === "APPROVED" || row.status === "REJECTED") && row.approvedAt) {
    return t("refundsAdmin.list.decidedOn", { date: fmt.dayMonth(row.approvedAt) });
  }
  return t("approvals.submitted", { date: fmt.dayMonth(row.initiatedAt) });
}

function RefundQueueRow({
  row,
  canDecide,
  userId,
  fmt,
  onOpen,
  onDecide,
}: {
  row: RefundListRow;
  canDecide: boolean;
  userId: string | null;
  fmt: Formatters;
  onOpen: (row: RefundListRow) => void;
  onDecide: (row: RefundListRow, decision: "approve" | "reject") => void;
}) {
  const { t } = useTranslation();
  const isPending = canDecideRefund(row.status);
  const isOwn = isOwnRefund(row.initiatedBy, userId);
  const swipeable = canDecide && isPending;
  const v = refundVisual(row.status);
  const amount = fmt.money(row.amountPaise);

  const approve: SwipeAction = {
    key: "approve",
    label: t("approvals.approve"),
    icon: Check,
    tone: "success",
    onPress: (close) => {
      close();
      onDecide(row, "approve");
    },
  };
  const reject: SwipeAction = {
    key: "reject",
    label: t("approvals.reject"),
    icon: X,
    tone: "danger",
    onPress: (close) => {
      close();
      onDecide(row, "reject");
    },
  };

  return (
    <ListRow
      title={row.studentName ?? t("refundsAdmin.unknownStudent")}
      subtitle={`${row.refundNumber} · ${row.reason}`}
      meta={rowMeta(row, isOwn, fmt, t)}
      leading={<IconWell icon={isPending ? IndianRupee : v.icon} tone={isPending ? "warning" : v.tone} size={40} shape="circle" />}
      trailing={
        <View className="items-end gap-1">
          <Text variant="headline" style={{ fontVariant: ["tabular-nums"] }}>
            {amount}
          </Text>
          {isPending ? null : <RefundStatusPill status={row.status} />}
        </View>
      }
      trailingAccessibilityLabel={isPending ? amount : `${amount}, ${t(v.labelKey)}`}
      onPress={() => onOpen(row)}
      accessibilityHint={swipeable ? t("refundsAdmin.list.swipeHint") : t("refundsAdmin.list.openHint")}
      // Your own request: approving is blocked (maker-checker), so only offer reject.
      leadingActions={swipeable && !isOwn ? [approve] : undefined}
      trailingActions={swipeable ? [reject] : undefined}
    />
  );
}

export interface RefundQueueListProps {
  scope: RefundScope;
  /** Hostel Admin: swipe / confirm decisions on pending rows. */
  canDecide: boolean;
  userId: string | null;
  view: RefundQueueView;
  onViewChange: (view: RefundQueueView) => void;
  onOpen: (refundId: string) => void;
  /** Property time zone for dates. */
  timeZone?: string | null;
  /** Web page where approved refunds are paid out (admin P&L / accountant refunds). */
  webRefundsUrl: string;
  /** Rendered above the rows (scrolls with them). */
  header?: ReactNode;
}

export function RefundQueueList({
  scope,
  canDecide,
  userId,
  view,
  onViewChange,
  onOpen,
  timeZone,
  webRefundsUrl,
  header,
}: RefundQueueListProps) {
  const { t } = useTranslation();
  const openWebPage = useOpenWebPage();
  const fmt = useFormatters(timeZone);
  const listProps = useScreenListProps();
  const queue = useRefundQueue(scope, view);
  const pendingCount = useRefundPendingCount(scope);
  const [target, setTarget] = useState<RefundDecisionTarget | null>(null);
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  const rows = queue.data?.pages.flatMap((p) => p.rows) ?? [];
  const total = queue.data?.pages[0]?.total ?? 0;

  const viewOptions: ReadonlyArray<SegmentOption<RefundQueueView>> = REFUND_QUEUE_VIEWS.map((v) => {
    const label = t(`refundsAdmin.views.${v}`);
    const n = v === "pending" ? pendingCount.data : undefined;
    return { value: v, label: n ? t("approvals.segmentCount", { label, count: n }) : label };
  });

  const openDecision = (row: RefundListRow, decision: "approve" | "reject" | null) =>
    setTarget({
      id: row.id,
      refundNumber: row.refundNumber,
      amountPaise: row.amountPaise,
      studentName: row.studentName,
      admissionNumber: row.admissionNumber,
      mode: row.mode,
      reason: row.reason,
      initiatedAt: row.initiatedAt,
      initiatedBy: row.initiatedBy,
      initiatorLabel: isOwnRefund(row.initiatedBy, userId) ? t("refundsAdmin.actor.you") : null,
      decision,
    });

  const errorState = (
    <FinanceErrorState
      error={queue.error}
      title={t("approvals.loadError")}
      onRetry={() => void queue.refetch()}
      where="RefundQueueList"
    />
  );
  const emptyState =
    view === "pending" ? (
      <EmptyState
        icon={ShieldCheck}
        tone="success"
        title={t("approvals.refunds.empty")}
        description={t("approvals.refunds.emptyBody")}
        isCompact
      />
    ) : (
      <EmptyState icon={History} title={t("refundsAdmin.list.historyEmpty")} description={t("refundsAdmin.list.historyEmptyBody")} isCompact />
    );

  return (
    <>
      <FlashList
        {...listProps}
        data={queue.isLoading || (queue.isError && rows.length === 0) ? [] : rows}
        keyExtractor={(row) => row.id}
        renderItem={({ item, index }) => (
          <GroupedCell index={index} count={rows.length}>
            <RefundQueueRow
              row={item}
              canDecide={canDecide}
              userId={userId}
              fmt={fmt}
              onOpen={(r) => onOpen(r.id)}
              onDecide={openDecision}
            />
          </GroupedCell>
        )}
        ListHeaderComponent={
          <View className="gap-3 pb-3">
            {header}
            <View className="px-4">
              <SegmentedControl<RefundQueueView>
                options={viewOptions}
                value={view}
                onChange={onViewChange}
                accessibilityLabel={t("refundsAdmin.views.label")}
              />
            </View>
            {view === "pending" && canDecide ? (
              <Text variant="footnote" color="muted" className="px-5">
                {t("approvals.refunds.makerChecker")}
              </Text>
            ) : null}
            {view === "history" ? (
              <Banner
                tone="info"
                icon={ExternalLink}
                className="mx-4"
                description={t("refundsAdmin.list.payoutOnWeb")}
                action={{
                  label: t("refundsAdmin.continueOnWeb"),
                  onPress: () => openWebPage(webRefundsUrl, () => void queue.refetch()),
                }}
              />
            ) : null}
            {rows.length > 0 ? (
              <Text variant="footnote" color="muted" className="px-5" accessibilityLiveRegion="polite">
                {t(`refundsAdmin.list.count.${view}`, { count: total })}
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={
          <View className="px-4">
            <Card padded={false}>
              {queue.isLoading ? (
                <SkeletonRows rows={3} label={t("common.loading")} />
              ) : queue.isError ? (
                errorState
              ) : (
                emptyState
              )}
            </Card>
          </View>
        }
        ListFooterComponent={
          queue.isFetchingNextPage ? (
            <View className="py-4">
              <ActivityIndicator />
            </View>
          ) : queue.isError && rows.length > 0 ? (
            <View className="px-4 pt-3">
              <Banner
                tone="danger"
                description={t("approvals.loadError")}
                action={{ label: t("common.retry"), onPress: () => void queue.fetchNextPage() }}
              />
            </View>
          ) : null
        }
        onEndReached={() => {
          if (queue.hasNextPage && !queue.isFetchingNextPage && !queue.isError) void queue.fetchNextPage();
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
      {canDecide ? (
        <RefundDecisionSheet target={target} userId={userId} timeZone={timeZone} onClose={() => setTarget(null)} />
      ) : null}
    </>
  );
}
