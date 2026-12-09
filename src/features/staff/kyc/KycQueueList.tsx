/**
 * The property's pending KYC documents (web KycApprovalsCard), oldest first,
 * with swipe review:
 * - swipe right = approve (sent at once: verifying a document moves no money);
 * - swipe left = reject (asks for the reason the student will see);
 * - tap = review sheet with the document viewer and both decisions.
 *
 * Both swipes are also screen-reader actions (ListRow). A document already in
 * flight ignores further swipes / taps (`useDecideKycDocument`), the row shows
 * a spinner, and success / failure land only after the server answered (with
 * the matching haptic). The queue refetches after every decision.
 *
 * Layouts:
 * - `list`: the screen's own FlashList, paged in the database as it scrolls
 *   (warden Students tab "KYC" view);
 * - `embedded`: rows inside a Card for a ScrollView screen, with "Load more"
 *   (admin Approvals) or capped at `maxRows` with "See all" (Brief).
 */
import { FlashList } from "@shopify/flash-list";
import { Check, CircleAlert, Eye, FileBadge, ShieldCheck, X } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactElement } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import { LoadErrorState } from "@/components/LoadErrorState";
import {
  Button,
  Card,
  cx,
  EmptyState,
  IconWell,
  ListRow,
  ListSeparator,
  ScreenRefreshControl,
  SkeletonListRow,
  Text,
  useNotify,
  useScreenListProps,
  type SwipeAction,
} from "@/design";
import { DecisionSheet, type Decision } from "@/features/approvals/DecisionSheet";
import { kycTypeLabel } from "@/features/student/kyc/rules";
import { useFormatters } from "@/lib/format";
import { useThemeColors } from "@/theme/use-theme-colors";

import { KycDocumentViewer } from "./KycDocumentViewer";
import {
  kycDecisionMessageKey,
  useDecideKycDocument,
  useKycFocusDocument,
  useKycQueue,
  type KycQueueRow,
} from "./queries";

type ViewerTarget = { id: string; documentType: string; studentName?: string | null };

function KycRowView({
  row,
  canReview,
  isBusy,
  onApprove,
  onReview,
}: {
  row: KycQueueRow;
  canReview: boolean;
  isBusy: boolean;
  onApprove: (row: KycQueueRow) => void;
  onReview: (row: KycQueueRow, decision: Decision | null) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const colors = useThemeColors();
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
      onReview(row, "reject");
    },
  };
  const swipeable = canReview && !isBusy;
  return (
    <ListRow
      title={row.student?.full_name ?? t("warden.kyc.unknownStudent")}
      subtitle={[kycTypeLabel(t, row.documentType), row.student?.admission_number].filter(Boolean).join(" · ")}
      meta={t("approvals.submitted", { date: fmt.dayMonth(row.uploadedAt) })}
      leading={<IconWell icon={FileBadge} tone="info" size={40} shape="circle" />}
      trailing={isBusy ? <ActivityIndicator color={colors.mutedForeground} /> : undefined}
      trailingAccessibilityLabel={isBusy ? t("staffKyc.saving") : undefined}
      onPress={() => onReview(row, null)}
      accessibilityHint={canReview ? t("approvals.swipeHint") : t("staffKyc.viewHint")}
      leadingActions={swipeable ? [approve] : undefined}
      trailingActions={swipeable ? [reject] : undefined}
      isDisabled={isBusy}
    />
  );
}

function SkeletonRows({ rows }: { rows: number }) {
  const { t } = useTranslation();
  return (
    <View accessibilityLabel={t("common.loading")}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i}>
          {i > 0 ? <ListSeparator isInset /> : null}
          <SkeletonListRow />
        </View>
      ))}
    </View>
  );
}

export interface KycQueueListProps {
  tenantId: string | null;
  propertyId: string | null;
  /** Approve / reject allowed (admin, any warden of the property). */
  canReview: boolean;
  layout: "list" | "embedded";
  /** Embedded only: show at most this many rows, then `onSeeAll`. */
  maxRows?: number;
  onSeeAll?: () => void;
  /** List only: rendered above the rows (scrolls with them). */
  header?: ReactElement;
  /** Open this document's review once it has loaded (KYC_SUBMITTED deep link). */
  focusDocumentId?: string | null;
  onFocusHandled?: () => void;
}

