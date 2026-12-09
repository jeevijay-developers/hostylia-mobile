/**
 * Staff Complaints (web /warden/complaints, /admin/complaints: the shared
 * ComplaintsWorkspace in its warden phone layout), for the property in
 * scope:
 *
 * - KPI tiles (web ComplaintPhoneKpis): open, in progress, resolved this week
 *   (Monday on the property clock), SLA breached. A failed count shows "—"
 *   with retry, never a made-up 0. Tapping a tile applies that view.
 * - Search (number, title, student, room) + one Filter sheet (sort, show,
 *   priority, category, block, "mine & unassigned" for a warden), and the
 *   status chips with their live counts (fn_complaint_tab_counts, following
 *   every filter except the chip itself).
 * - The list, filtered / searched / sorted / paged in the database
 *   (FlashList, 20 a page), with SLA pills; swipe to Start working / Resolve
 *   where the caller may (block scope), tap to open the complaint.
 * - Deep links: `?status=PENDING|OPEN` (not resolved yet), a status chip
 *   value, `?complaintId=` (notifications, Brief) opens that complaint once.
 * - Hostel Admin triage (V3): a card with the Unassigned, SLA overdue and
 *   Urgent & high queues and their counts; a queue filters the list (also
 *   in the Filters sheet). While a triage view is on, the status chip counts
 *   come from exact head counts (fn_complaint_tab_counts has no assignee /
 *   overdue filter). With B22 deployed, every row still being worked on
 *   swipes to Assign / Reassign warden (there is no Edit: a raised complaint
 *   is read-only, CMP1) and each row names its assignee.
 * - Export (web canExport: admin, or a warden with `complaints`): every
 *   complaint matching the current filters as CSV, through the share sheet.
 * - Live: the shell's realtime channel refreshes every complaint read;
 *   pull to refresh; skeleton / empty / error states.
 *
 * Role-agnostic module: the route wrapper passes the StaffScope (warden
 * permission bag or admin all-true, plus the active property). Mounted in the
 * admin Operations hub, the deep-link params are renamed (`paramKeys`) so
 * they never collide with another segment's `?status=`.
 */
import { FlashList } from "@shopify/flash-list";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import {
  CircleAlert,
  CircleCheck,
  Download,
  MessageSquareWarning,
  SearchX,
  SlidersHorizontal,
  Siren,
  TriangleAlert,
  Wrench,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, ScrollView, View } from "react-native";

import {
  Button,
  Card,
  ChoiceChip,
  cx,
  EmptyState,
  ListSeparator,
  ScreenRefreshControl,
  ScreenView,
  SkeletonListRow,
  StatTile,
  Text,
  useNotify,
  useScreenListProps,
} from "@/design";
import { CsvShareError } from "@/lib/csv";
import { useWorkspace } from "@/features/auth/use-workspace";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useNow } from "@/hooks/use-now";
import { useOpenWebPage } from "@/hooks/use-open-web-page";
import { useFormatters } from "@/lib/format";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import { useStaffRealtime } from "../shared/live";
import { useStaffToday } from "../shared/today";
import { useStaffNavigator } from "../staff-navigator";
import type { StaffModuleProps } from "../staff-scope";
import { StudentSearchField } from "../students/components/StudentSearchField";
import { StaffComplaintRowView } from "./components/ComplaintBits";
import { ComplaintAssignSheet } from "./components/ComplaintAssignSheet";
import { ComplaintFiltersSheet } from "./components/ComplaintFiltersSheet";
import { activeTriageQueue, ComplaintTriageCard, filtersForQueue } from "./components/ComplaintTriageCard";
import { ComplaintStatusSheet, type StatusSheetRequest } from "./components/ComplaintStatusSheet";
import { exportComplaintsCsv } from "./export";
import {
  activeFilterCount,
  countFilters,
  DEFAULT_FILTERS,
  filtersFromStatusParam,
  isUuid,
  NO_COUNT_FILTERS,
  staffComplaintsPermissions,
  STATUS_FILTER_ICONS,
  STATUS_FILTERS,
  statusFilterCount,
  wardenDisplayName,
  weekStartIso,
  type ComplaintFilters,
  type StaffComplaintRow,
} from "./model";
import {
  useAssignableWardens,
  useCanOverrideReopen,
  useComplaintBlocks,
  useComplaintGroupHeadCounts,
  useComplaintTabCounts,
  useComplaintTriageCounts,
  useStaffComplaintCategories,
  useStaffComplaintsList,
  type ComplaintsReadError,
} from "./queries";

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

