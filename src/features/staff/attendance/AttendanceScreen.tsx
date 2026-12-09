/**
 * Staff Attendance (web /warden/attendance + /admin/attendance, the shared
 * AttendanceWorkspace in its phone layout): one property, one property-local
 * day at a time.
 *
 * - Day picker (property calendar, never past today) with Today; the day's
 *   summary (Present · Absent · On leave · Late · Out-pass · Not marked) as
 *   status filters (`?status=`, the Brief KPIs link here); search (name,
 *   admission ID, room) and block / floor / room filters.
 * - Roster: every ACTIVE student the caller may view attendance for (block
 *   scope from the SQL checkers), with the day status and, today only, the
 *   Present / Absent / Late quick choice. Absent / Late ask for a remark.
 *   Approved leave and out-on-pass students are locked (with when they left /
 *   are due back), as are students outside the caller's block.
 * - Changes are a draft: only rows that differ from the saved mark are sent
 *   (diff-save), in one Save, through bulkMarkAttendance (approved-leave
 *   re-check, chunked). "Mark all present" fills the draft for the unmarked
 *   students or for everyone shown. "Select" (web bulk tools) picks rows
 *   (select all shown, or one by one) for bulk Present / Absent / Late (into
 *   the draft; Absent / Late ask one remark for all) or Clear marks. Leaving / changing the day asks before
 *   discarding a draft; a failed save keeps it (offline-safe).
 * - Saved marks can be cleared (attendance_delete), on any day.
 * - Leave requests: entry with the pending count → the leave review screen.
 * - Trend (web AttendanceTrendWindowCard): the daily rate for the last 7 / 30
 *   days or this month, below the leave entry.
 * - Export (web canExport, Hostel Admin only): the shown roster as CSV
 *   through the share sheet (web's 10 columns).
 *
 * Role-agnostic module: the route wrapper passes the StaffScope. Remounted per
 * property so a draft or filters never leak across properties.
 */
import { FlashList } from "@shopify/flash-list";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import {
  CalendarRange,
  CheckCheck,
  CircleAlert,
  CircleCheck,
  CircleX,
  Clock,
  Download,
  Eraser,
  ListChecks,
  DoorOpen,
  Funnel,
  Info,
  Lock,
  Save,
  SearchX,
  Users,
  X,
} from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Alert, ScrollView, View } from "react-native";

import { LoadErrorState } from "@/components/LoadErrorState";
import {
  Banner,
  Button,
  Card,
  ChoiceChip,
  cx,
  DateField,
  EmptyState,
  GlassSurface,
  IconButton,
  IconWell,
  ListRow,
  ListSeparator,
  ScreenRefreshControl,
  ScreenView,
  SkeletonListRow,
  Text,
  TonePill,
  useNotify,
  useScreenListProps,
} from "@/design";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useNow } from "@/hooks/use-now";
import { formatInProperty } from "@/lib/property-time";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { CsvShareError } from "@/lib/csv";
import { APP_LOCALE } from "@/lib/format";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import { useLeavePendingCount } from "../leave/queries";
import { useStaffRealtime } from "../shared/live";
import { TooManyRowsError } from "../shared/read-all";
import { useStaffToday } from "../shared/today";
import { useStaffNavigator } from "../staff-navigator";
import type { StaffModuleProps } from "../staff-scope";
import { StudentSearchField } from "../students/components/StudentSearchField";
import { AttendanceFiltersSheet, type PlaceFilters } from "./components/AttendanceFiltersSheet";
import { AttendanceRemarkSheet, type RemarkRequest } from "./components/AttendanceRemarkSheet";
import { AttendanceRosterRow } from "./components/AttendanceRosterRow";
import { AttendanceRowActionsSheet, type RowActions } from "./components/AttendanceRowActionsSheet";
import { AttendanceTrendCard } from "./components/AttendanceTrendCard";
import { exportAttendanceCsv } from "./export";
import {
  applyBulkChoice,
  applyChoice,
  attendancePermissions,
  buildDayRows,
  changedEntries,
  dayCounts,
  dayStatusVisual,
  DAY_STATUS_ORDER,
  filterRows,
  isLockedRow,
  isSelectableRow,
  lockReason,
  markAllPresent,
  missingRemark,
  parseDayStatus,
  placeOptions,
  trendPeriod,
  type DayRow,
  type DayStatus,
  type Draft,
  type LockReason,
  type MarkableStatus,
  type OutPassInfo,
  type TrendWindow,
} from "./model";
import { AttendanceWriteError, useClearAttendance, useSaveAttendance } from "./mutations";
import {
  useAttendanceMarks,
  useAttendanceResidents,
  useAttendanceScope,
  useAttendanceTrend,
  useStudentsOnLeave,
  useStudentsOnOutPass,
} from "./queries";

