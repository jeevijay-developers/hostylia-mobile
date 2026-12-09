/**
 * Fee templates, read-only (web /accountant/fee-plans and /admin/finance
 * fee templates without the form; V2-PLAN §4 "Fee plans (read)", §9:
 * creating, editing and deleting stay on the web).
 *
 * Role-agnostic: scope, permissions (`canViewFeePlans` = fee_plans_view) and
 * the web page come from the enclosing FinanceProvider. Search (name or
 * code), status and sort as on web phones (filters in a sheet); each card
 * shows the status (colour + icon + text), the active components with their
 * total, frequency, start date, due day and grace days (web card fields;
 * the late-fee setting is not shown on web either).
 * Amounts are integer paise formatted as INR.
 */
import { CalendarRange, ExternalLink, Layers, Lock, Tag } from "lucide-react-native";
import { FlashList } from "@shopify/flash-list";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Banner,
  Card,
  EmptyState,
  IconWell,
  KeyValueRow,
  Screen,
  ScreenRefreshControl,
  ScreenView,
  SkeletonCard,
  Text,
  TonePill,
  useScreenListProps,
} from "@/design";
import { useFeeDates } from "@/features/fees/components";
import { useStaffToday } from "@/features/staff/shared/today";
import { useFormatters, type Formatters } from "@/lib/format";

import { FinanceErrorState, FinanceFilterSheet, FinanceListToolbar, type FilterGroup } from "../components/FinanceBits";
import { useOpenFinanceWeb } from "../components/FinancePagedList";
import { useFinance } from "../context";
import {
  activeComponents,
  BILLING_FREQUENCIES,
  COMPONENT_TYPES,
  FEE_PLAN_SORTS,
  FEE_PLAN_STATUS_FILTERS,
  feePlanStatusVisual,
  filterFeePlans,
  humaniseEnum,
  planTotal,
  useFeePlans,
  type FeePlanRow,
  type FeePlanSort,
  type FeePlanStatusFilter,
} from "../fee-plans";
import { FinanceNoProperty } from "./FinanceNoProperty";

export function FeePlansScreen() {
  const { t } = useTranslation();
  const { scope, permissions } = useFinance();
  if (!scope.propertyId) return <FinanceNoProperty />;
  if (!permissions.canViewFeePlans) {
    return (
      <Screen bottomInset="tabs">
        <EmptyState icon={Lock} title={t("finance.feePlans.noAccess")} description={t("finance.feePlans.noAccessBody")} />
      </Screen>
    );
  }
  return <FeePlans key={scope.propertyId} propertyId={scope.propertyId} />;
}

function frequencyLabel(t: (key: string, opts?: Record<string, unknown>) => string, value: string): string {
  return (BILLING_FREQUENCIES as readonly string[]).includes(value)
    ? t(`finance.feePlans.frequency.${value}`)
    : humaniseEnum(value);
}

function componentLabel(t: (key: string, opts?: Record<string, unknown>) => string, value: string): string {
  return (COMPONENT_TYPES as readonly string[]).includes(value) ? t(`finance.feePlans.component.${value}`) : humaniseEnum(value);
}

