/**
 * Student Complaints tab — Liquid Glass (2026-12; web
 * student.complaints.index.tsx + StudentComplaintsHomeScreen / MyComplaintsScreen).
 *
 * Over the ambient ground: the glass tab header (lockup, bell, avatar;
 * "Complaints", short subtitle), then:
 * - New complaint (needs `complaints` edit, web canWrite) and Categories &
 *   help; view-only students get a note instead of the action.
 * - Counts (open, in progress, resolved) that double as filters.
 * - "My complaints": search (title, category, number), All · Open ·
 *   In progress · Resolved segments (Resolved includes Closed, as on web;
 *   Cancelled appears only when one exists), and a filter sheet for
 *   priority, category and sort. Rows open the detail screen.
 * - Live: the tabs layout subscribes to `complaints` realtime and COMPLAINT_*
 *   notifications refresh the reads; pull to refresh; skeleton, error +
 *   retry and empty states.
 * - `?new=1[&category=<id>][&topic=room-change|mess]` (web deep link) opens
 *   the form once.
 * The screen never mounts before KYC is verified (StudentKycGate).
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { CircleAlert, Eye, MessageSquareWarning, Search } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import {
  Banner,
  BannerImage,
  EmptyState,
  FrostCard,
  GlassSectionTitle,
  GlassScreen,
  Reveal,
  SegmentedControl,
} from "@/design";
import { COMPLAINTS_BANNER } from "@/theme/banners";
import { ComplaintFilterSheet } from "@/features/complaints/components";
import { ComplaintGlassList, ComplaintsGlassSkeleton } from "@/features/complaints/glass/ComplaintGlassList";
import {
  ComplaintActions,
  ComplaintCountTiles,
  ComplaintSearchRow,
} from "@/features/complaints/glass/ComplaintListControls";
import {
  activeFilterCount,
  categoryOptions,
  countComplaintsByFilter,
  DEFAULT_LIST_FILTERS,
  matchesComplaintFilter,
  matchesComplaintSearch,
  matchesListFilters,
  sortComplaints,
  type ComplaintFilter,
  type ComplaintListFilters,
} from "@/features/complaints/model";
import { MY_COMPLAINTS_LIMIT, useMyComplaints } from "@/features/complaints/queries";
import { useStudentPermissions } from "@/features/permissions/student";
import { StudentKycGate } from "@/features/student/kyc/components";
import { StudentTabHeader } from "@/features/student/StudentTabHeader";
import { useFormatters } from "@/lib/format";
import { usePropertyToday } from "@/lib/property-time";
import { studentStack } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";
import { useGlassUi } from "@/theme/use-theme-colors";

function ComplaintsHeader() {
  const { t } = useTranslation();
  return <StudentTabHeader title={t("student.complaintsTitle")} subtitle={t("complaints.list.subtitle")} />;
}

function StudentComplaintsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const c = useGlassUi();
  const params = useLocalSearchParams<{ new?: string; category?: string; topic?: string }>();
  const student = useStudentSelf();
  const s = student.data;
  const studentId = s?.id ?? null;
  const { tz } = usePropertyToday(s?.property_id);
  const fmt = useFormatters(tz);
  const complaints = useMyComplaints(studentId);
  // Web: raising, replying, reopening and rating need `complaints` edit (RLS agrees).
  const permissions = useStudentPermissions();
  const canWrite = !permissions.isLoading && permissions.can("complaints", "edit");
  const canRaise = Boolean(s) && canWrite;
  const isDeciding = student.isLoading || permissions.isLoading;

  const [filter, setFilter] = useState<ComplaintFilter>("all");
  const [search, setSearch] = useState("");
  const [listFilters, setListFilters] = useState<ComplaintListFilters>(DEFAULT_LIST_FILTERS);
  const [isFilterOpen, setFilterOpen] = useState(false);

  const openNew = () => router.push(studentStack.complaintNew);

  // Web deep link (?new=1&category=…): open the form once we know the student may raise.
  useEffect(() => {
    if (params.new !== "1" || isDeciding) return;
    const extra = {
      ...(params.category ? { category: params.category } : {}),
      ...(params.topic ? { topic: params.topic } : {}),
    };
    router.setParams({ new: undefined, category: undefined, topic: undefined });
    if (canRaise) router.push({ pathname: studentStack.complaintNew, params: extra });
  }, [canRaise, isDeciding, params.category, params.new, params.topic, router]);

  const rows = useMemo(() => complaints.data ?? [], [complaints.data]);
  const counts = useMemo(() => countComplaintsByFilter(rows), [rows]);
  const categories = useMemo(() => categoryOptions(rows), [rows]);
  const extraFilters = activeFilterCount(listFilters);
  const visible = useMemo(
    () =>
      sortComplaints(
        rows.filter(
          (row) =>
            matchesComplaintFilter(row.status, filter) &&
            matchesComplaintSearch(row, search) &&
            matchesListFilters(row, listFilters),
        ),
        listFilters.sort,
      ),
    [filter, listFilters, rows, search],
  );

  const segments = [
    { value: "all" as const, label: t("complaints.list.all") },
    { value: "open" as const, label: t("complaints.list.open") },
    { value: "in_progress" as const, label: t("complaints.list.inProgress") },
    { value: "resolved" as const, label: t("complaints.list.resolved") },
    ...(counts.cancelled > 0 ? [{ value: "cancelled" as const, label: t("complaints.list.cancelled") }] : []),
  ];

  const openDetail = (id: string) => router.push({ pathname: studentStack.complaintDetail, params: { id } });
  const pickFilter = (next: ComplaintFilter) => setFilter((cur) => (cur === next ? "all" : next));
  const clearAll = () => {
    setFilter("all");
    setSearch("");
    setListFilters(DEFAULT_LIST_FILTERS);
  };

  if (student.isLoading) {
    return (
      <GlassScreen header={<ComplaintsHeader />} contentClassName="gap-5">
        <ComplaintsGlassSkeleton />
      </GlassScreen>
    );
  }

  const isFiltered = filter !== "all" || search.trim().length > 0 || extraFilters > 0;

  return (
    <>
      <GlassScreen
        header={<ComplaintsHeader />}
        contentClassName="gap-5"
        refreshing={complaints.isRefetching}
        onRefresh={() => void complaints.refetch()}
      >
        {!s ? (
          <FrostCard>
            <EmptyState icon={CircleAlert} title={t("complaints.noRecordTitle")} description={t("student.noStudentRecord")} isCompact />
          </FrostCard>
        ) : (
          <>
            <Reveal index={0}>
              <BannerImage source={COMPLAINTS_BANNER} />
            </Reveal>
            <Reveal index={1}>
              <View style={styles.group}>
                <ComplaintActions
                  canRaise={canRaise}
                  onNew={openNew}
                  onHelp={() => router.push(studentStack.complaintHelp)}
                />
                {!permissions.isLoading && !canWrite ? (
                  <Banner tone="neutral" icon={Eye} description={t("complaints.viewOnly")} />
                ) : null}
              </View>
            </Reveal>

            {complaints.isLoading ? <ComplaintsGlassSkeleton /> : null}

            {complaints.isError && !complaints.data ? (
              <FrostCard>
                <EmptyState
                  icon={CircleAlert}
                  tone="danger"
                  title={t("complaints.list.loadErrorTitle")}
                  description={t("complaints.list.loadErrorBody")}
                  action={{ label: t("common.retry"), onPress: () => void complaints.refetch() }}
                  isCompact
                />
              </FrostCard>
            ) : null}

            {complaints.isSuccess && rows.length === 0 ? (
              <Reveal index={2}>
                <FrostCard>
                  <EmptyState
                    icon={MessageSquareWarning}
                    tone="brand"
                    title={t("complaints.list.emptyTitle")}
                    description={canRaise ? t("complaints.list.emptyBody") : t("complaints.list.emptyViewOnly")}
                    action={canRaise ? { label: t("complaints.newCta"), onPress: openNew } : undefined}
                    isCompact
                  />
                </FrostCard>
              </Reveal>
            ) : null}

            {complaints.isSuccess && rows.length > 0 ? (
              <>
                <Reveal index={2}>
                  <ComplaintCountTiles counts={counts} filter={filter} fmt={fmt} onPick={pickFilter} />
                </Reveal>

                <Reveal index={3}>
                  <View style={styles.group}>
                    <GlassSectionTitle>{t("complaints.list.title")}</GlassSectionTitle>
                    <ComplaintSearchRow
                      search={search}
                      onSearch={setSearch}
                      filterCount={extraFilters}
                      onOpenFilters={() => setFilterOpen(true)}
                    />
                    <SegmentedControl
                      options={segments}
                      value={filter}
                      onChange={setFilter}
                      accessibilityLabel={t("complaints.list.filterLabel")}
                    />
                    {visible.length === 0 ? (
                      <FrostCard>
                        <EmptyState
                          icon={Search}
                          title={t("complaints.list.noneForFilter")}
                          action={isFiltered ? { label: t("complaints.filters.clearAll"), onPress: clearAll } : undefined}
                          isCompact
                        />
                      </FrostCard>
                    ) : (
                      <ComplaintGlassList complaints={visible} fmt={fmt} onOpen={openDetail} />
                    )}
                    {rows.length >= MY_COMPLAINTS_LIMIT ? (
                      <Text style={[styles.limitNote, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.4}>
                        {t("complaints.list.limitNote", { count: MY_COMPLAINTS_LIMIT })}
                      </Text>
                    ) : null}
                  </View>
                </Reveal>
              </>
            ) : null}
          </>
        )}
      </GlassScreen>
      <ComplaintFilterSheet
        isOpen={isFilterOpen}
        onOpenChange={setFilterOpen}
        filters={listFilters}
        onApply={setListFilters}
        categories={categories}
      />
    </>
  );
}

/** Web gates this route until KYC is verified (src/lib/kyc.ts): the screen never mounts. */
export default function StudentComplaintsRoute() {
  return (
    <StudentKycGate header={<ComplaintsHeader />}>
      <StudentComplaintsScreen />
    </StudentKycGate>
  );
}

const styles = StyleSheet.create({
  group: { gap: 12 },
  limitNote: { fontSize: 10.8, lineHeight: 15.2, textAlign: "center" },
});
