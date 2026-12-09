/**
 * Staff Students tab (web /warden/students + /admin/students): one screen,
 * three views (URL state `?view=`, so the Brief, notifications and the
 * navigator can open any of them):
 *
 * - `directory` (default): the property's students, newest first, searched
 *   and filtered in the database and paged as the list scrolls. Status chips
 *   carry live counts (`?status=`). Unfiltered, the list opens with the web
 *   workspace overview (`StudentsOverview`): lifecycle KPI tiles, the status
 *   breakdown, "Share admission form" and the recent student activity. The Brief's attendance KPIs open it with
 *   `?attendance=PRESENT|ABSENT` (today's active roster, unmarked = present),
 *   shown as a clearable chip.
 * - `moveouts`: stays on notice / under move-out inspection, soonest first.
 * - `kyc`: the property's pending KYC documents with swipe review
 *   (`KycQueueList`, also used by the Brief and admin Approvals).
 *
 * Role-agnostic module: the route wrapper passes the StaffScope. Dues are
 * read only when the caller can view invoices (web hides the column).
 */
import { FlashList } from "@shopify/flash-list";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  CircleAlert,
  ClipboardCheck,
  DoorOpen,
  IndianRupee,
  Phone,
  SearchX,
  Users,
  X,
} from "lucide-react-native";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Linking, ScrollView, View } from "react-native";

