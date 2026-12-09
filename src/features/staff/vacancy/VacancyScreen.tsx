/**
 * Vacancy (web Rooms & Beds board; V13 gate `rooms_beds_view`): occupancy
 * totals + the occupancy bar, then either the vacant beds or every room with
 * its state, filtered by block and room number in the database and paged as
 * it scrolls. With `rooms_beds_edit` (admin always) a bed's status can be
 * changed (web BedStatusDialog: tap a vacant bed, or a room then its bed).
 * Creating rooms / beds and allocating a bed stay on web.
 */
import { FlashList } from "@shopify/flash-list";
import { Bed, BedDouble, BedSingle, CircleAlert, Percent, SearchX, Wrench } from "lucide-react-native";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import {
  Card,
  ChoiceChip,
  EmptyState,
  IconWell,
  ListRow,
  ScreenRefreshControl,
  ScreenView,
  SegmentedControl,
  StatTile,
  Text,
  TonePill,
  useScreenListProps,
} from "@/design";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useFormatters } from "@/lib/format";
import { useCSSColor } from "@/theme/use-theme-colors";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import { OccupancyBar } from "../reports/components/OccupancyBar";
import { propertyOccupancyTotal } from "../reports/model";
import { reportErrorKey, useOccupancyReport } from "../reports/queries";
import { useStaffBlocks } from "../roster/queries";
import { useStaffToday } from "../shared/today";
import { GroupedCell, SkeletonRows } from "../shared/GroupedCell";
import { useStaffNavigator } from "../staff-navigator";
import type { StaffModuleProps } from "../staff-scope";
import { StudentSearchField } from "../students/components/StudentSearchField";
import { BedStatusSheet, type BedSheetTarget } from "./components/BedStatusSheet";
import {
  canManageBedStatus,
  isRoomType,
  roomSearchTerm,
  roomState,
  type VacancyRoom,
  type VacancyView,
  type VacantBed,
} from "./model";
import { useVacancyRooms, useVacantBeds, vacancyErrorKey } from "./queries";

type Row = { kind: "bed"; bed: VacantBed } | { kind: "room"; room: VacancyRoom };