function FeePlans({ propertyId }: { propertyId: string }) {
  const { t } = useTranslation();
  const { scope, web } = useFinance();
  const openWeb = useOpenFinanceWeb();
  const plansQ = useFeePlans(scope);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<FeePlanStatusFilter>("ALL");
  const [sort, setSort] = useState<FeePlanSort>("newest");
  const [isFiltersOpen, setFiltersOpen] = useState(false);
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  const listProps = useScreenListProps();
  // Computed once here, not per card: up to FEE_PLAN_LIMIT plans render in a virtualised list.
  const day = useStaffToday(propertyId);
  const fmt = useFormatters(day.tz);
  // effective_from / _until are calendar dates: formatted on UTC so they never shift a day.
  const cal = useFeeDates("UTC");

  const rows = useMemo(() => plansQ.data ?? [], [plansQ.data]);
  const filtered = useMemo(() => filterFeePlans(rows, { search, status, sort }), [rows, search, status, sort]);
  const filterCount = (status === "ALL" ? 0 : 1) + (sort === "newest" ? 0 : 1);
  const hasFilter = search.trim().length > 0 || filterCount > 0;

  const groups: Array<FilterGroup<string>> = [
    {
      key: "status",
      label: t("finance.feePlans.filterStatus"),
      value: status,
      options: FEE_PLAN_STATUS_FILTERS.map((s) => ({
        value: s,
        label: s === "ALL" ? t("finance.feePlans.allStatuses") : t(`finance.feePlans.status.${s}`),
        icon: s === "ALL" ? undefined : feePlanStatusVisual(s).icon,
      })),
      onChange: (v) => setStatus(FEE_PLAN_STATUS_FILTERS.find((s) => s === v) ?? "ALL"),
    },
    {
      key: "sort",
      label: t("finance.feePlans.filterSort"),
      value: sort,
      options: FEE_PLAN_SORTS.map((s) => ({ value: s, label: t(`finance.feePlans.sort.${s}`) })),
      onChange: (v) => setSort(FEE_PLAN_SORTS.find((s) => s === v) ?? "newest"),
    },
  ];

  let body: ReactNode = null;
  if (plansQ.isLoading) {
    body = (
      <View className="gap-3" accessible accessibilityLabel={t("common.loading")}>
        <SkeletonCard lines={5} />
        <SkeletonCard lines={5} />
      </View>
    );
  } else if (plansQ.isError) {
    body = (
      <Card padded={false}>
        <FinanceErrorState
          error={plansQ.error}
          title={t("finance.feePlans.loadError")}
          onRetry={() => void plansQ.refetch()}
          onOpenWeb={() => openWeb(web.feePlans)}
        />
      </Card>
    );
  } else if (filtered.length === 0) {
    body = (
      <Card padded={false}>
        {hasFilter ? (
          <EmptyState icon={Layers} title={t("finance.noMatch")} description={t("finance.feePlans.noMatchBody")} isCompact />
        ) : (
          <EmptyState icon={Layers} title={t("finance.feePlans.empty")} description={t("finance.feePlans.emptyBody")} isCompact />
        )}
      </Card>
    );
  } else {
    body = (
      <Text variant="footnote" color="muted" className="px-1" accessibilityLiveRegion="polite">
        {t("finance.feePlans.count", { count: filtered.length })}
      </Text>
    );
  }
  const listRows = plansQ.isLoading || plansQ.isError ? [] : filtered;

  return (
    <>
      <ScreenView>
        {/* Fixed above the virtualised list (as FinancePagedList), so typing never re-lays out the toolbar. */}
        <View className="pb-2 pt-3">
          <FinanceListToolbar
            search={search}
            onSearchChange={setSearch}
            placeholder={t("finance.feePlans.searchPlaceholder")}
            searchLabel={t("finance.feePlans.searchLabel")}
            filterCount={filterCount}
            onOpenFilters={() => setFiltersOpen(true)}
          />
        </View>
        <FlashList
          {...listProps}
          keyboardDismissMode="on-drag"
          data={listRows}
          keyExtractor={(plan) => plan.id}
          renderItem={({ item }) => (
            <View className="px-4 pb-3">
              <FeePlanCard plan={item} fmt={fmt} cal={cal} />
            </View>
          )}
          ListHeaderComponent={
            <View className="gap-4 px-4 pb-3">
              <Banner
                tone="neutral"
                icon={ExternalLink}
                description={t("finance.feePlans.readOnly")}
                action={{ label: t("shell.continueOnWeb"), onPress: () => openWeb(web.feePlans) }}
              />
              {body}
            </View>
          }
          refreshControl={
            <ScreenRefreshControl
              refreshing={isPullRefreshing}
              onRefresh={() => {
                setPullRefreshing(true);
                void plansQ.refetch().finally(() => setPullRefreshing(false));
              }}
            />
          }
        />
      </ScreenView>
      <FinanceFilterSheet
        isOpen={isFiltersOpen}
        onOpenChange={setFiltersOpen}
        title={t("finance.feePlans.filtersTitle")}
        groups={groups}
        onReset={() => {
          setStatus("ALL");
          setSort("newest");
        }}
        resultsLabel={t("finance.filters.showCount", { count: filtered.length })}
      />
    </>
  );
}

function FeePlanCard({ plan, fmt, cal }: { plan: FeePlanRow; fmt: Formatters; cal: ReturnType<typeof useFeeDates> }) {
  const { t } = useTranslation();
  const comps = activeComponents(plan);
  const total = planTotal(plan);
  const visual = feePlanStatusVisual(plan.status);
  const statusLabel = t(`finance.feePlans.status.${plan.status}`, { defaultValue: humaniseEnum(plan.status) });

  return (
    <Card className="gap-3">
      <View className="flex-row items-start gap-3">
        <IconWell icon={Tag} tone="brand" size={40} />
        <View className="min-w-0 flex-1">
          <Text variant="headline" numberOfLines={2} accessibilityRole="header">
            {plan.name}
          </Text>
          <Text variant="footnote" color="muted" numberOfLines={1}>
            {plan.code}
          </Text>
        </View>
        <TonePill tone={visual.tone} icon={visual.icon} label={statusLabel} size="sm" />
      </View>

      <View className="rounded-xl bg-surface-secondary px-3 py-1">
        {comps.length === 0 ? (
          <Text variant="subhead" color="muted" className="py-2">
            {t("finance.feePlans.noComponents")}
          </Text>
        ) : (
          <>
            {comps.map((c, i) => (
              <KeyValueRow
                key={c.id}
                label={c.name}
                value={fmt.money(c.amount_paise)}
                hasDivider={i > 0}
                density="compact"
                trailing={
                  <Text variant="caption1" color="muted">
                    {[
                      componentLabel(t, c.component_type),
                      c.is_refundable ? t("finance.feePlans.refundable") : null,
                      c.is_taxable ? t("finance.feePlans.taxable", { pct: c.tax_rate_basis_points / 100 }) : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                }
              />
            ))}
            <KeyValueRow label={t("finance.feePlans.total")} value={fmt.money(total)} hasDivider isStrong density="compact" />
          </>
        )}
      </View>

      <View>
        <KeyValueRow icon={CalendarRange} label={t("finance.feePlans.frequencyLabel")} value={frequencyLabel(t, plan.billing_frequency)} />
        <KeyValueRow
          label={t("finance.feePlans.startsFrom")}
          value={plan.effective_until ? t("finance.feePlans.range", { from: cal.day(plan.effective_from), to: cal.day(plan.effective_until) }) : cal.day(plan.effective_from)}
          hasDivider
        />
        <KeyValueRow label={t("finance.feePlans.dueDay")} value={String(plan.due_day)} hasDivider />
        <KeyValueRow label={t("finance.feePlans.grace")} value={t("finance.feePlans.graceDays", { count: plan.grace_period_days })} hasDivider />
      </View>
    </Card>
  );
}