export function KycQueueList({
  tenantId,
  propertyId,
  canReview,
  layout,
  maxRows,
  onSeeAll,
  header,
  focusDocumentId = null,
  onFocusHandled,
}: KycQueueListProps) {
  const { t } = useTranslation();
  const notify = useNotify();
  const listProps = useScreenListProps();
  const queue = useKycQueue(tenantId, propertyId);
  const { decide, isBusy } = useDecideKycDocument();
  const [target, setTarget] = useState<{ row: KycQueueRow; decision: Decision | null } | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<ViewerTarget | null>(null);
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  const focusQ = useKycFocusDocument(tenantId, propertyId, focusDocumentId);
  const handledFocus = useRef<string | null>(null);

  // Deep link: review the document once it loads; a decided one only opens the viewer.
  useEffect(() => {
    if (!focusDocumentId || handledFocus.current === focusDocumentId) return;
    if (focusQ.isPending && focusQ.fetchStatus !== "idle") return;
    handledFocus.current = focusDocumentId;
    const found = focusQ.data;
    if (found && found.pending && canReview) {
      setSheetError(null);
      setTarget({ row: found.row, decision: null });
    } else if (found) {
      if (!found.pending) notify.info(t("staffKyc.alreadyDecided"), found.row.student?.full_name);
      setViewer({ id: found.row.documentId, documentType: found.row.documentType, studentName: found.row.student?.full_name });
    } else {
      notify.error(t("staffKyc.notFound"));
    }
    onFocusHandled?.();
  }, [focusDocumentId, focusQ.isPending, focusQ.fetchStatus, focusQ.data, canReview, notify, t, onFocusHandled]);

  const rows = queue.data?.pages.flatMap((p) => p.rows) ?? [];
  const total = queue.data?.pages[0]?.total ?? 0;
  const shown = maxRows ? rows.slice(0, maxRows) : rows;

  const send = (row: KycQueueRow, decision: Decision, reason: string, fromSheet: boolean) => {
    setSheetError(null);
    void (async () => {
      try {
        const res = await decide({
          documentId: row.documentId,
          ownerId: row.ownerId,
          decision: decision === "approve" ? "VERIFIED" : "REJECTED",
          reason,
        });
        if (res === "ignored") return;
        notify.success(
          decision === "approve" ? t("approvals.kyc.approved") : t("approvals.kyc.rejected"),
          row.student?.full_name,
        );
        if (fromSheet) setTarget(null);
      } catch (e) {
        const message = t(kycDecisionMessageKey(e));
        if (fromSheet) setSheetError(message);
        else notify.error(t("warden.kyc.approveFailed"), message);
      }
    })();
  };

  const renderRow = (row: KycQueueRow) => (
    <KycRowView
      row={row}
      canReview={canReview}
      isBusy={isBusy(row.documentId)}
      onApprove={(r) => send(r, "approve", "", false)}
      onReview={(r, decision) => {
        if (!canReview) {
          setViewer({ id: r.documentId, documentType: r.documentType, studentName: r.student?.full_name });
          return;
        }
        setSheetError(null);
        setTarget({ row: r, decision });
      }}
    />
  );

  const errorState = (
    <LoadErrorState error={queue.error} title={t("approvals.loadError")} onRetry={() => void queue.refetch()} where="KycQueueList" />
  );
  const emptyState = (
    <EmptyState
      icon={ShieldCheck}
      tone="success"
      title={t("warden.kyc.empty")}
      description={t("staffKyc.emptyBody")}
      isCompact
    />
  );

  const sheets = (
    <>
      <DecisionSheet
        isOpen={target !== null}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
        title={t("approvals.kyc.sheetTitle")}
        summary={
          target
            ? [
                { label: t("approvals.fields.student"), value: target.row.student?.full_name ?? "—" },
                { label: t("approvals.fields.admission"), value: target.row.student?.admission_number ?? "—" },
                { label: t("approvals.fields.document"), value: kycTypeLabel(t, target.row.documentType) },
              ]
            : []
        }
        extra={
          target ? (
            <Button
              label={t("staffKyc.viewDocument")}
              icon={Eye}
              variant="secondary"
              isFullWidth
              onPress={() =>
                setViewer({
                  id: target.row.documentId,
                  documentType: target.row.documentType,
                  studentName: target.row.student?.full_name,
                })
              }
            />
          ) : null
        }
        decision={target?.decision ?? null}
        reasonRequired={{ approve: false, reject: true }}
        isPending={target ? isBusy(target.row.documentId) : false}
        notice={t("staffKyc.studentSeesReason")}
        errorMessage={sheetError}
        onConfirm={(decision, reason) => {
          if (target) send(target.row, decision, reason, true);
        }}
      />
      <KycDocumentViewer document={viewer} onClose={() => setViewer(null)} />
    </>
  );

  if (layout === "embedded") {
    const hasMore = maxRows ? rows.length > maxRows || total > rows.length : queue.hasNextPage;
    return (
      <>
        <Card padded={false}>
          {queue.isLoading ? (
            <SkeletonRows rows={2} />
          ) : queue.isError && rows.length === 0 ? (
            errorState
          ) : rows.length === 0 ? (
            emptyState
          ) : (
            shown.map((row, i) => (
              <View key={row.documentId}>
                {i > 0 ? <ListSeparator isInset /> : null}
                {renderRow(row)}
              </View>
            ))
          )}
        </Card>
        {maxRows && hasMore && onSeeAll ? (
          <Button
            label={t("staffKyc.seeAll", { count: total })}
            variant="ghost"
            onPress={onSeeAll}
          />
        ) : !maxRows && queue.hasNextPage ? (
          <Button
            label={t("staffKyc.loadMore")}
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
      <FlashList
        {...listProps}
        data={queue.isLoading || (queue.isError && rows.length === 0) ? [] : rows}
        keyExtractor={(row) => row.documentId}
        renderItem={({ item, index }) => (
          <View
            className={cx(
              "mx-4 overflow-hidden bg-card",
              index === 0 && "rounded-t-2xl",
              index === rows.length - 1 && "rounded-b-2xl",
            )}
          >
            {renderRow(item)}
          </View>
        )}
        ItemSeparatorComponent={() => (
          <View className="mx-4 bg-card">
            <ListSeparator isInset />
          </View>
        )}
        ListHeaderComponent={
          <View className="gap-3 pb-3">
            {header}
            {rows.length > 0 ? (
              <Text variant="footnote" color="muted" className="px-5">
                {t("staffKyc.pendingCount", { count: total })}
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
              void queue.refetch().finally(() => setPullRefreshing(false));
            }}
          />
        }
      />
      {sheets}
    </>
  );
}