/** One row of a grouped list rendered by FlashList (rounded first / last cell). */
function GroupedCell({ index, count, children }: { index: number; count: number; children: ReactNode }) {
  return (
    <View
      className={cx(
        "mx-4 overflow-hidden bg-card",
        index === 0 && "rounded-t-2xl",
        index === count - 1 && "rounded-b-2xl",
      )}
    >
      {index > 0 ? <ListSeparator isInset /> : null}
      {children}
    </View>
  );
}

function readErrorKey(e: unknown, fallback: string): string {
  return e && typeof e === "object" && "key" in e && typeof (e as ComplaintsReadError).key === "string"
    ? (e as ComplaintsReadError).key
    : fallback;
}

/** URL param names the screen reads (and clears) for its deep links. */
export interface ComplaintsParamKeys {
  status: string;
  complaintId: string;
}

const DEFAULT_PARAM_KEYS: ComplaintsParamKeys = { status: "status", complaintId: "complaintId" };

function paramOf(params: Record<string, string | string[] | undefined>, key: string): string | undefined {
  const v = params[key];
  return typeof v === "string" ? v : undefined;
}

export function ComplaintsScreen({
  role,
  tenantId,
  propertyId,
  blockId,
  permissions,
  paramKeys = DEFAULT_PARAM_KEYS,
}: StaffModuleProps & { paramKeys?: ComplaintsParamKeys }) {
  const { t } = useTranslation();
  const openWebPage = useOpenWebPage();
  const router = useRouter();
  const nav = useStaffNavigator();
  const listProps = useScreenListProps();
  const { userId } = useWorkspace();
  const params = useLocalSearchParams();
  const perms = useMemo(() => staffComplaintsPermissions(role, permissions.can, blockId), [role, permissions, blockId]);
  const scope = { tenantId, propertyId };
  const day = useStaffToday(propertyId);
  const fmt = useFormatters(day.tz);
  const now = useNow(60_000);
  useStaffRealtime(propertyId);

  const statusKey = paramKeys.status;
  const complaintKey = paramKeys.complaintId;
  const statusParam = paramOf(params, statusKey);
  const [filters, setFilters] = useState<ComplaintFilters>(() => ({
    ...DEFAULT_FILTERS,
    ...filtersFromStatusParam(statusParam),
  }));
  // Every `?status=` deep link (Brief, dashboard) applies its view once, then
  // the param is dropped so the same link works again later.
  useEffect(() => {
    if (!statusParam) return;
    setFilters((f) => ({ ...f, ...filtersFromStatusParam(statusParam) }));
    router.setParams({ [statusKey]: undefined });
  }, [statusParam, statusKey, router]);

  // `?complaintId=` (notification, Brief): open that complaint once, then drop the param.
  const complaintParam = paramOf(params, complaintKey);
  const openedParam = useRef<string | null>(null);
  useEffect(() => {
    if (!complaintParam) {
      openedParam.current = null;
      return;
    }
    if (openedParam.current === complaintParam) return;
    openedParam.current = complaintParam;
    router.setParams({ [complaintKey]: undefined });
    if (isUuid(complaintParam)) nav.toComplaintDetail(complaintParam);
  }, [complaintParam, complaintKey, nav, router]);

  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 300);
  const [isFiltersOpen, setFiltersOpen] = useState(false);
  const [statusRequest, setStatusRequest] = useState<StatusSheetRequest | null>(null);
  const [assignRow, setAssignRow] = useState<StaffComplaintRow | null>(null);
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  const [isExporting, setExporting] = useState(false);
  const notify = useNotify();

  const mineFor = perms.canFilterMine && filters.mineOnly ? userId : null;
  const resolvedSince = useMemo(() => weekStartIso(day.tz, new Date(now)), [day.tz, now]);
  const kpisQ = useComplaintTabCounts(scope, NO_COUNT_FILTERS, resolvedSince, day.isReady);
  const isTriageView = filters.triage !== "NONE";
  const rpcChipCountsQ = useComplaintTabCounts(
    scope,
    countFilters(filters, q, userId),
    resolvedSince,
    day.isReady && !isTriageView,
  );
  const headChipCountsQ = useComplaintGroupHeadCounts(scope, filters, q, isTriageView);
  const chipCountsQ = isTriageView ? headChipCountsQ : rpcChipCountsQ;
  const triageQ = useComplaintTriageCounts(scope, perms.canTriage);
  // Assign / names (admin): B22 decides whether assigning happens here or on web.
  const b22 = useBackendCapability("B22");
  const canAssignHere = perms.canAssign && b22.status === "available";
  const wardensQ = useAssignableWardens(scope, perms.canAssign);
  const wardenList = wardensQ.data;
  const assigneeLabel = useCallback(
    (assignedTo: string | null): string | undefined => {
      if (!perms.canAssign) return undefined;
      if (!assignedTo) return t("staffComplaints.detail.unassigned");
      const w = wardenList?.find((x) => x.userId === assignedTo);
      if (assignedTo === userId) return t("staffComplaints.wardens.you");
      return w ? wardenDisplayName(w, wardenList ?? [], userId, t) : t("staffComplaints.detail.assignedStaff");
    },
    [perms.canAssign, wardenList, userId, t],
  );
  const list = useStaffComplaintsList(scope, filters, q, mineFor);
  const categoriesQ = useStaffComplaintCategories(scope);
  const blocksQ = useComplaintBlocks(scope);
  const overrideQ = useCanOverrideReopen(
    scope,
    tenantId && propertyId ? { tenant_id: tenantId, property_id: propertyId, status: "RESOLVED" } : null,
    perms.canReopenOverride,
  );

  // Coming back from a complaint shows its new status / messages count without a pull.
  const listRef = useRef(list);
  listRef.current = list;
  useFocusEffect(
    useCallback(() => {
      if (listRef.current.isStale) void listRef.current.refetch();
    }, []),
  );

  if (!propertyId) return <StaffNoProperty />;

  const rows = list.data?.pages.flatMap((p) => p.rows) ?? [];
  const total = list.data?.pages[0]?.total ?? 0;
  const filterCount = activeFilterCount(filters);
  const isFiltered = q.length > 0 || filterCount > 0 || filters.status !== "ALL";
  const kpis = kpisQ.data;

  const openComplaint = (row: StaffComplaintRow) => nav.toComplaintDetail(row.id);
  const openWeb = (complaintIdForWeb?: string) =>
    openWebPage(
      complaintIdForWeb
        ? `${WEB_APP_ORIGIN}/admin/complaints?complaintId=${encodeURIComponent(complaintIdForWeb)}`
        : `${WEB_APP_ORIGIN}/admin/staff`,
      () => void list.refetch(),
    );
  const triageActive = activeTriageQueue(filters);

  const exportCsv = async () => {
    if (isExporting) return;
    setExporting(true);
    try {
      const res = await exportComplaintsCsv({
        propertyId,
        filters,
        q,
        mineFor,
        userId,
        perms,
        fmt,
        today: day.today,
        t,
      });
      if (res.kind === "empty") notify.info(t("staffComplaints.export.empty"));
      else notify.success(t("staffComplaints.export.done", { count: res.count }));
    } catch (e) {
      notify.error(
        t("staffComplaints.export.failed"),
        e instanceof CsvShareError && e.reason === "unavailable" ? t("staffComplaints.export.unavailable") : undefined,
      );
    } finally {
      setExporting(false);
    }
  };

  const kpiTile = (opts: {
    key: string;
    icon: typeof TriangleAlert;
    tone: "warning" | "info" | "success" | "danger";
    label: string;
    value: number | undefined;
    apply: Partial<ComplaintFilters>;
  }) => (
    <StatTile
      key={opts.key}
      className="flex-1"
      icon={opts.icon}
      tone={opts.tone}
      label={opts.label}
      value={kpisQ.isError ? "—" : opts.value === undefined ? null : fmt.count(opts.value)}
      isLoading={kpisQ.isLoading}
      caption={kpisQ.isError ? t("staffComplaints.kpi.retry") : undefined}
      onPress={() => {
        if (kpisQ.isError) {
          void kpisQ.refetch();
          return;
        }
        setFilters((f) => ({ ...f, ...opts.apply }));
      }}
      accessibilityHint={kpisQ.isError ? t("staffComplaints.kpi.retryHint") : t("staffComplaints.kpi.hint")}
    />
  );

  const header = (
    <View className="gap-3 px-4 pb-3">
      <View className="flex-row gap-3">
        {kpiTile({
          key: "open",
          icon: TriangleAlert,
          tone: "warning",
          label: t("staffComplaints.kpi.open"),
          value: kpis?.unresolved,
          apply: { status: "ALL", scope: "UNRESOLVED" },
        })}
        {kpiTile({
          key: "progress",
          icon: Wrench,
          tone: "info",
          label: t("staffComplaints.kpi.inProgress"),
          value: kpis?.inProgress,
          apply: { status: "IN_PROGRESS", scope: "ALL" },
        })}
      </View>
      <View className="flex-row gap-3">
        {kpiTile({
          key: "resolved",
          icon: CircleCheck,
          tone: "success",
          label: t("staffComplaints.kpi.resolvedWeek"),
          value: kpis?.resolvedThisWeek,
          apply: { status: "RESOLVED", scope: "ALL" },
        })}
        {kpiTile({
          key: "sla",
          icon: Siren,
          tone: "danger",
          label: t("staffComplaints.kpi.slaBreached"),
          value: kpis?.slaBreached,
          apply: { status: "ALL", scope: "UNRESOLVED", sort: "sla-asc" },
        })}
      </View>
      {perms.canTriage ? (
        <ComplaintTriageCard
          counts={triageQ.data}
          isLoading={triageQ.isLoading}
          isError={triageQ.isError}
          onRetry={() => void triageQ.refetch()}
          active={triageActive}
          onSelect={(queue) => setFilters((f) => filtersForQueue(f, queue))}
          fmt={fmt}
        />
      ) : null}
      {!list.isLoading && rows.length > 0 ? (
        <View className="flex-row items-center gap-2">
          <Text variant="footnote" color="muted" className="min-w-0 flex-1 px-1" accessibilityLiveRegion="polite">
            {t("staffComplaints.list.count", { count: total })}
          </Text>
          {perms.canExport ? (
            <Button
              label={t("staffComplaints.export.button")}
              icon={Download}
              variant="ghost"
              size="sm"
              isLoading={isExporting}
              accessibilityHint={t("staffComplaints.export.hint")}
              onPress={() => void exportCsv()}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );

  const toolbar = (
    <View className="gap-3 px-4 pb-2 pt-3">
      <View className="flex-row items-center gap-2">
        <View className="flex-1">
          <StudentSearchField
            value={search}
            onChangeText={setSearch}
            placeholder={t("staffComplaints.list.searchPlaceholder")}
            accessibilityLabel={t("staffComplaints.list.searchLabel")}
            clearLabel={t("common.clear")}
          />
        </View>
        <Button
          label={filterCount > 0 ? t("staffComplaints.filters.buttonCount", { count: filterCount }) : t("staffComplaints.filters.button")}
          icon={SlidersHorizontal}
          variant={filterCount > 0 ? "secondary" : "outline"}
          size="md"
          haptic="selection"
          onPress={() => setFiltersOpen(true)}
          accessibilityHint={t("staffComplaints.filters.buttonHint")}
        />
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2"
        accessibilityRole="radiogroup"
        accessibilityLabel={t("staffComplaints.list.statusLabel")}
      >
        {STATUS_FILTERS.map((s) => {
          const label = t(`staffComplaints.chips.${s}`);
          const n = chipCountsQ.data ? statusFilterCount(chipCountsQ.data, s) : null;
          return (
            <ChoiceChip
              key={s}
              label={n === null ? label : t("staffComplaints.chips.withCount", { label, count: n })}
              icon={STATUS_FILTER_ICONS[s]}
              isSelected={filters.status === s}
              onPress={() => setFilters((f) => ({ ...f, status: s }))}
            />
          );
        })}
      </ScrollView>
    </View>
  );

  const isEmptyish = list.isLoading || (list.isError && rows.length === 0);

  return (
    <ScreenView>
      {toolbar}
      <FlashList
        {...listProps}
        data={isEmptyish ? [] : rows}
        keyExtractor={(r) => r.id}
        keyboardDismissMode="on-drag"
        extraData={`${now}-${perms.canChangeStatus}-${overrideQ.data === true}-${canAssignHere}-${wardensQ.dataUpdatedAt}`}
        renderItem={({ item, index }) => (
          <GroupedCell index={index} count={rows.length}>
            <StaffComplaintRowView
              row={item}
              permissions={perms}
              canOverrideReopen={overrideQ.data === true}
              fmt={fmt}
              now={now}
              onOpen={openComplaint}
              onMove={(row, target) => setStatusRequest({ complaint: row, target })}
              onAssign={canAssignHere ? setAssignRow : undefined}
              assigneeLabel={assigneeLabel(item.assigned_to)}
            />
          </GroupedCell>
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <View className="px-4">
            <Card padded={false}>
              {list.isLoading ? (
                <SkeletonRows rows={6} />
              ) : list.isError ? (
                <EmptyState
                  icon={CircleAlert}
                  tone="danger"
                  title={t(readErrorKey(list.error, "staffComplaints.errors.loadList"))}
                  action={{ label: t("common.retry"), onPress: () => void list.refetch() }}
                  isCompact
                />
              ) : (
                <EmptyState
                  icon={isFiltered ? SearchX : MessageSquareWarning}
                  title={isFiltered ? t("staffComplaints.list.noMatches") : t("staffComplaints.list.empty")}
                  description={isFiltered ? t("staffComplaints.list.noMatchesBody") : t("staffComplaints.list.emptyBody")}
                  action={
                    isFiltered && (filterCount > 0 || filters.status !== "ALL")
                      ? {
                          label: t("staffComplaints.filters.clear"),
                          onPress: () => setFilters(DEFAULT_FILTERS),
                        }
                      : undefined
                  }
                  isCompact
                />
              )}
            </Card>
          </View>
        }
        ListFooterComponent={
          list.isFetchingNextPage ? (
            <View className="py-4">
              <ActivityIndicator />
            </View>
          ) : null
        }
        onEndReached={() => {
          if (list.hasNextPage && !list.isFetchingNextPage) void list.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        refreshControl={
          <ScreenRefreshControl
            refreshing={isPullRefreshing}
            onRefresh={() => {
              setPullRefreshing(true);
              void Promise.all([
                list.refetch(),
                kpisQ.refetch(),
                chipCountsQ.refetch(),
                categoriesQ.refetch(),
                ...(perms.canTriage ? [triageQ.refetch(), wardensQ.refetch()] : []),
              ]).finally(
                () => setPullRefreshing(false),
              );
            }}
          />
        }
      />
      <ComplaintFiltersSheet
        isOpen={isFiltersOpen}
        onOpenChange={setFiltersOpen}
        filters={filters}
        onApply={setFilters}
        categories={categoriesQ.data ?? []}
        isCategoriesError={categoriesQ.isError}
        blocks={blocksQ.data ?? []}
        canFilterMine={perms.canFilterMine}
        canTriage={perms.canTriage}
      />
      <ComplaintStatusSheet request={statusRequest} role={role} onClose={() => setStatusRequest(null)} />
      {perms.canAssign ? (
        <ComplaintAssignSheet
          complaint={assignRow}
          wardens={wardensQ}
          selfId={userId}
          onClose={() => setAssignRow(null)}
          onOpenWeb={() => {
            const id = assignRow?.id;
            setAssignRow(null);
            openWeb(id);
          }}
        />
      ) : null}
    </ScreenView>
  );
}