const SEARCH_MAX = 80;
const EMPTY_SET: ReadonlySet<string> = new Set();
const EMPTY_MAP: ReadonlyMap<string, OutPassInfo> = new Map();
const NO_PLACE: PlaceFilters = { blockId: null, floorId: null, roomId: null };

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

export function AttendanceScreen(props: StaffModuleProps) {
  if (!props.propertyId) return <StaffNoProperty />;
  return <AttendanceWorkspace key={props.propertyId} {...props} propertyId={props.propertyId} />;
}

function AttendanceWorkspace({ role, tenantId, propertyId, permissions }: StaffModuleProps & { propertyId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const navigation = useNavigation();
  const nav = useStaffNavigator();
  const notify = useNotify();
  const listProps = useScreenListProps();
  const params = useLocalSearchParams<{ status?: string }>();
  const statusFilter = parseDayStatus(params.status);
  const perms = attendancePermissions(role, permissions.can);
  useStaffRealtime(propertyId);

  // ─── Day ──────────────────────────────────────────────────────────────────
  const now = useNow(60_000);
  const day = useStaffToday(propertyId, now);
  // null = follow the property's today (rolls over at midnight).
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked !== null && picked < day.today ? picked : day.today;
  const isToday = date === day.today;
  const locale = APP_LOCALE;
  const dayLabel = formatInProperty(date, null, { weekday: "short", day: "numeric", month: "short" }, locale);

  // ─── Reads ────────────────────────────────────────────────────────────────
  const ready = day.isReady;
  const scopeQ = useAttendanceScope(tenantId, propertyId);
  const residentsQ = useAttendanceResidents(tenantId, propertyId);
  const marksQ = useAttendanceMarks(tenantId, propertyId, date, ready);
  const leaveQ = useStudentsOnLeave(tenantId, propertyId, date, ready);
  const outPassQ = useStudentsOnOutPass(tenantId, propertyId, date, ready);
  const pendingLeaveQ = useLeavePendingCount(tenantId, propertyId);
  const [trendWindow, setTrendWindow] = useState<TrendWindow>("7");
  const trend = trendPeriod(day.today, trendWindow);
  const trendQ = useAttendanceTrend(tenantId, propertyId, trend.from, trend.to, ready);

  const rows = useMemo<DayRow[] | null>(() => {
    if (!scopeQ.data || !residentsQ.data || !marksQ.data) return null;
    return buildDayRows({
      residents: residentsQ.data,
      marks: marksQ.data,
      onLeave: leaveQ.data ?? EMPTY_SET,
      outPass: outPassQ.data ?? EMPTY_MAP,
      scope: scopeQ.data,
    });
  }, [scopeQ.data, residentsQ.data, marksQ.data, leaveQ.data, outPassQ.data]);

  const isFetchingFirst = (q: { isPending: boolean; fetchStatus: string }) => q.isPending && q.fetchStatus !== "idle";
  // Leave and out-pass must be known (or known to have failed) before any row is markable.
  const isLoading =
    !ready ||
    (rows === null && !scopeQ.isError && !residentsQ.isError && !marksQ.isError) ||
    isFetchingFirst(leaveQ) ||
    isFetchingFirst(outPassQ);
  const loadError =
    rows === null ? (scopeQ.error ?? residentsQ.error ?? marksQ.error ?? null) : null;
  // Above ROSTER_DEVICE_LIMIT residents the phone hands off to web (server-paged roster).
  const openAttendanceOnWeb = () => {
    const url = `${WEB_APP_ORIGIN}/${role === "HOSTEL_ADMIN" ? "admin" : "warden"}/attendance`;
    void WebBrowser.openBrowserAsync(url).catch(() => notify.error(t("staffStudents.errors.webFailed")));
  };

  const lockCtx = useMemo(
    () => ({ canMark: perms.canMark, isToday, leaveUnknown: leaveQ.isError, outPassUnknown: outPassQ.isError }),
    [perms.canMark, isToday, leaveQ.isError, outPassQ.isError],
  );
  const canWrite = useCallback((row: DayRow) => lockReason(row, lockCtx) === null, [lockCtx]);

  // ─── Draft (per day; a midnight rollover never carries it to the next day) ─
  const [draftState, setDraftState] = useState<{ date: string; marks: Draft }>({ date, marks: {} });
  const draft = draftState.date === date ? draftState.marks : {};
  const updateDraft = useCallback(
    (fn: (d: Draft) => Draft) =>
      setDraftState((prev) => ({ date, marks: fn(prev.date === date ? prev.marks : {}) })),
    [date],
  );
  const discardDraft = useCallback(() => setDraftState({ date, marks: {} }), [date]);

  const entries = useMemo(() => (rows ? changedEntries(rows, draft, canWrite) : []), [rows, draft, canWrite]);
  const isDirty = entries.length > 0;

  // ─── Selection (web bulk tools); null = not selecting ─────────────────────
  const [selected, setSelected] = useState<ReadonlySet<string> | null>(null);

  // ─── Filters ──────────────────────────────────────────────────────────────
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim().slice(0, SEARCH_MAX), 250);
  const [place, setPlace] = useState<PlaceFilters>(NO_PLACE);
  const [isFiltersOpen, setFiltersOpen] = useState(false);
  const filtered = useMemo(
    () => (rows ? filterRows(rows, { q, ...place, status: statusFilter }) : []),
    [rows, q, place, statusFilter],
  );
  const counts = useMemo(() => (rows ? dayCounts(rows) : null), [rows]);
  const options = useMemo(() => placeOptions(rows ?? []), [rows]);
  const blockNames = useMemo(() => new Map(options.blocks.map((b) => [b.id, b.label])), [options.blocks]);
  const floorOptions = useMemo(
    () =>
      options.floors.map((f) => ({
        ...f,
        label: !place.blockId && options.blocks.length > 1 && f.parentId ? `${blockNames.get(f.parentId) ?? ""} · ${f.label}` : f.label,
      })),
    [options.floors, options.blocks.length, blockNames, place.blockId],
  );
  const roomOptions = useMemo(
    () => options.rooms.map((r) => ({ ...r, label: t("staffAttendance.row.room", { room: r.label }) })),
    [options.rooms, t],
  );
  const placeCount = [place.blockId, place.floorId, place.roomId].filter(Boolean).length;
  const isFiltered = q.length > 0 || placeCount > 0 || statusFilter !== null;
  const setStatusFilter = (next: DayStatus | null) => router.setParams({ status: next ?? undefined });
  const clearFilters = () => {
    setSearch("");
    setPlace(NO_PLACE);
    setStatusFilter(null);
  };

  // ─── Unsaved-change guards (Phase 0) ─────────────────────────────────────
  const bypassLeave = useRef(false);
  const confirmDiscard = useCallback(
    (message: string, onDiscard: () => void) => {
      if (!isDirty) {
        onDiscard();
        return;
      }
      Alert.alert(t("staffAttendance.unsaved.title"), message, [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("staffAttendance.unsaved.discard"), style: "destructive", onPress: onDiscard },
      ]);
    },
    [isDirty, t],
  );
  const changeDate = (next: string) =>
    confirmDiscard(t("staffAttendance.unsaved.dateMessage"), () => {
      discardDraft();
      setSelected(null);
      setPicked(next >= day.today ? null : next);
    });
  useEffect(
    () =>
      navigation.addListener("beforeRemove", (event) => {
        if (!isDirty || bypassLeave.current) {
          bypassLeave.current = false;
          return;
        }
        event.preventDefault();
        Alert.alert(t("staffAttendance.unsaved.title"), t("staffAttendance.unsaved.leaveMessage"), [
          { text: t("common.cancel"), style: "cancel" },
          {
            text: t("staffAttendance.unsaved.discard"),
            style: "destructive",
            onPress: () => {
              bypassLeave.current = true;
              discardDraft();
              navigation.dispatch(event.data.action);
            },
          },
        ]);
      }),
    [discardDraft, isDirty, navigation, t],
  );

  // ─── Marking ─────────────────────────────────────────────────────────────
  const saveMut = useSaveAttendance({ tenantId, propertyId });
  const clearMut = useClearAttendance();
  const [remarkRequest, setRemarkRequest] = useState<RemarkRequest | null>(null);
  const [actionsRow, setActionsRow] = useState<DayRow | null>(null);
  const rowById = useMemo(() => new Map((rows ?? []).map((r) => [r.id, r])), [rows]);

  const onChoose = useCallback(
    (row: DayRow, status: MarkableStatus) => {
      if (status === "PRESENT") {
        updateDraft((d) => applyChoice(d, row, { status, notes: "" }));
        return;
      }
      const current = draft[row.id];
      setRemarkRequest({
        studentIds: [row.id],
        name: row.fullName,
        status,
        initialRemark: current && current.status !== "PRESENT" ? current.notes : (row.mark?.notes ?? ""),
      });
    },
    [draft, updateDraft],
  );
  const onEditRemark = useCallback(
    (row: DayRow) => {
      const current = draft[row.id];
      const status = current?.status ?? row.status;
      if (status !== "ABSENT" && status !== "LATE") return;
      setRemarkRequest({
        studentIds: [row.id],
        name: row.fullName,
        status,
        initialRemark: current ? current.notes : (row.mark?.notes ?? ""),
      });
    },
    [draft],
  );

  const writeErrorMessage = (e: unknown) =>
    e instanceof AttendanceWriteError
      ? e.code === "generic"
        ? e.message
        : t(`staffAttendance.errors.${e.code}`)
      : t("common.errorGeneric");

  const save = () => {
    const missing = missingRemark(entries);
    if (missing) {
      notify.error(t("staffAttendance.errors.remarkFor", { name: missing.full_name }));
      return;
    }
    saveMut.mutate(
      { date, entries },
      {
        onSuccess: (res) => {
          discardDraft();
          const skipped = Math.max(0, res.requested - res.written);
          notify.success(
            t("staffAttendance.saved", { count: res.written }),
            skipped > 0 ? t("staffAttendance.skippedLeave", { count: skipped }) : undefined,
          );
        },
        // The draft is kept: fix the connection and save again.
        onError: (e) => notify.error(t("staffAttendance.saveFailed"), writeErrorMessage(e)),
      },
    );
  };

  const markAll = () => {
    if (!rows) return;
    const unmarked = rows.filter((r) => r.status === "NOT_MARKED" && canWrite(r));
    const shown = filtered.filter((r) => !isLockedRow(r) && r.status !== "ON_LEAVE" && canWrite(r));
    const apply = (target: readonly DayRow[]) => {
      updateDraft((d) => markAllPresent(d, target, canWrite));
    };
    Alert.alert(t("staffAttendance.markAll.title"), t("staffAttendance.markAll.body"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("staffAttendance.markAll.unmarked", { count: unmarked.length }), onPress: () => apply(unmarked) },
      { text: t("staffAttendance.markAll.shown", { count: shown.length }), onPress: () => apply(shown) },
    ]);
  };

  // ─── Row actions ─────────────────────────────────────────────────────────
  const canClearRow = useCallback(
    (row: DayRow) => perms.canClear && !!row.mark && row.canClearBlock && !isLockedRow(row),
    [perms.canClear],
  );
  const lockText = (row: DayRow, lock: LockReason | null): string | null => {
    if (!lock) return null;
    if (lock === "outPass" && row.outPass) return t("staffAttendance.lock.outPass");
    return t(`staffAttendance.lock.${lock}`);
  };
  const rowActions = (row: DayRow): RowActions => {
    const lock = lockReason(row, lockCtx);
    const d = draft[row.id];
    const shownMarkable = d?.status ?? row.status;
    return {
      row,
      lockText: lockText(row, lock),
      canUndo: !!d,
      canEditRemark: lock === null && (shownMarkable === "ABSENT" || shownMarkable === "LATE"),
      canOpenStudent: perms.canOpenStudent,
      canClear: canClearRow(row),
    };
  };
  const hasActions = useCallback(
    (row: DayRow) => perms.canOpenStudent || !!draft[row.id] || canClearRow(row),
    [perms.canOpenStudent, draft, canClearRow],
  );
  const confirmClear = (row: DayRow) => {
    const markId = row.mark?.id;
    if (!markId) return;
    Alert.alert(
      t("staffAttendance.clear.title"),
      t("staffAttendance.clear.body", { name: row.fullName, day: dayLabel }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("staffAttendance.clear.confirm"),
          style: "destructive",
          onPress: () =>
            clearMut.mutate([markId], {
              onSuccess: (n) => {
                if (n === 0) notify.error(t("staffAttendance.clear.none"));
                else notify.success(t("staffAttendance.clear.done"), row.fullName);
                updateDraft((d) => {
                  const copy = { ...d };
                  delete copy[row.id];
                  return copy;
                });
                setActionsRow(null);
              },
              onError: (e) => notify.error(t("staffAttendance.clear.failed"), writeErrorMessage(e)),
            }),
        },
      ],
    );
  };

  // ─── Bulk tools (web AttendanceRosterCard bulk bar) ───────────────────────
  const isSelecting = selected !== null;
  const selectableRows = useMemo(
    () => filtered.filter((r) => isSelectableRow(r) && (canWrite(r) || canClearRow(r))),
    [filtered, canWrite, canClearRow],
  );
  const selectedRows = useMemo(
    () => (selected ? (rows ?? []).filter((r) => selected.has(r.id)) : []),
    [rows, selected],
  );
  const allSelected = selectableRows.length > 0 && selectableRows.every((r) => selected?.has(r.id));
  const selectedWritable = selectedRows.filter((r) => !isLockedRow(r) && canWrite(r));
  const selectedMarks = selectedRows.flatMap((r) => (r.mark && canClearRow(r) ? [r.mark.id] : []));
  const toggleRow = useCallback((row: DayRow) => {
    setSelected((prev) => {
      const next = new Set(prev ?? []);
      if (next.has(row.id)) next.delete(row.id);
      else next.add(row.id);
      return next;
    });
  }, []);
  const bulkMark = (status: MarkableStatus) => {
    if (selectedWritable.length === 0) {
      notify.error(t("staffAttendance.bulk.noneMarkable"));
      return;
    }
    if (status === "PRESENT") {
      updateDraft((d) => applyBulkChoice(d, selectedWritable, { status, notes: "" }, canWrite));
      notify.success(t("staffAttendance.bulk.drafted", { count: selectedWritable.length }));
      setSelected(null);
      return;
    }
    const only = selectedWritable.length === 1 ? selectedWritable[0] : undefined;
    setRemarkRequest({
      studentIds: selectedWritable.map((r) => r.id),
      name: only ? only.fullName : t("staffAttendance.bulk.studentsLabel", { count: selectedWritable.length }),
      status,
      initialRemark: only?.mark?.notes ?? "",
    });
  };
  const bulkClear = () => {
    const ids = selectedMarks;
    if (ids.length === 0) return;
    Alert.alert(
      t("staffAttendance.bulk.clearTitle"),
      t("staffAttendance.bulk.clearBody", { count: ids.length, day: dayLabel }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("staffAttendance.clear.confirm"),
          style: "destructive",
          onPress: () =>
            clearMut.mutate(ids, {
              onSuccess: (n) => {
                if (n === 0) notify.error(t("staffAttendance.clear.none"));
                else
                  notify.success(
                    t("staffAttendance.bulk.cleared", { count: n }),
                    n < ids.length ? t("staffAttendance.bulk.clearedPartial", { count: ids.length - n }) : undefined,
                  );
                const cleared = new Set(selectedRows.map((r) => r.id));
                updateDraft((d) => {
                  const copy = { ...d };
                  for (const id of cleared) delete copy[id];
                  return copy;
                });
                setSelected(null);
              },
              onError: (e) => notify.error(t("staffAttendance.clear.failed"), writeErrorMessage(e)),
            }),
        },
      ],
    );
  };

  // ─── Export (web exportCsv; admin) ────────────────────────────────────────
  const [isExporting, setExporting] = useState(false);
  const exportRoster = async () => {
    if (isExporting) return;
    setExporting(true);
    try {
      const res = await exportAttendanceCsv({ rows: filtered, date, tz: day.tz, locale, t });
      if (res.kind === "empty") notify.info(t("staffAttendance.export.empty"));
      else notify.success(t("staffAttendance.export.done", { count: res.count }));
    } catch (e) {
      notify.error(
        t("staffAttendance.export.failed"),
        e instanceof CsvShareError && e.reason === "unavailable" ? t("staffAttendance.export.unavailable") : undefined,
      );
    } finally {
      setExporting(false);
    }
  };

  // ─── Refresh ─────────────────────────────────────────────────────────────
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  const refreshAll = () => {
    setPullRefreshing(true);
    void Promise.all([
      scopeQ.refetch(),
      residentsQ.refetch(),
      marksQ.refetch(),
      leaveQ.refetch(),
      outPassQ.refetch(),
      pendingLeaveQ.refetch(),
      trendQ.refetch(),
    ]).finally(() => setPullRefreshing(false));
  };

  // ─── Render ──────────────────────────────────────────────────────────────
  const isBusy = saveMut.isPending || clearMut.isPending;
  const canChoose = perms.canMark && isToday;
  const overdue = rows ? rows.filter((r) => r.outPass?.isOverdue).length : 0;
  const pendingLeave = pendingLeaveQ.data ?? 0;
  const canSelect = canChoose || perms.canClear;
  const extraData = useMemo(() => ({ draft, lockCtx, isBusy, selected }), [draft, lockCtx, isBusy, selected]);

  const bulkBar = isSelecting ? (
    <GlassSurface radius={20} className="gap-2 px-3 py-2">
      <View className="flex-row items-center gap-2">
        <Button
          label={allSelected ? t("staffAttendance.bulk.selectNone") : t("staffAttendance.bulk.selectAll", { count: selectableRows.length })}
          icon={ListChecks}
          variant="ghost"
          size="sm"
          isDisabled={selectableRows.length === 0}
          onPress={() => setSelected(allSelected ? new Set() : new Set(selectableRows.map((r) => r.id)))}
        />
        <Text variant="subhead" className="min-w-0 flex-1 text-right font-semibold" accessibilityLiveRegion="polite">
          {t("staffAttendance.bulk.selected", { count: selectedRows.length })}
        </Text>
        <Button label={t("staffAttendance.bulk.done")} variant="secondary" size="sm" onPress={() => setSelected(null)} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
        {canChoose ? (
          <>
            <Button
              label={t("staffAttendance.status.PRESENT")}
              icon={CircleCheck}
              variant="secondary"
              size="sm"
              isDisabled={isBusy || selectedWritable.length === 0}
              accessibilityLabel={t("staffAttendance.bulk.markA11y", { status: t("staffAttendance.status.PRESENT"), count: selectedWritable.length })}
              onPress={() => bulkMark("PRESENT")}
            />
            <Button
              label={t("staffAttendance.status.ABSENT")}
              icon={CircleX}
              variant="secondary"
              size="sm"
              isDisabled={isBusy || selectedWritable.length === 0}
              accessibilityLabel={t("staffAttendance.bulk.markA11y", { status: t("staffAttendance.status.ABSENT"), count: selectedWritable.length })}
              onPress={() => bulkMark("ABSENT")}
            />
            <Button
              label={t("staffAttendance.status.LATE")}
              icon={Clock}
              variant="secondary"
              size="sm"
              isDisabled={isBusy || selectedWritable.length === 0}
              accessibilityLabel={t("staffAttendance.bulk.markA11y", { status: t("staffAttendance.status.LATE"), count: selectedWritable.length })}
              onPress={() => bulkMark("LATE")}
            />
          </>
        ) : null}
        {perms.canClear ? (
          <Button
            label={t("staffAttendance.bulk.clear", { count: selectedMarks.length })}
            icon={Eraser}
            variant="danger-soft"
            size="sm"
            isDisabled={isBusy || selectedMarks.length === 0}
            onPress={bulkClear}
          />
        ) : null}
      </ScrollView>
      {!isToday ? (
        <Text variant="caption1" color="muted">
          {t("staffAttendance.bulk.notTodayHint")}
        </Text>
      ) : null}
    </GlassSurface>
  ) : null;

  const toolbar = (
    <View className="gap-3 px-4 pb-2 pt-3">
      {bulkBar}
      {isDirty && perms.canMark ? (
        <GlassSurface radius={20} className="flex-row items-center gap-2 px-3 py-2">
          <Text variant="subhead" className="min-w-0 flex-1 font-semibold" accessibilityLiveRegion="polite">
            {t("staffAttendance.draft.count", { count: entries.length })}
          </Text>
          <Button
            label={t("staffAttendance.draft.discard")}
            variant="ghost"
            size="sm"
            isDisabled={saveMut.isPending}
            onPress={() => confirmDiscard(t("staffAttendance.unsaved.discardMessage"), discardDraft)}
          />
          <Button
            label={t("staffAttendance.draft.save")}
            icon={Save}
            size="sm"
            haptic="impact"
            isLoading={saveMut.isPending}
            onPress={save}
          />
        </GlassSurface>
      ) : null}
      <View className="flex-row items-center gap-2">
        <View className="min-w-0 flex-1">
          <DateField
            label={isToday ? t("staffAttendance.day.today") : t("staffAttendance.day.label")}
            value={date}
            maximumDate={day.today}
            onChange={changeDate}
          />
        </View>
        {!isToday ? (
          <Button label={t("staffAttendance.day.goToday")} variant="secondary" size="sm" onPress={() => changeDate(day.today)} />
        ) : null}
      </View>
      <View className="flex-row items-center gap-2">
        <View className="min-w-0 flex-1">
          <StudentSearchField
            value={search}
            onChangeText={setSearch}
            placeholder={t("staffAttendance.search.placeholder")}
            accessibilityLabel={t("staffAttendance.search.label")}
            clearLabel={t("common.clear")}
          />
        </View>
        <IconButton
          icon={Funnel}
          variant={placeCount > 0 ? "primary" : "secondary"}
          accessibilityLabel={
            placeCount > 0
              ? t("staffAttendance.filters.openActive", { count: placeCount })
              : t("staffAttendance.filters.open")
          }
          onPress={() => setFiltersOpen(true)}
        />
      </View>
    </View>
  );

  const summaryChips = counts ? (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="gap-2 px-4"
      accessibilityLabel={t("staffAttendance.summary.label")}
    >
      <ChoiceChip
        label={t("staffAttendance.summary.all", { count: counts.total })}
        icon={Users}
        isSelected={statusFilter === null}
        onPress={() => setStatusFilter(null)}
      />
      {DAY_STATUS_ORDER.map((s) => (
        <ChoiceChip
          key={s}
          label={t("staffAttendance.summary.chip", { label: t(`staffAttendance.status.${s}`), count: counts[s] })}
          icon={dayStatusVisual(s).icon}
          isSelected={statusFilter === s}
          onPress={() => setStatusFilter(statusFilter === s ? null : s)}
        />
      ))}
    </ScrollView>
  ) : null;

  const listHeader = (
    <View className="gap-3 pb-3">
      {!isToday ? (
        <View className="px-4">
          <Banner tone="neutral" icon={Lock} description={t("staffAttendance.banners.notToday", { day: dayLabel })} />
        </View>
      ) : null}
      {leaveQ.isError || outPassQ.isError ? (
        <View className="px-4">
          <Banner
            tone="warning"
            description={t(leaveQ.isError ? "staffAttendance.banners.leaveUnknown" : "staffAttendance.banners.outPassUnknown")}
            action={{
              label: t("common.retry"),
              onPress: () => {
                if (leaveQ.isError) void leaveQ.refetch();
                if (outPassQ.isError) void outPassQ.refetch();
              },
            }}
          />
        </View>
      ) : null}
      {!perms.canMark ? (
        <View className="px-4">
          <Banner tone="info" icon={Info} description={t("staffAttendance.banners.viewOnly")} />
        </View>
      ) : null}
      {overdue > 0 ? (
        <View className="px-4">
          <Banner tone="danger" icon={DoorOpen} description={t("staffAttendance.banners.overdue", { count: overdue })} />
        </View>
      ) : null}
      <View className="px-4">
        <Card padded={false}>
          <ListRow
            title={t("staffAttendance.leave.title")}
            subtitle={
              pendingLeave > 0
                ? t("staffAttendance.leave.pending", { count: pendingLeave })
                : t("staffAttendance.leave.none")
            }
            leading={<IconWell icon={CalendarRange} tone="info" size={40} shape="circle" />}
            trailing={
              pendingLeave > 0 ? (
                <TonePill tone="warning" label={String(pendingLeave)} size="sm" />
              ) : undefined
            }
            trailingAccessibilityLabel={
              pendingLeave > 0 ? t("staffAttendance.leave.pending", { count: pendingLeave }) : undefined
            }
            onPress={() => nav.toLeaveReview()}
            accessibilityHint={t("staffAttendance.leave.hint")}
          />
        </Card>
      </View>
      <View className="px-4">
        <AttendanceTrendCard
          window={trendWindow}
          onWindowChange={setTrendWindow}
          points={trendQ.data}
          isLoading={trendQ.isLoading}
          error={trendQ.isError ? trendQ.error : null}
          onRetry={() => void trendQ.refetch()}
          onOpenWeb={openAttendanceOnWeb}
        />
      </View>
      {summaryChips}
      {placeCount > 0 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2 px-4">
          {[
            place.blockId ? { key: "block", label: blockNames.get(place.blockId) ?? "" } : null,
            place.floorId ? { key: "floor", label: floorOptions.find((f) => f.id === place.floorId)?.label ?? "" } : null,
            place.roomId ? { key: "room", label: roomOptions.find((r) => r.id === place.roomId)?.label ?? "" } : null,
          ]
            .filter((c): c is { key: string; label: string } => c !== null)
            .map((c) => (
              <ChoiceChip
                key={c.key}
                label={c.label}
                icon={X}
                isSelected
                accessibilityLabel={t("staffAttendance.filters.remove", { label: c.label })}
                onPress={() =>
                  setPlace((p) =>
                    c.key === "block" ? NO_PLACE : c.key === "floor" ? { ...p, floorId: null, roomId: null } : { ...p, roomId: null },
                  )
                }
              />
            ))}
        </ScrollView>
      ) : null}
      {rows && rows.length > 0 ? (
        <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1 px-5">
          {/* Wraps the actions under the count on narrow screens / large text. */}
          <Text variant="footnote" color="muted" className="flex-1" style={{ minWidth: 120 }} accessibilityLiveRegion="polite">
            {isFiltered
              ? t("staffAttendance.showing", { shown: filtered.length, total: rows.length })
              : t("staffAttendance.students", { count: rows.length })}
          </Text>
          {perms.canExport && !isSelecting ? (
            <Button
              label={t("staffAttendance.export.button")}
              icon={Download}
              variant="ghost"
              size="sm"
              isLoading={isExporting}
              isDisabled={filtered.length === 0}
              accessibilityHint={t("staffAttendance.export.hint", { count: filtered.length })}
              onPress={() => void exportRoster()}
            />
          ) : null}
          {canSelect && !isSelecting ? (
            <Button
              label={t("staffAttendance.bulk.select")}
              icon={ListChecks}
              variant="ghost"
              size="sm"
              isDisabled={isBusy}
              onPress={() => setSelected(new Set())}
            />
          ) : null}
          {canChoose && !isSelecting ? (
            <Button
              label={t("staffAttendance.markAll.button")}
              icon={CheckCheck}
              variant="secondary"
              size="sm"
              isDisabled={isBusy}
              onPress={markAll}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );

  const emptyBody = isLoading ? (
    <SkeletonRows rows={6} />
  ) : loadError instanceof TooManyRowsError ? (
    <EmptyState
      icon={Users}
      title={t("staffAttendance.tooLargeTitle")}
      description={t("staffAttendance.tooLargeBody", { count: loadError.count, limit: loadError.limit })}
      action={{ label: t("shell.continueOnWeb"), onPress: openAttendanceOnWeb }}
      isCompact
    />
  ) : loadError ? (
    <LoadErrorState
      error={loadError}
      title={t("staffAttendance.loadError")}
      bodyKey="staffAttendance.loadErrorBody"
      onRetry={refreshAll}
      where="AttendanceScreen"
    />
  ) : (
    <EmptyState
      icon={isFiltered ? SearchX : Users}
      title={isFiltered ? t("staffAttendance.empty.filteredTitle") : t("staffAttendance.empty.title")}
      description={isFiltered ? t("staffAttendance.empty.filteredBody") : t("staffAttendance.empty.body")}
      action={isFiltered ? { label: t("common.clearFilters"), onPress: clearFilters } : undefined}
      isCompact
    />
  );

  const data = isLoading || loadError ? [] : filtered;

  return (
    <ScreenView>
      {toolbar}
      <FlashList
        {...listProps}
        data={data}
        extraData={extraData}
        keyExtractor={(r) => r.id}
        keyboardDismissMode="on-drag"
        renderItem={({ item, index }) => {
          const lock = lockReason(item, lockCtx);
          const d = draft[item.id];
          return (
            <View
              className={cx(
                "mx-4 overflow-hidden bg-card",
                index === 0 && "rounded-t-2xl",
                index === data.length - 1 && "rounded-b-2xl",
              )}
            >
              {index > 0 ? <ListSeparator isInset /> : null}
              <AttendanceRosterRow
                row={item}
                shownStatus={d?.status ?? item.status}
                draft={d}
                lock={lock}
                tz={day.tz}
                canChoose={canChoose}
                isBusy={isBusy}
                hasActions={hasActions(item)}
                onChoose={onChoose}
                onEditRemark={onEditRemark}
                onOpenActions={setActionsRow}
                selection={
                  selected
                    ? {
                        isSelected: selected.has(item.id),
                        isSelectable: selectableRows.includes(item),
                        onToggle: toggleRow,
                      }
                    : undefined
                }
              />
            </View>
          );
        }}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={
          <View className="px-4">
            <Card padded={false}>{emptyBody}</Card>
          </View>
        }
        ListFooterComponent={
          marksQ.isFetching && !isLoading ? (
            <View className="py-4">
              <ActivityIndicator accessibilityLabel={t("common.loading")} />
            </View>
          ) : null
        }
        refreshControl={<ScreenRefreshControl refreshing={isPullRefreshing} onRefresh={refreshAll} />}
      />

      <AttendanceRemarkSheet
        request={remarkRequest}
        dayLabel={dayLabel}
        onCancel={() => setRemarkRequest(null)}
        onConfirm={(request, remark) => {
          const targets = request.studentIds
            .map((id) => rowById.get(id))
            .filter((r): r is DayRow => r !== undefined);
          if (request.studentIds.length > 1) {
            updateDraft((d) => applyBulkChoice(d, targets, { status: request.status, notes: remark }, canWrite));
            notify.success(t("staffAttendance.bulk.drafted", { count: targets.length }));
            setSelected(null);
          } else {
            const row = targets[0];
            if (row) updateDraft((d) => applyChoice(d, row, { status: request.status, notes: remark }));
            // While selecting, a one-student request comes from the bulk bar.
            if (selected) setSelected(null);
          }
          setRemarkRequest(null);
        }}
      />
      <AttendanceRowActionsSheet
        actions={actionsRow ? rowActions(rowById.get(actionsRow.id) ?? actionsRow) : null}
        isClearing={clearMut.isPending}
        onClose={() => setActionsRow(null)}
        onUndo={(row) => {
          updateDraft((d) => {
            const copy = { ...d };
            delete copy[row.id];
            return copy;
          });
          setActionsRow(null);
        }}
        onEditRemark={(row) => {
          setActionsRow(null);
          onEditRemark(row);
        }}
        onOpenStudent={(row) => {
          setActionsRow(null);
          nav.toStudentDetail({ id: row.id, name: row.fullName });
        }}
        onClear={confirmClear}
      />
      <AttendanceFiltersSheet
        isOpen={isFiltersOpen}
        onOpenChange={setFiltersOpen}
        value={place}
        onChange={setPlace}
        blocks={options.blocks}
        floors={floorOptions}
        rooms={roomOptions}
      />
    </ScreenView>
  );
}