import { LoadErrorState } from "@/components/LoadErrorState";
import {
  Avatar,
  Card,
  ChoiceChip,
  cx,
  EmptyState,
  IconWell,
  ListRow,
  ListSeparator,
  ScreenRefreshControl,
  ScreenView,
  SegmentedControl,
  SkeletonListRow,
  Text,
  TonePill,
  useNotify,
  useScreenListProps,
  type SegmentOption,
  type SwipeAction,
} from "@/design";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useFormatters } from "@/lib/format";
import { isUuid } from "@/lib/uuid";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import { KycQueueList } from "../kyc/KycQueueList";
import { useKycPendingCount } from "../kyc/queries";
import { useStaffRealtime } from "../shared/live";
import { useAttendanceDay, useStaffToday } from "../shared/today";
import { useStaffNavigator } from "../staff-navigator";
import type { StaffModuleProps } from "../staff-scope";
import { StudentSearchField } from "./components/StudentSearchField";
import { ACTIVITY_STRIP_SIZE, StudentsOverview } from "./components/StudentsOverview";
import {
  filterCount,
  parseAttendanceFilter,
  parseStudentFilter,
  parseStudentsView,
  STUDENT_FILTERS,
  studentPermissions,
  studentStatusLabel,
  studentStatusVisual,
  telHref,
  type StudentFilter,
  type StudentsView,
} from "./model";
import {
  useMoveOutCount,
  useMoveOutNotices,
  usePropertyAdmissionLink,
  useStudentActivityStrip,
  useStudentCounts,
  useStudentsDirectory,
  type AttendanceIds,
  type DirectoryRow,
  type MoveOutNoticeRow,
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

function StudentRow({ row, onOpen }: { row: DirectoryRow; onOpen: (row: DirectoryRow) => void }) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const notify = useNotify();
  const status = row.isArchived ? "ARCHIVED" : row.status;
  const visual = studentStatusVisual(status);
  const statusLabel = studentStatusLabel(t, status);
  const place = row.stay
    ? [
        row.stay.room ? t("staffStudents.stay.room", { n: row.stay.room }) : null,
        row.stay.bed ? t("staffStudents.stay.bed", { code: row.stay.bed }) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;
  const due = row.dues?.kind === "DUE" ? row.dues.paise : 0;
  const duesLabel = due > 0 ? t("staffStudents.list.due", { amount: fmt.money(due) }) : null;
  const phone = row.phone;
  const call: SwipeAction | null = phone
    ? {
        key: "call",
        label: t("staffStudents.actions.call"),
        icon: Phone,
        tone: "info",
        onPress: (close) => {
          close();
          void Linking.openURL(telHref(phone)).catch(() => notify.error(t("staffStudents.errors.callFailed")));
        },
      }
    : null;
  return (
    <ListRow
      title={row.fullName}
      subtitle={[row.admissionNumber, place].filter(Boolean).join(" · ")}
      meta={row.isLinked ? undefined : t("staffStudents.list.notLinked")}
      leading={<Avatar name={row.fullName} size="md" isDecorative />}
      trailing={
        <View className="items-end gap-1">
          <TonePill tone={visual.tone} icon={visual.icon} label={statusLabel} size="sm" />
          {duesLabel ? <TonePill tone="danger" icon={IndianRupee} label={duesLabel} size="sm" /> : null}
        </View>
      }
      trailingAccessibilityLabel={[statusLabel, duesLabel].filter(Boolean).join(", ")}
      onPress={() => onOpen(row)}
      accessibilityHint={call ? t("staffStudents.list.rowHintCall") : t("staffStudents.list.rowHint")}
      leadingActions={call ? [call] : undefined}
    />
  );
}

function MoveOutRow({
  row,
  tz,
  onOpen,
}: {
  row: MoveOutNoticeRow;
  /** Property timezone: dates show on the property's calendar. */
  tz: string;
  onOpen: (row: MoveOutNoticeRow) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters(tz);
  const cal = useFormatters("UTC");
  const isInspection = row.status === "MOVE_OUT_INSPECTION";
  const label = isInspection ? t("staffStudents.moveOuts.inspection") : t("staffStudents.moveOuts.onNotice");
  return (
    <ListRow
      title={row.name}
      subtitle={[
        row.admissionNumber,
        row.room ? t("staffStudents.stay.room", { n: row.room }) : null,
        row.bed ? t("staffStudents.stay.bed", { code: row.bed }) : null,
      ]
        .filter(Boolean)
        .join(" · ")}
      meta={
        row.requestedDate
          ? t("staffStudents.moveOuts.leaves", { date: cal.date(row.requestedDate) })
          : row.noticeGivenAt
            ? t("staffStudents.moveOuts.noticeOn", { date: fmt.date(row.noticeGivenAt) })
            : undefined
      }
      leading={<IconWell icon={DoorOpen} tone={isInspection ? "info" : "warning"} size={40} shape="circle" />}
      trailing={
        <TonePill tone={isInspection ? "info" : "warning"} icon={isInspection ? ClipboardCheck : DoorOpen} label={label} size="sm" />
      }
      trailingAccessibilityLabel={label}
      onPress={() => onOpen(row)}
    />
  );
}

export function StudentsScreen({ role, tenantId, propertyId, permissions }: StaffModuleProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const nav = useStaffNavigator();
  const listProps = useScreenListProps();
  const params = useLocalSearchParams<{ view?: string; status?: string; attendance?: string; doc?: string }>();
  const view = parseStudentsView(params.view);
  // `?doc=` (KYC_SUBMITTED push / inbox): open that document's review once, then drop the param.
  const kycFocusId = view === "kyc" && typeof params.doc === "string" && isUuid(params.doc) ? params.doc : null;
  const clearKycFocus = useCallback(() => router.setParams({ doc: undefined }), [router]);
  const attendance = parseAttendanceFilter(params.attendance);
  const filter: StudentFilter = attendance ? "ALL" : (parseStudentFilter(params.status) ?? "ALL");
  const perms = studentPermissions(role, permissions.can);
  const scope = { tenantId, propertyId };

  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 300);
  const [isPullRefreshing, setPullRefreshing] = useState(false);
  useStaffRealtime(propertyId);

  const day = useStaffToday(propertyId);
  const attendanceQ = useAttendanceDay(tenantId, propertyId, day.today, !!attendance && day.isReady);
  const attendanceIds = useMemo<AttendanceIds | null>(() => {
    if (!attendance || !attendanceQ.data) return null;
    const ids = attendanceQ.data
      .filter((r) => (attendance === "ABSENT" ? r.status === "ABSENT" : r.status !== "PRESENT"))
      .map((r) => r.student_id);
    return { filter: attendance, ids: [...new Set(ids)].sort() };
  }, [attendance, attendanceQ.data]);

  const isDirectory = view === "directory";
  const counts = useStudentCounts(scope, !!propertyId);
  const moveOutCount = useMoveOutCount(scope, !!propertyId);
  const kycCount = useKycPendingCount(tenantId, propertyId, !!propertyId);
  const directory = useStudentsDirectory(scope, {
    q,
    filter,
    attendance: attendanceIds,
    withDues: perms.canViewDues,
    enabled: isDirectory && (!attendance || attendanceIds !== null),
  });
  const moveOuts = useMoveOutNotices(scope, view === "moveouts");
  const isUnfiltered = isDirectory && q.length === 0 && filter === "ALL" && !attendance;
  const activityStrip = useStudentActivityStrip(scope, ACTIVITY_STRIP_SIZE, isUnfiltered);
  const admissionLink = usePropertyAdmissionLink(scope, isUnfiltered);

  if (!propertyId) return <StaffNoProperty />;

  const withCount = (label: string, count: number | undefined) =>
    count ? t("staffStudents.views.withCount", { label, count }) : label;
  const viewOptions: ReadonlyArray<SegmentOption<StudentsView>> = [
    { value: "directory", label: t("staffStudents.views.directory") },
    { value: "moveouts", label: withCount(t("staffStudents.views.moveouts"), moveOutCount.data) },
    { value: "kyc", label: withCount(t("staffStudents.views.kyc"), kycCount.data) },
  ];

  const openStudent = (id: string, name: string) => nav.toStudentDetail({ id, name });

  const toolbar = (
    <View className="gap-3 px-4 pb-2 pt-3">
      <SegmentedControl<StudentsView>
        options={viewOptions}
        value={view}
        onChange={(next) => router.setParams({ view: next === "directory" ? undefined : next })}
        accessibilityLabel={t("staffStudents.views.label")}
      />
      {isDirectory ? (
        <>
          <StudentSearchField
            value={search}
            onChangeText={setSearch}
            placeholder={t("staffStudents.list.searchPlaceholder")}
            accessibilityLabel={t("staffStudents.list.searchLabel")}
            clearLabel={t("common.clear")}
          />
          {attendance ? (
            <View className="flex-row">
              <ChoiceChip
                label={t("warden.studentsScreen.attendanceFilter", {
                  status: t(`warden.attendanceScreen.status.${attendance}`),
                })}
                icon={X}
                isSelected
                onPress={() => router.setParams({ attendance: undefined })}
                accessibilityLabel={t("warden.studentsScreen.clearAttendanceFilter")}
              />
            </View>
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerClassName="gap-2"
              accessibilityRole="tablist"
              accessibilityLabel={t("staffStudents.list.filterLabel")}
            >
              {STUDENT_FILTERS.map((f) => {
                const label = f === "ALL" ? t("staffStudents.list.all") : studentStatusLabel(t, f);
                const n = counts.data ? filterCount(counts.data, f) : null;
                return (
                  <ChoiceChip
                    key={f}
                    label={n === null ? label : t("staffStudents.views.withCount", { label, count: n })}
                    icon={f === "ALL" ? Users : studentStatusVisual(f).icon}
                    isSelected={filter === f}
                    onPress={() => router.setParams({ status: f === "ALL" ? undefined : f })}
                  />
                );
              })}
            </ScrollView>
          )}
        </>
      ) : null}
    </View>
  );

  if (view === "kyc") {
    return (
      <ScreenView>
        {toolbar}
        <KycQueueList
          tenantId={tenantId}
          propertyId={propertyId}
          canReview={perms.canReviewKyc}
          layout="list"
          focusDocumentId={kycFocusId}
          onFocusHandled={clearKycFocus}
        />
      </ScreenView>
    );
  }

  const refresh = (work: Promise<unknown>) => {
    setPullRefreshing(true);
    const extras = isUnfiltered ? [activityStrip.refetch(), admissionLink.refetch()] : [];
    void Promise.all([work, counts.refetch(), moveOutCount.refetch(), kycCount.refetch(), ...extras]).finally(() =>
      setPullRefreshing(false),
    );
  };
  const refreshControl = (onRefresh: () => void) => (
    <ScreenRefreshControl refreshing={isPullRefreshing} onRefresh={onRefresh} />
  );
  const errorState = (error: unknown, onRetry: () => void) => (
    <LoadErrorState error={error} title={t("warden.studentsScreen.loadError")} onRetry={onRetry} where="StudentsScreen" />
  );
  const footer = (isFetching: boolean) =>
    isFetching ? (
      <View className="py-4">
        <ActivityIndicator />
      </View>
    ) : null;

  if (view === "moveouts") {
    const rows = moveOuts.data?.pages.flatMap((p) => p.rows) ?? [];
    const total = moveOuts.data?.pages[0]?.total ?? 0;
    const isEmptyish = moveOuts.isLoading || (moveOuts.isError && rows.length === 0);
    return (
      <ScreenView>
        {toolbar}
        <FlashList
          {...listProps}
          data={isEmptyish ? [] : rows}
          keyExtractor={(r) => r.allocationId}
          renderItem={({ item, index }) => (
            <GroupedCell index={index} count={rows.length}>
              <MoveOutRow row={item} tz={day.tz} onOpen={(r) => openStudent(r.studentId, r.name)} />
            </GroupedCell>
          )}
          ListHeaderComponent={
            rows.length > 0 ? (
              <Text variant="footnote" color="muted" className="px-5 pb-2">
                {t("staffStudents.moveOuts.count", { count: total })}
              </Text>
            ) : null
          }
          ListEmptyComponent={
            <View className="px-4">
              <Card padded={false}>
                {moveOuts.isLoading ? (
                  <SkeletonRows rows={4} />
                ) : moveOuts.isError ? (
                  errorState(moveOuts.error, () => void moveOuts.refetch())
                ) : (
                  <EmptyState
                    icon={DoorOpen}
                    title={t("staffStudents.moveOuts.empty")}
                    description={t("staffStudents.moveOuts.emptyBody")}
                    isCompact
                  />
                )}
              </Card>
            </View>
          }
          ListFooterComponent={footer(moveOuts.isFetchingNextPage)}
          onEndReached={() => {
            if (moveOuts.hasNextPage && !moveOuts.isFetchingNextPage) void moveOuts.fetchNextPage();
          }}
          onEndReachedThreshold={0.5}
          refreshControl={refreshControl(() => refresh(moveOuts.refetch()))}
        />
      </ScreenView>
    );
  }

  const rows = directory.data?.pages.flatMap((p) => p.rows) ?? [];
  const total = directory.data?.pages[0]?.total ?? 0;
  const isWaiting = directory.isLoading || (!!attendance && attendanceIds === null && !attendanceQ.isError);
  const isFiltered = q.length > 0 || filter !== "ALL" || !!attendance;
  const emptyBody = attendance
    ? t("warden.studentsScreen.attendanceFilterEmpty", {
        status: t(`warden.attendanceScreen.status.${attendance}`),
      })
    : q
      ? t("staffStudents.list.searchHint")
      : filter !== "ALL"
        ? t("staffStudents.list.filterEmpty")
        : t("staffStudents.list.emptyBody");

  return (
    <ScreenView>
      {toolbar}
      <FlashList
        {...listProps}
        data={isWaiting || (directory.isError && rows.length === 0) ? [] : rows}
        keyExtractor={(r) => r.id}
        keyboardDismissMode="on-drag"
        renderItem={({ item, index }) => (
          <GroupedCell index={index} count={rows.length}>
            <StudentRow row={item} onOpen={(r) => openStudent(r.id, r.fullName)} />
          </GroupedCell>
        )}
        ListHeaderComponent={
          <>
            {isUnfiltered ? (
              <StudentsOverview
                counts={counts.data}
                isCountsLoading={counts.isLoading}
                isCountsError={counts.isError}
                onRetryCounts={() => void counts.refetch()}
                onFilter={(f) => router.setParams({ status: f === "ALL" ? undefined : f })}
                admissionLink={admissionLink.data}
                isAdmissionLinkLoading={admissionLink.isLoading}
                events={activityStrip.data ?? []}
                isEventsLoading={activityStrip.isLoading}
                isEventsError={activityStrip.isError}
                onRetryEvents={() => void activityStrip.refetch()}
                tz={day.tz}
                onOpenStudent={(e) => {
                  if (e.studentId) openStudent(e.studentId, e.name);
                }}
              />
            ) : null}
            {!isWaiting && rows.length > 0 ? (
              <Text variant="footnote" color="muted" className="px-5 pb-2" accessibilityLiveRegion="polite">
                {t("warden.studentsScreen.count", { count: total })}
              </Text>
            ) : null}
          </>
        }
        ListEmptyComponent={
          <View className="px-4">
            <Card padded={false}>
              {isWaiting ? (
                <SkeletonRows rows={6} />
              ) : directory.isError || attendanceQ.isError ? (
                errorState(directory.error ?? attendanceQ.error, () => {
                  void attendanceQ.refetch();
                  void directory.refetch();
                })
              ) : (
                <EmptyState
                  icon={isFiltered ? SearchX : Users}
                  title={isFiltered ? t("warden.studentsScreen.noSearchResults") : t("staffStudents.list.empty")}
                  description={emptyBody}
                  isCompact
                />
              )}
            </Card>
          </View>
        }
        ListFooterComponent={footer(directory.isFetchingNextPage)}
        onEndReached={() => {
          if (directory.hasNextPage && !directory.isFetchingNextPage) void directory.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        refreshControl={refreshControl(() =>
          refresh(Promise.all([directory.refetch(), attendance ? attendanceQ.refetch() : Promise.resolve()])),
        )}
      />
    </ScreenView>
  );
}
