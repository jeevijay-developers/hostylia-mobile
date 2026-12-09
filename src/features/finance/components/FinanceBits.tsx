/**
 * Shared pieces of the finance read views: list rows (invoice, payment, due),
 * the search + filters toolbar, the filters sheet (web FinanceFilterSheet:
 * choice groups + reset), list states and the "collections only, not P&L"
 * note. Rows are one accessibility element each, with the amount and status
 * read out through `trailingAccessibilityLabel`; status is colour + icon.
 */
import { CircleAlert, FlaskConical, ListFilter, SearchX, type LucideIcon } from "lucide-react-native";
import { Fragment, useEffect, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import {
  Banner,
  Button,
  Card,
  ChoiceChip,
  EmptyState,
  IconWell,
  ListRow,
  ListSeparator,
  Sheet,
  SheetScrollView,
  Text,
  TonePill,
  type SwipeAction,
} from "@/design";
import { InvoiceStatusPill, PaymentStatusPill } from "@/features/fees/components";
import { invoiceRoomBed, invoiceVisual, isSimulatedProvider, paymentModeKey, paymentVisual } from "@/features/fees/model";
import { SkeletonRows } from "@/features/staff/shared/GroupedCell";
import { TooManyRowsError } from "@/features/staff/shared/read-all";
import { StudentSearchField } from "@/features/staff/students/components/StudentSearchField";
import type { Formatters } from "@/lib/format";

import { financeErrorKey, reportFinanceError } from "../errors";
import { DUE_AGING_VISUAL, dueAging, type FinanceInvoiceRow, type FinancePaymentRow } from "../model";
import type { DueRow } from "../queries";

export const TABULAR = { fontVariant: ["tabular-nums" as const] };

type DayFormatter = (value: string | null | undefined) => string;

// ─── Notes ───────────────────────────────────────────────────────────────────

/** "Collections only, not profit and loss" (CLAUDE.md money rules; V3). */
export function NotPnlNote({ className }: { className?: string }) {
  const { t } = useTranslation();
  return (
    <Text variant="caption1" color="muted" className={className}>
      {t("finance.notPnl")}
    </Text>
  );
}

// ─── Rows ────────────────────────────────────────────────────────────────────

export function FinanceInvoiceListRow({
  row,
  today,
  day,
  fmt,
  onPress,
  leadingActions,
}: {
  row: FinanceInvoiceRow;
  today: string;
  day: DayFormatter;
  fmt: Formatters;
  onPress: () => void;
  leadingActions?: readonly SwipeAction[];
}) {
  const { t } = useTranslation();
  const v = invoiceVisual(row, today);
  const owed = row.status !== "VOID" && row.balance_paise > 0;
  const amount = owed ? fmt.money(row.balance_paise) : fmt.money(row.total_paise);
  const plan = row.fee_plans?.name ?? t("finance.invoices.oneOff");
  const room = invoiceRoomBed(row, t);
  return (
    <ListRow
      title={row.students?.full_name ?? t("finance.unknownResident")}
      subtitle={[row.invoice_number, plan].join(" · ")}
      meta={[t("finance.invoices.dueOn", { date: day(row.due_date) }), room].filter(Boolean).join(" · ")}
      leading={<IconWell icon={v.icon} tone={v.tone} size={40} shape="circle" />}
      trailing={
        <View className="items-end gap-1">
          <Text variant="headline" style={TABULAR}>
            {amount}
          </Text>
          <InvoiceStatusPill row={row} today={today} />
        </View>
      }
      trailingAccessibilityLabel={`${owed ? t("finance.invoices.balanceA11y", { amount }) : amount}, ${t(v.labelKey)}`}
      onPress={onPress}
      accessibilityHint={t("finance.invoices.openHint")}
      leadingActions={leadingActions}
    />
  );
}

export function FinancePaymentListRow({
  row,
  fmt,
  onPress,
}: {
  row: FinancePaymentRow;
  fmt: Formatters;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const v = paymentVisual(row.status);
  const amount = fmt.money(row.amount_paise);
  const isTest = isSimulatedProvider(row.provider);
  const when = row.paid_at ?? row.created_at;
  return (
    <ListRow
      title={row.students?.full_name ?? t("finance.unknownResident")}
      subtitle={[row.payment_number || "—", t(paymentModeKey(row.mode))].join(" · ")}
      meta={[fmt.dateTime(when), row.invoices?.invoice_number ? t("finance.payments.against", { number: row.invoices.invoice_number }) : null]
        .filter(Boolean)
        .join(" · ")}
      leading={<IconWell icon={v.icon} tone={v.tone} size={40} shape="circle" />}
      trailing={
        <View className="items-end gap-1">
          <Text variant="headline" style={TABULAR}>
            {amount}
          </Text>
          {isTest ? <TonePill tone="warning" icon={FlaskConical} label={t("fees.payments.testPill")} size="sm" /> : <PaymentStatusPill status={row.status} />}
        </View>
      }
      trailingAccessibilityLabel={`${amount}, ${isTest ? t("fees.payments.testPill") : t(v.labelKey)}`}
      onPress={onPress}
      accessibilityHint={t("finance.payments.openHint")}
    />
  );
}

export function FinanceDueListRow({
  row,
  today,
  day,
  fmt,
  onPress,
  accessibilityHint,
  leadingActions,
}: {
  row: DueRow;
  today: string;
  day: DayFormatter;
  fmt: Formatters;
  onPress: () => void;
  accessibilityHint: string;
  leadingActions?: readonly SwipeAction[];
}) {
  const { t } = useTranslation();
  const aging = dueAging(row.due_date, today);
  const visual = DUE_AGING_VISUAL[aging.bucket];
  const agingLabel =
    aging.bucket === "current" ? t("finance.dues.notYetDue") : t("finance.dues.daysOverdue", { count: aging.daysOverdue });
  const amount = fmt.money(row.balance_paise);
  const room = invoiceRoomBed(row, t);
  return (
    <ListRow
      title={row.students?.full_name ?? t("finance.unknownResident")}
      subtitle={[row.invoice_number, room].filter(Boolean).join(" · ")}
      meta={t("finance.invoices.dueOn", { date: day(row.due_date) })}
      leading={<IconWell icon={visual.icon} tone={visual.tone} size={40} shape="circle" />}
      trailing={
        <View className="items-end gap-1">
          <Text variant="headline" style={TABULAR}>
            {amount}
          </Text>
          <TonePill tone={visual.tone} icon={visual.icon} label={agingLabel} size="sm" />
        </View>
      }
      trailingAccessibilityLabel={`${t("finance.invoices.balanceA11y", { amount })}, ${agingLabel}`}
      onPress={onPress}
      accessibilityHint={accessibilityHint}
      leadingActions={leadingActions}
    />
  );
}

// ─── Toolbar + filters ───────────────────────────────────────────────────────

export function FinanceListToolbar({
  search,
  onSearchChange,
  placeholder,
  searchLabel,
  filterCount,
  onOpenFilters,
}: {
  search: string;
  onSearchChange: (next: string) => void;
  placeholder: string;
  searchLabel: string;
  /** null = no filters button. */
  filterCount: number | null;
  onOpenFilters?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <View className="flex-row items-center gap-2 px-4">
      <View className="min-w-0 flex-1">
        <StudentSearchField
          value={search}
          onChangeText={onSearchChange}
          placeholder={placeholder}
          accessibilityLabel={searchLabel}
          clearLabel={t("finance.clearSearch")}
        />
      </View>
      {filterCount !== null && onOpenFilters ? (
        <Button
          label={filterCount > 0 ? t("finance.filters.buttonCount", { count: filterCount }) : t("finance.filters.button")}
          icon={ListFilter}
          variant={filterCount > 0 ? "primary" : "secondary"}
          onPress={onOpenFilters}
          accessibilityHint={t("finance.filters.hint")}
        />
      ) : null}
    </View>
  );
}

export interface FilterGroup<V extends string> {
  key: string;
  label: string;
  value: V;
  options: ReadonlyArray<{ value: V; label: string; icon?: LucideIcon }>;
  onChange: (value: V) => void;
  isDisabled?: boolean;
  hint?: string;
}

/** Web FinanceFilterSheet: one radio chip group per filter, Reset + Show results. */
export function FinanceFilterSheet({
  isOpen,
  onOpenChange,
  title,
  groups,
  onReset,
  resultsLabel,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  // Each group keeps its own value type; the sheet only renders them.
  groups: ReadonlyArray<FilterGroup<string>>;
  onReset: () => void;
  resultsLabel: string;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={title}
      snapPoints={["75%"]}
      footer={
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button label={t("finance.filters.reset")} variant="secondary" isFullWidth onPress={onReset} />
          </View>
          <View className="flex-1">
            <Button label={resultsLabel} isFullWidth onPress={() => onOpenChange(false)} />
          </View>
        </View>
      }
    >
      <SheetScrollView contentContainerStyle={{ gap: 20, paddingBottom: 24 }}>
        {groups.map((g) => (
          <View key={g.key} className="gap-2">
            <Text variant="subhead" className="font-semibold" accessibilityRole="header">
              {g.label}
            </Text>
            <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={g.label}>
              {g.options.map((o) => (
                <ChoiceChip
                  key={o.value}
                  label={o.label}
                  icon={o.icon}
                  isSelected={g.value === o.value}
                  isDisabled={g.isDisabled}
                  onPress={() => g.onChange(o.value)}
                />
              ))}
            </View>
            {g.hint ? (
              <Text variant="footnote" color="muted">
                {g.hint}
              </Text>
            ) : null}
          </View>
        ))}
      </SheetScrollView>
    </Sheet>
  );
}

// ─── List states ─────────────────────────────────────────────────────────────

/** Empty-list body inside a card: skeleton → error (or web hand-off) → empty / no match. */
export function FinanceListEmpty({
  isLoading,
  error,
  onRetry,
  hasFilter,
  emptyIcon,
  emptyTitle,
  emptyBody,
  onOpenWeb,
  onClearFilters,
}: {
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  hasFilter: boolean;
  emptyIcon: LucideIcon;
  emptyTitle: string;
  emptyBody?: string;
  onOpenWeb: () => void;
  /** Resets the screen's search and filters to their defaults ("Clear filters" on a no-match list). */
  onClearFilters?: () => void;
}) {
  const { t } = useTranslation();
  let body: ReactNode;
  if (isLoading) body = <SkeletonRows rows={4} label={t("common.loading")} />;
  else if (error) body = <FinanceErrorState error={error} onRetry={onRetry} onOpenWeb={onOpenWeb} />;
  else if (hasFilter) {
    body = (
      <EmptyState
        icon={SearchX}
        title={t("finance.noMatch")}
        description={t("finance.noMatchBody")}
        action={onClearFilters ? { label: t("common.clearFilters"), onPress: onClearFilters } : undefined}
        isCompact
      />
    );
  } else body = <EmptyState icon={emptyIcon} title={emptyTitle} description={emptyBody} isCompact />;
  return (
    <View className="px-4">
      <Card padded={false}>{body}</Card>
    </View>
  );
}

/** A failed read: Retry, or "Continue on web" when the phone refused a very large read. */
export function FinanceErrorState({
  error,
  onRetry,
  onOpenWeb,
  title,
  where = "FinanceErrorState",
}: {
  error: unknown;
  onRetry: () => void;
  /** Only lists can hit the device row cap; without it a capped read offers Retry. */
  onOpenWeb?: () => void;
  title?: string;
  /** Sentry context: the screen the failure came from. */
  where?: string;
}) {
  const { t } = useTranslation();
  const tooMany = error instanceof TooManyRowsError && onOpenWeb !== undefined;
  // The raw message goes to Sentry; the screen shows localized copy only.
  useEffect(() => {
    if (!(error instanceof TooManyRowsError)) reportFinanceError(error, where);
  }, [error, where]);
  return (
    <EmptyState
      icon={CircleAlert}
      tone={tooMany ? "info" : "danger"}
      title={tooMany ? t("finance.tooMany") : (title ?? t("finance.loadError"))}
      description={tooMany ? t("finance.tooManyBody") : t(financeErrorKey(error))}
      action={
        tooMany && onOpenWeb
          ? { label: t("shell.continueOnWeb"), onPress: onOpenWeb }
          : { label: t("common.retry"), onPress: onRetry }
      }
      isCompact
    />
  );
}

/**
 * Footer of a paged list: spinner while loading more, or a retry banner.
 * TanStack v5 sets `isError` for a failed refetch too (rows kept), so the two
 * failures are told apart: a failed next page retries `fetchNextPage`, a
 * failed pull / background refresh retries `refetch`.
 */
export function FinanceListFooter({
  isFetchingNextPage,
  isFetchNextPageError,
  isRefetchError,
  hasRows,
  onRetryNextPage,
  onRetryRefresh,
}: {
  isFetchingNextPage: boolean;
  isFetchNextPageError: boolean;
  isRefetchError: boolean;
  hasRows: boolean;
  onRetryNextPage: () => void;
  onRetryRefresh: () => void;
}) {
  const { t } = useTranslation();
  if (isFetchingNextPage) {
    return (
      <View className="py-4" accessible accessibilityLabel={t("common.loading")}>
        <ActivityIndicator />
      </View>
    );
  }
  if (isFetchNextPageError && hasRows) {
    return (
      <View className="px-4 pt-3">
        <Banner tone="danger" description={t("finance.loadMoreError")} action={{ label: t("common.retry"), onPress: onRetryNextPage }} />
      </View>
    );
  }
  if (isRefetchError && hasRows) {
    return (
      <View className="px-4 pt-3">
        <Banner tone="warning" description={t("finance.refreshError")} action={{ label: t("common.retry"), onPress: onRetryRefresh }} />
      </View>
    );
  }
  return null;
}

/** "128 invoices" above a list (announced politely when it changes). */
export function FinanceListCount({ label }: { label: string }) {
  return (
    <Text variant="footnote" color="muted" className="px-5" accessibilityLiveRegion="polite">
      {label}
    </Text>
  );
}

/** Rows inside a Card with inset separators (short, non-virtualised lists on the home screen). */
export function CardRows<T>({ rows, render, keyOf }: { rows: readonly T[]; render: (row: T) => ReactNode; keyOf: (row: T) => string }) {
  return (
    <>
      {rows.map((r, i) => (
        <Fragment key={keyOf(r)}>
          {i > 0 ? <ListSeparator isInset /> : null}
          {render(r)}
        </Fragment>
      ))}
    </>
  );
}
