/**
 * Properties (`/admin/operations/properties`; web /admin/properties, phone
 * layout): every property of the tenant the admin can read.
 *
 * - Summary (web SummaryCards): properties, total beds, residents, overall
 *   occupancy.
 * - Status chips with counts (`?status=`: All, Active, Setup pending,
 *   Inactive, and Suspended only when one is), and the web sorts
 *   (`?sort=`: occupancy high → low (default), low → high, name, most beds)
 *   in a sheet.
 * - One card per property: name, place, status (colour + icon), the current
 *   property marker, occupancy % with the bed-status bar (the occupancy
 *   visual), beds · residents · blocks and vacant beds. Tapping a card makes
 *   it the active property (the provider drops the old property's cache) and
 *   opens its overview, as web's card opens /admin/properties/{slug}.
 * - "Add a property" hands off to web /admin/properties/new: the property
 *   wizard stays on web (V2-PLAN §9). A tenant with none gets web's
 *   "Add your first property" state.
 *
 * Skeleton, error with retry, filtered-empty with "Show all", pull to refresh.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  ArrowUpDown,
  BedDouble,
  Building2,
  Check,
  CircleAlert,
  Gauge,
  MapPin,
  Plus,
  SearchX,
  Star,
  Users,
} from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import {
  Button,
  Card,
  ChoiceChip,
  EmptyState,
  haptics,
  IconWell,
  ListRow,
  ListSeparator,
  Screen,
  Sheet,
  Skeleton,
  StatTile,
  Text,
  TonePill,
  useNotify,
} from "@/design";
import { useAdminProperty } from "@/features/shell/admin-property";
import { AdminFirstPropertyState } from "@/features/shell/AdminNoPropertyState";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { OccupancyBar } from "@/features/staff/reports/components/OccupancyBar";
import { useStaffNavigator } from "@/features/staff/staff-navigator";
import { useFormatters } from "@/lib/format";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { useCSSColor } from "@/theme/use-theme-colors";

import { placeOf } from "./model";
import {
  parsePropertySort,
  parsePropertyStatusFilter,
  PROPERTY_SORTS,
  PROPERTY_STATUS_FILTERS,
  sortProperties,
  statusCounts,
  usePropertiesOverview,
  type PropertySort,
  type PropertyStatusFilter,
  type PropertySummary,
} from "./properties";
import { propertyStatusKey, propertyStatusVisual } from "./status";

const NEW_PROPERTY_WEB_URL = `${WEB_APP_ORIGIN}/admin/properties/new`;

function statusFilterLabelKey(s: PropertyStatusFilter): string {
  return s === "ALL" ? "adminProperties.filter.ALL" : `propertyOverview.status.${s}`;
}

function PropertiesSkeleton() {
  const { t } = useTranslation();
  return (
    <View className="gap-3" accessible accessibilityLabel={t("common.loading")}>
      {[0, 1, 2].map((i) => (
        <Card key={i} className="gap-3">
          <View className="flex-row items-center gap-3">
            <Skeleton className="h-11 w-11 rounded-xl" />
            <View className="flex-1 gap-2">
              <Skeleton className="h-5 w-40 rounded-md" />
              <Skeleton className="h-4 w-24 rounded-md" />
            </View>
          </View>
          <Skeleton className="h-2 w-full rounded-full" />
          <Skeleton className="h-4 w-48 rounded-md" />
        </Card>
      ))}
    </View>
  );
}

function PropertyCard({
  property: p,
  isActive,
  onOpen,
}: {
  property: PropertySummary;
  isActive: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const muted = useCSSColor("mutedForeground");
  const visual = propertyStatusVisual(p.status);
  const statusLabel = t(propertyStatusKey(p.status));
  const place = placeOf(p.city, p.state);
  const facts = t("propertyOverview.hero.facts", {
    blocks: t("propertyOverview.hero.blocks", { count: p.blocks, value: fmt.count(p.blocks) }),
    beds: t("propertyOverview.hero.beds", { count: p.totalBeds, value: fmt.count(p.totalBeds) }),
    students: t("propertyOverview.hero.residents", { count: p.residents, value: fmt.count(p.residents) }),
  });
  const occupancy =
    p.totalBeds > 0 ? t("adminProperties.card.occupancy", { pct: p.occupancyPct }) : t("adminProperties.card.noBeds");
  const label = [
    p.name,
    isActive ? t("adminProperties.card.current") : null,
    statusLabel,
    place || null,
    occupancy,
    facts,
    p.totalBeds > 0 ? t("adminProperties.card.vacant", { count: p.vacantBeds, value: fmt.count(p.vacantBeds) }) : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <Card
      onPress={onOpen}
      haptic="selection"
      className="gap-3"
      accessibilityLabel={label}
      accessibilityHint={t("adminProperties.card.openHint")}
    >
      <View className="flex-row items-start gap-3">
        <IconWell icon={Building2} tone={isActive ? "brand" : "neutral"} size={44} />
        <View className="min-w-0 flex-1 gap-1">
          <Text variant="headline" numberOfLines={2}>
            {p.name}
          </Text>
          {place ? (
            <View className="flex-row items-center gap-1">
              <MapPin size={13} strokeWidth={2} color={muted} />
              <Text variant="footnote" color="muted" numberOfLines={1} className="min-w-0 flex-1">
                {place}
              </Text>
            </View>
          ) : null}
        </View>
        <View className="items-end gap-1">
          <TonePill tone={visual.tone} icon={visual.icon} label={statusLabel} size="sm" />
          {isActive ? <TonePill tone="brand" icon={Star} label={t("adminProperties.card.current")} size="sm" /> : null}
        </View>
      </View>
      <View className="gap-2">
        <View className="flex-row items-baseline justify-between gap-2">
          <Text variant="subhead" className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
            {occupancy}
          </Text>
          {p.totalBeds > 0 ? (
            <Text variant="footnote" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
              {t("adminProperties.card.vacant", { count: p.vacantBeds, value: fmt.count(p.vacantBeds) })}
            </Text>
          ) : null}
        </View>
        {p.totalBeds > 0 ? (
          <OccupancyBar
            isCompact
            fmt={fmt}
            counts={{
              total_beds: p.totalBeds,
              occupied_beds: p.occupiedBeds,
              vacant_beds: p.vacantBeds,
              maintenance_beds: p.maintenanceBeds,
              blocked_beds: p.blockedBeds,
              occupancy_pct: p.occupancyPct,
            }}
          />
        ) : null}
        <Text variant="footnote" color="muted">
          {facts}
        </Text>
      </View>
    </Card>
  );
}

export function PropertiesScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const notify = useNotify();
  const nav = useStaffNavigator();
  const fmt = useFormatters();
  const primary = useCSSColor("primary");
  const { workspace } = useShellWorkspace();
  const { active, select } = useAdminProperty();
  const params = useLocalSearchParams<{ status?: string; sort?: string }>();
  const statusFilter = parsePropertyStatusFilter(params.status);
  const sort = parsePropertySort(params.sort);
  const [isSortOpen, setSortOpen] = useState(false);
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  const q = usePropertiesOverview(workspace.tenantId);
  const all = q.data?.properties ?? [];
  const counts = statusCounts(all);
  const shown = sortProperties(statusFilter === "ALL" ? all : all.filter((p) => p.status === statusFilter), sort);
  const totals = q.data?.totals;

  const onRefresh = () => {
    setPullRefreshing(true);
    void q.refetch().finally(() => setPullRefreshing(false));
  };
  const setStatus = (next: PropertyStatusFilter) => router.setParams({ status: next === "ALL" ? undefined : next });
  const setSort = (next: PropertySort) => {
    haptics.selection();
    router.setParams({ sort: next === "occupancy-desc" ? undefined : next });
    setSortOpen(false);
  };
  const openProperty = (p: PropertySummary) => {
    if (p.id !== active?.id) select(p.id);
    nav.toPropertyOverview();
  };
  const addOnWeb = () => {
    void WebBrowser.openBrowserAsync(NEW_PROPERTY_WEB_URL).catch(() => notify.error(t("adminDashboard.webFailed")));
  };

  const body = q.isLoading ? (
    <PropertiesSkeleton />
  ) : q.isError && !q.data ? (
    <Card padded={false}>
      <EmptyState
        icon={CircleAlert}
        tone="danger"
        title={t("adminProperties.loadError")}
        action={{ label: t("common.retry"), onPress: () => void q.refetch() }}
        isCompact
      />
    </Card>
  ) : all.length === 0 ? (
    <Card padded={false}>
      <AdminFirstPropertyState isCompact />
    </Card>
  ) : shown.length === 0 ? (
    <Card padded={false}>
      <EmptyState
        icon={SearchX}
        title={t("adminProperties.emptyFiltered", { status: t(statusFilterLabelKey(statusFilter)) })}
        action={{ label: t("adminProperties.showAll"), onPress: () => setStatus("ALL") }}
        isCompact
      />
    </Card>
  ) : (
    <View className="gap-3">
      {shown.map((p) => (
        <PropertyCard key={p.id} property={p} isActive={p.id === active?.id} onOpen={() => openProperty(p)} />
      ))}
    </View>
  );

  return (
    <Screen refreshing={isPullRefreshing} onRefresh={onRefresh} bottomInset="safe" contentClassName="gap-4 pt-3">
      <View className="flex-row gap-3">
        <StatTile
          className="flex-1"
          icon={Building2}
          label={t("adminProperties.summary.properties")}
          value={totals ? fmt.count(totals.properties) : null}
          isLoading={q.isLoading}
        />
        <StatTile
          className="flex-1"
          icon={BedDouble}
          label={t("adminProperties.summary.beds")}
          value={totals ? fmt.count(totals.beds) : null}
          isLoading={q.isLoading}
        />
      </View>
      <View className="flex-row gap-3">
        <StatTile
          className="flex-1"
          icon={Users}
          label={t("adminProperties.summary.residents")}
          value={totals ? fmt.count(totals.residents) : null}
          isLoading={q.isLoading}
        />
        <StatTile
          className="flex-1"
          icon={Gauge}
          label={t("adminProperties.summary.occupancy")}
          value={totals ? `${totals.occupancyPct}%` : null}
          caption={t("adminProperties.summary.occupancyCaption")}
          isLoading={q.isLoading}
        />
      </View>

      {all.length > 0 ? (
        <View className="gap-2">
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2"
            accessibilityRole="radiogroup"
            accessibilityLabel={t("adminProperties.filter.label")}
          >
            {PROPERTY_STATUS_FILTERS.filter((s) => s !== "SUSPENDED" || counts.SUSPENDED > 0).map((s) => (
              <ChoiceChip
                key={s}
                label={t("adminProperties.filter.chip", { label: t(statusFilterLabelKey(s)), count: counts[s] })}
                isSelected={statusFilter === s}
                onPress={() => setStatus(s)}
              />
            ))}
          </ScrollView>
          <View className="flex-row items-center justify-between gap-2">
            <Text variant="footnote" color="muted" className="min-w-0 flex-1" accessibilityLiveRegion="polite">
              {t("adminProperties.showing", { count: shown.length })}
            </Text>
            <Button
              label={t(`adminProperties.sort.${sort}`)}
              icon={ArrowUpDown}
              variant="ghost"
              size="sm"
              accessibilityLabel={t("adminProperties.sort.a11y", { sort: t(`adminProperties.sort.${sort}`) })}
              onPress={() => setSortOpen(true)}
            />
          </View>
        </View>
      ) : null}

      {body}

      {all.length > 0 ? (
        <View className="gap-2">
          <Button
            label={t("adminProperties.add")}
            icon={Plus}
            variant="secondary"
            isFullWidth
            accessibilityHint={t("staff.webModules.hint")}
            onPress={addOnWeb}
          />
          <Text variant="footnote" color="muted" className="px-1">
            {t("adminProperties.addHint")}
          </Text>
        </View>
      ) : null}

      <Sheet isOpen={isSortOpen} onOpenChange={setSortOpen} title={t("adminProperties.sort.title")}>
        <Card padded={false}>
          {PROPERTY_SORTS.map((s, i) => (
            <View key={s}>
              {i > 0 ? <ListSeparator /> : null}
              <ListRow
                title={t(`adminProperties.sort.${s}`)}
                hasChevron={false}
                trailing={s === sort ? <Check size={20} color={primary} strokeWidth={2.4} /> : undefined}
                accessibilityLabel={
                  s === sort
                    ? t("adminProperties.sort.selected", { label: t(`adminProperties.sort.${s}`) })
                    : t(`adminProperties.sort.${s}`)
                }
                onPress={() => setSort(s)}
              />
            </View>
          ))}
        </Card>
      </Sheet>
    </Screen>
  );
}
