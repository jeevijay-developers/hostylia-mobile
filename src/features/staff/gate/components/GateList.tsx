/**
 * The grouped, paged list every Gate tab uses: FlashList with the screen's
 * insets, a header (KPIs, banners, counts), skeleton / error / empty states
 * inside one card, the next page on scroll and pull to refresh.
 */
import { FlashList } from "@shopify/flash-list";
import { CircleAlert, type LucideIcon } from "lucide-react-native";
import { useState, type ReactElement, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import { Card, EmptyState, ScreenRefreshControl, useScreenListProps, type EmptyStateAction } from "@/design";

import { GroupedCell, SkeletonRows } from "./GateRows";

export interface GateListEmpty {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: EmptyStateAction;
}

export function GateList<T>({
  rows,
  keyOf,
  renderRow,
  header,
  isLoading,
  isError,
  errorTitle,
  onRetry,
  empty,
  hasNextPage = false,
  isFetchingNextPage = false,
  onLoadMore,
  onRefresh,
  extraData,
}: {
  rows: readonly T[];
  keyOf: (row: T) => string;
  renderRow: (row: T) => ReactElement;
  header?: ReactNode;
  isLoading: boolean;
  isError: boolean;
  errorTitle: string;
  onRetry: () => void;
  empty: GateListEmpty;
  hasNextPage?: boolean;
  isFetchingNextPage?: boolean;
  onLoadMore?: () => void;
  onRefresh: () => Promise<unknown>;
  extraData?: unknown;
}) {
  const { t } = useTranslation();
  const listProps = useScreenListProps();
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  const isEmptyish = isLoading || (isError && rows.length === 0);
  const data = isEmptyish ? [] : rows;

  return (
    <FlashList
      {...listProps}
      data={data}
      keyExtractor={keyOf}
      keyboardDismissMode="on-drag"
      extraData={extraData}
      renderItem={({ item, index }) => (
        <GroupedCell index={index} count={data.length}>
          {renderRow(item)}
        </GroupedCell>
      )}
      ListHeaderComponent={header ? <View className="gap-3 px-4 pb-3">{header}</View> : null}
      ListEmptyComponent={
        <View className="px-4">
          <Card padded={false}>
            {isLoading ? (
              <SkeletonRows rows={6} />
            ) : isError ? (
              <EmptyState
                icon={CircleAlert}
                tone="danger"
                title={errorTitle}
                action={{ label: t("common.retry"), onPress: onRetry }}
                isCompact
              />
            ) : (
              <EmptyState
                icon={empty.icon}
                title={empty.title}
                description={empty.description}
                action={empty.action}
                isCompact
              />
            )}
          </Card>
        </View>
      }
      ListFooterComponent={
        isFetchingNextPage ? (
          <View className="py-4">
            <ActivityIndicator accessibilityLabel={t("common.loading")} />
          </View>
        ) : null
      }
      onEndReached={() => {
        if (hasNextPage && !isFetchingNextPage) onLoadMore?.();
      }}
      onEndReachedThreshold={0.5}
      refreshControl={
        <ScreenRefreshControl
          refreshing={isPullRefreshing}
          onRefresh={() => {
            setPullRefreshing(true);
            void onRefresh().finally(() => setPullRefreshing(false));
          }}
        />
      }
    />
  );
}
