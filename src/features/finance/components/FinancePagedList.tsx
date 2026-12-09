/**
 * The finance list screens' shared scaffolding:
 *
 * - `FinancePagedList`: a fixed toolbar over an inset-grouped FlashList that
 *   pages in the database (range + exact count, load more on scroll), with
 *   skeleton / error (or "Continue on web" for a refused large read) / empty
 *   / no-match states, a retry footer and pull to refresh.
 * - `useFinanceExport`: one CSV export at a time, with the outcome as a toast
 *   (nothing to export, too many rows for the phone, sharing unavailable).
 * - `useOpenFinanceWeb`: "Continue on web" in the in-app browser, refreshing
 *   finance reads on return (the web may have changed something).
 */
import { useQueryClient } from "@tanstack/react-query";
import { FlashList } from "@shopify/flash-list";
import * as WebBrowser from "expo-web-browser";
import type { LucideIcon } from "lucide-react-native";
import { useCallback, useState, type ReactElement, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import { ScreenRefreshControl, ScreenView, useNotify, useScreenListProps } from "@/design";
import { invalidateStaffDomains } from "@/features/staff/keys";
import { GroupedCell } from "@/features/staff/shared/GroupedCell";
import { TooManyRowsError } from "@/features/staff/shared/read-all";
import { CsvShareError } from "@/lib/csv";

import { financeErrorKey, reportFinanceError } from "../errors";
import type { ExportResult } from "../export";
import { FinanceListCount, FinanceListEmpty, FinanceListFooter } from "./FinanceBits";

/** The parts of a `useInfiniteQuery` result over `{ rows, total }` pages that the list reads. */
export interface PagedQuery<T> {
  data: { pages: ReadonlyArray<{ rows: readonly T[]; total: number }> } | undefined;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
  isFetchingNextPage: boolean;
  /** Only the "load more" request failed (rows kept). */
  isFetchNextPageError: boolean;
  /** A pull / background refetch failed (rows kept). */
  isRefetchError: boolean;
  /**
   * The rows are the previous filter's (`placeholderData: keepPreviousData`)
   * while the new filter's first page loads: shown dimmed, never as current.
   */
  isPlaceholderData: boolean;
  hasNextPage: boolean;
  fetchNextPage: () => Promise<unknown>;
  refetch: () => Promise<unknown>;
}

export function FinancePagedList<T>({
  query,
  keyOf,
  renderRow,
  toolbar,
  header,
  countLabel,
  hasFilter,
  emptyIcon,
  emptyTitle,
  emptyBody,
  onOpenWeb,
  onRefreshExtra,
  footer,
  onClearFilters,
}: {
  query: PagedQuery<T>;
  keyOf: (row: T) => string;
  renderRow: (row: T) => ReactElement;
  /** Fixed above the list (search + filters). */
  toolbar?: ReactNode;
  /** Scrolls with the rows, above the count. */
  header?: ReactNode;
  countLabel: (total: number) => string;
  hasFilter: boolean;
  emptyIcon: LucideIcon;
  emptyTitle: string;
  emptyBody?: string;
  onOpenWeb: () => void;
  /** Other reads to refresh with a pull (e.g. a summary card in the header). */
  onRefreshExtra?: () => Promise<unknown>;
  /** Rendered after the rows (e.g. a note). */
  footer?: ReactNode;
  /** Resets search + filters: the no-match empty state offers "Clear filters". */
  onClearFilters?: () => void;
}) {
  const { t } = useTranslation();
  const listProps = useScreenListProps();
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  const rows = query.data?.pages.flatMap((p) => p.rows) ?? [];
  const total = query.data?.pages[0]?.total ?? 0;
  const isStale = query.isPlaceholderData;

  return (
    <ScreenView>
      {toolbar ? <View className="pb-2 pt-3">{toolbar}</View> : null}
      {isStale ? (
        <View className="flex-row items-center justify-center gap-2 pb-2" accessible accessibilityLiveRegion="polite" accessibilityLabel={t("finance.updating")}>
          <ActivityIndicator size="small" />
        </View>
      ) : null}
      <FlashList
        {...listProps}
        data={query.isLoading || (query.isError && rows.length === 0) ? [] : rows}
        extraData={isStale}
        keyExtractor={keyOf}
        renderItem={({ item, index }) => (
          <GroupedCell index={index} count={rows.length}>
            <View className={isStale ? "opacity-50" : undefined} accessibilityState={{ busy: isStale }} pointerEvents={isStale ? "none" : "auto"}>
              {renderRow(item)}
            </View>
          </GroupedCell>
        )}
        ListHeaderComponent={
          <View className="gap-3 pb-3">
            {header}
            {rows.length > 0 ? <FinanceListCount label={isStale ? t("finance.updating") : countLabel(total)} /> : null}
          </View>
        }
        ListEmptyComponent={
          <FinanceListEmpty
            isLoading={query.isLoading}
            error={query.isError ? query.error : null}
            onRetry={() => void query.refetch()}
            hasFilter={hasFilter}
            emptyIcon={emptyIcon}
            emptyTitle={emptyTitle}
            emptyBody={emptyBody}
            onOpenWeb={onOpenWeb}
            onClearFilters={onClearFilters}
          />
        }
        ListFooterComponent={
          <View className="gap-3">
            <FinanceListFooter
              isFetchingNextPage={query.isFetchingNextPage}
              isFetchNextPageError={query.isFetchNextPageError}
              isRefetchError={query.isRefetchError}
              hasRows={rows.length > 0}
              onRetryNextPage={() => void query.fetchNextPage()}
              onRetryRefresh={() => void query.refetch()}
            />
            {footer}
          </View>
        }
        onEndReached={() => {
          // Only a failed "load more" pauses paging (Retry resumes it); a failed refresh does not.
          if (query.hasNextPage && !query.isFetchingNextPage && !query.isFetchNextPageError && !isStale) void query.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        refreshControl={
          <ScreenRefreshControl
            refreshing={isPullRefreshing}
            onRefresh={() => {
              setPullRefreshing(true);
              void Promise.allSettled([query.refetch(), onRefreshExtra?.()]).finally(() => setPullRefreshing(false));
            }}
          />
        }
      />
    </ScreenView>
  );
}

/** One CSV export at a time; every outcome is a toast. */
export function useFinanceExport() {
  const { t } = useTranslation();
  const notify = useNotify();
  const [isExporting, setExporting] = useState(false);
  const run = useCallback(
    async (build: () => Promise<ExportResult>) => {
      if (isExporting) return;
      setExporting(true);
      try {
        const result = await build();
        if (result.kind === "empty") notify.info(t("finance.export.empty"));
      } catch (e) {
        if (e instanceof TooManyRowsError) notify.error(t("finance.export.failed"), t("finance.export.tooMany"));
        else if (e instanceof CsvShareError && e.reason === "unavailable") {
          notify.error(t("finance.export.failed"), t("staffComplaints.export.unavailable"));
        } else {
          // Raw PostgREST / network text goes to Sentry, not the toast.
          reportFinanceError(e, "useFinanceExport");
          notify.error(t("finance.export.failed"), t(financeErrorKey(e)));
        }
      } finally {
        setExporting(false);
      }
    },
    [isExporting, notify, t],
  );
  return { isExporting, run };
}

/** Opens a web page in the in-app browser; finance reads refresh when the user comes back. */
export function useOpenFinanceWeb() {
  const { t } = useTranslation();
  const notify = useNotify();
  const qc = useQueryClient();
  return useCallback(
    (url: string) => {
      void WebBrowser.openBrowserAsync(url)
        .catch(() => notify.error(t("finance.webFailed")))
        .finally(() => void invalidateStaffDomains(qc, ["finance", "reports", "refunds"]));
    },
    [notify, qc, t],
  );
}