export function VacancyScreen({ role, tenantId, propertyId, permissions }: StaffModuleProps) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const listProps = useScreenListProps();
  const muted = useCSSColor("mutedForeground");
  const scope = { tenantId, propertyId };

  const [view, setView] = useState<VacancyView>("beds");
  const [blockId, setBlockId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const term = roomSearchTerm(useDebouncedValue(search, 300));
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  const [sheet, setSheet] = useState<BedSheetTarget | null>(null);
  const canManage = canManageBedStatus(role, permissions.can);
  const day = useStaffToday(propertyId);
  const nav = useStaffNavigator();

  const occupancy = useOccupancyReport(scope);
  const blocks = useStaffBlocks(scope);
  const beds = useVacantBeds(scope, blockId, term, view === "beds");
  const rooms = useVacancyRooms(scope, blockId, term, view === "rooms");
  const list = view === "beds" ? beds : rooms;

  const totals = propertyOccupancyTotal(occupancy.data ?? []);
  const blockNames = blocks.data ?? new Map<string, string>();

  const rows = useMemo<Row[]>(
    () =>
      view === "beds"
        ? (beds.data?.pages.flatMap((p) => p.rows) ?? []).map((bed) => ({ kind: "bed", bed }))
        : (rooms.data?.pages.flatMap((p) => p.rows) ?? []).map((room) => ({ kind: "room", room })),
    [view, beds.data, rooms.data],
  );

  if (!propertyId) return <StaffNoProperty />;

  const typeLabel = (type: string | null) =>
    type ? (isRoomType(type) ? t(`staffVacancy.roomTypes.${type}`) : type) : null;
  const where = (floorName: string | null, block: string | null) =>
    [block ? blockNames.get(block) : null, floorName].filter(Boolean).join(" · ");

  const renderBed = (b: VacantBed) => {
    const title = t("staffVacancy.bedTitle", { room: b.roomNumber ?? "—", bed: b.code });
    const sub = [where(b.floorName, b.blockId), typeLabel(b.roomType)].filter(Boolean).join(" · ");
    return (
      <ListRow
        title={title}
        subtitle={sub || undefined}
        leading={<IconWell icon={Bed} tone="info" size={36} shape="circle" />}
        trailing={<TonePill tone="info" icon={Bed} label={t("staffVacancy.bed.VACANT")} size="sm" />}
        trailingAccessibilityLabel={t("staffVacancy.bed.VACANT")}
        hasChevron={canManage}
        onPress={
          canManage
            ? () =>
                setSheet({
                  kind: "bed",
                  bed: { id: b.id, code: b.code, roomNumber: b.roomNumber, status: b.status, notes: b.notes, maintenanceUntil: b.maintenanceUntil },
                })
            : undefined
        }
        accessibilityHint={canManage ? t("staffVacancy.bedStatus.manageHint") : undefined}
      />
    );
  };

  const renderRoom = (r: VacancyRoom) => {
    const state = roomState(r);
    const stateLabel =
      state.key === "PARTIAL"
        ? t("staffVacancy.roomState.PARTIAL", { occupied: state.occupied, total: state.total })
        : t(`staffVacancy.roomState.${state.key}`);
    const vacantCodes = r.beds.filter((b) => b.status === "VACANT").map((b) => b.code);
    const sub = [where(r.floorName, r.blockId), typeLabel(r.roomType), t("staffVacancy.capacity", { count: r.capacity })]
      .filter(Boolean)
      .join(" · ");
    return (
      <ListRow
        title={t("staffVacancy.roomTitle", { room: r.roomNumber })}
        subtitle={sub}
        meta={
          r.beds.length === 0
            ? t("staffVacancy.noBeds")
            : vacantCodes.length > 0
              ? t("staffVacancy.vacantBeds", { beds: vacantCodes.join(", ") })
              : t("staffVacancy.noVacantBeds")
        }
        leading={<IconWell icon={state.icon} tone={state.tone} size={36} shape="circle" />}
        trailing={<TonePill tone={state.tone} icon={state.icon} label={stateLabel} size="sm" />}
        trailingAccessibilityLabel={stateLabel}
        hasChevron
        onPress={() => nav.toRoomDetail(r.id)}
        accessibilityHint={t("roomDetail.openHint")}
      />
    );
  };

  const occError = occupancy.isError;
  const kpi = {
    isLoading: occupancy.isLoading,
    onPress: occError ? () => void occupancy.refetch() : undefined,
    accessibilityHint: occError ? t("staffReports.kpi.retryHint") : undefined,
  };
  const v = (n: number) => (occError ? "—" : fmt.count(n));
  const caption = (s: string) => (occError ? t("staffReports.kpi.retry") : s);
  const isFiltered = term.length > 0 || blockId !== null;
  const isEmptyish = list.isLoading || (list.isError && rows.length === 0);

  const header = (
    <View className="gap-3 px-4 pb-3 pt-3">
      <View className="flex-row gap-3">
        <StatTile {...kpi} className="flex-1" icon={BedSingle} tone="info" label={t("staffVacancy.kpi.vacant")} value={v(totals.vacant_beds)} caption={caption(t("staffVacancy.kpi.vacantSub", { count: totals.total_beds }))} />
        <StatTile
          {...kpi}
          className="flex-1"
          icon={Percent}
          tone="neutral"
          label={t("staffVacancy.kpi.occupancy")}
          value={occError ? "—" : `${totals.occupancy_pct}%`}
          caption={caption(t("staffVacancy.kpi.occupancySub", { count: totals.occupied_beds }))}
        />
      </View>
      {totals.maintenance_beds + totals.blocked_beds > 0 && !occError ? (
        <View className="flex-row items-center gap-2 px-1">
          <Wrench size={14} color={muted} />
          <Text variant="footnote" color="muted">
            {t("staffVacancy.kpi.unavailable", { maintenance: totals.maintenance_beds, blocked: totals.blocked_beds })}
          </Text>
        </View>
      ) : null}
      {occupancy.data && occupancy.data.length > 0 ? (
        <Card>
          <OccupancyBar counts={totals} fmt={fmt} />
        </Card>
      ) : occError ? (
        <Text variant="footnote" color="destructive" className="px-1">
          {t(reportErrorKey(occupancy.error, "staffReports.errors.occupancy"))}
        </Text>
      ) : null}
      <SegmentedControl
        options={[
          { value: "beds", label: t("staffVacancy.views.beds") },
          { value: "rooms", label: t("staffVacancy.views.rooms") },
        ]}
        value={view}
        onChange={setView}
        accessibilityLabel={t("staffVacancy.viewsLabel")}
      />
      <StudentSearchField
        value={search}
        onChangeText={setSearch}
        placeholder={t("staffVacancy.searchPlaceholder")}
        accessibilityLabel={t("staffVacancy.searchLabel")}
        clearLabel={t("common.clear")}
      />
      {blockNames.size > 0 ? (
        <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={t("staffVacancy.blockLabel")}>
          <ChoiceChip label={t("staffVacancy.allBlocks")} isSelected={blockId === null} onPress={() => setBlockId(null)} />
          {[...blockNames.entries()].map(([id, name]) => (
            <ChoiceChip key={id} label={name} isSelected={blockId === id} onPress={() => setBlockId(id)} />
          ))}
        </View>
      ) : null}
      <Text variant="footnote" color="muted" className="px-1">
        {canManage ? t("staffVacancy.manageNote") : t("staffVacancy.readOnly")}
      </Text>
    </View>
  );

  return (
    <ScreenView>
      <FlashList
        {...listProps}
        data={isEmptyish ? [] : rows}
        keyExtractor={(r) => (r.kind === "bed" ? `b-${r.bed.id}` : `r-${r.room.id}`)}
        getItemType={(r) => r.kind}
        keyboardDismissMode="on-drag"
        extraData={blockNames}
        renderItem={({ item, index }) => (
          <GroupedCell index={index} count={rows.length}>
            {item.kind === "bed" ? renderBed(item.bed) : renderRoom(item.room)}
          </GroupedCell>
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={
          <View className="px-4">
            <Card padded={false}>
              {list.isLoading ? (
                <SkeletonRows rows={6} label={t("common.loading")} />
              ) : list.isError ? (
                <EmptyState
                  icon={CircleAlert}
                  tone="danger"
                  title={t(vacancyErrorKey(list.error, view === "beds" ? "staffVacancy.errors.beds" : "staffVacancy.errors.rooms"))}
                  action={{ label: t("common.retry"), onPress: () => void list.refetch() }}
                  isCompact
                />
              ) : (
                <EmptyState
                  icon={isFiltered ? SearchX : BedDouble}
                  title={
                    isFiltered
                      ? t("staffVacancy.noMatches")
                      : view === "beds"
                        ? t("staffVacancy.noVacant")
                        : t("staffVacancy.noRooms")
                  }
                  action={
                    isFiltered
                      ? {
                          label: t("staffVacancy.clearFilters"),
                          onPress: () => {
                            setSearch("");
                            setBlockId(null);
                          },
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
              void Promise.all([occupancy.refetch(), blocks.refetch(), list.refetch()]).finally(() => setPullRefreshing(false));
            }}
          />
        }
      />
      {canManage ? <BedStatusSheet target={sheet} today={day.today} onClose={() => setSheet(null)} /> : null}
    </ScreenView>
  );
}
