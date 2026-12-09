/**
 * Student Complaints tab (Phase 2; web student.complaints.index.tsx +
 * StudentComplaintsHomeScreen / MyComplaintsScreen).
 *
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
import {
  CircleAlert,
  CircleCheck,
  CircleDot,
  Clock,
  Eye,
  LifeBuoy,
  ListFilter,
  MessageSquareWarning,
  Plus,
  Search,
  X,
} from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import {
  Banner,
  Button,
  Card,
  EmptyState,
  ListSeparator,
  Reveal,
  Screen,
  SectionHeader,
  SegmentedControl,
  SkeletonCard,
  SkeletonListRow,
  StatTile,
  Text,
  TextInputField,
} from "@/design";
import { ComplaintFilterSheet, ComplaintListRow } from "@/features/complaints/components";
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
import { useFormatters } from "@/lib/format";
import { usePropertyToday } from "@/lib/property-time";
import { studentStack } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";
import { useCSSColor } from "@/theme/use-theme-colors";

function ComplaintsSkeleton() {
  const { t } = useTranslation();
  return (
    <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <SkeletonCard lines={1} />
      <View className="overflow-hidden rounded-card border border-border bg-card">
        <SkeletonListRow />
        <SkeletonListRow />
        <SkeletonListRow />
      </View>
    </View>
  );
}

function StudentComplaintsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const muted = useCSSColor("mutedForeground");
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

  const openNew = (extra?: { category?: string; topic?: string }) =>
    router.push({ pathname: studentStack.complaintNew, params: extra ?? {} });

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
          (c) =>
            matchesComplaintFilter(c.status, filter) &&
            matchesComplaintSearch(c, search) &&
            matchesListFilters(c, listFilters),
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

  if (student.isLoading) {
    return (
      <Screen>
        <ComplaintsSkeleton />
      </Screen>
    );
  }

  const isFiltered = filter !== "all" || search.trim().length > 0 || extraFilters > 0;

  return (
    <>
      <Screen
        refreshing={complaints.isRefetching}
        onRefresh={() => void complaints.refetch()}
        contentClassName="gap-5"
      >
        <Reveal index={0}>
          <Text variant="subhead" color="muted" className="px-1">
            {t("complaints.list.intro")}
          </Text>
        </Reveal>

        {!s ? (
          <EmptyState
            icon={CircleAlert}
            title={t("complaints.noRecordTitle")}
            description={t("student.noStudentRecord")}
          />
        ) : (
          <>
            <Reveal index={1}>
              <View className="gap-3">
                <View className="flex-row gap-3">
                  {canRaise ? (
                    <View className="flex-1">
                      <Button
                        label={t("complaints.newCta")}
                        icon={Plus}
                        size="lg"
                        isFullWidth
                        haptic="impact"
                        onPress={() => openNew()}
                      />
                    </View>
                  ) : null}
                  <View className={canRaise ? undefined : "flex-1"}>
                    <Button
                      label={t("complaints.helpCta")}
                      icon={LifeBuoy}
                      size="lg"
                      variant="outline"
                      isFullWidth={!canRaise}
                      onPress={() => router.push(studentStack.complaintHelp)}
                    />
                  </View>
                </View>
                {!permissions.isLoading && !canWrite ? (
                  <Banner tone="neutral" icon={Eye} description={t("complaints.viewOnly")} />
                ) : null}
              </View>
            </Reveal>

            {complaints.isLoading ? <ComplaintsSkeleton /> : null}

            {complaints.isError && !complaints.data ? (
              <Card>
                <EmptyState
                  icon={CircleAlert}
                  tone="danger"
                  title={t("complaints.list.loadErrorTitle")}
                  description={t("complaints.list.loadErrorBody")}
                  action={{ label: t("common.retry"), onPress: () => void complaints.refetch() }}
                  isCompact
                />
              </Card>
            ) : null}

            {complaints.isSuccess && rows.length === 0 ? (
              <Reveal index={2}>
                <Card>
                  <EmptyState
                    icon={MessageSquareWarning}
                    tone="brand"
                    title={t("complaints.list.emptyTitle")}
                    description={canRaise ? t("complaints.list.emptyBody") : t("complaints.list.emptyViewOnly")}
                    action={canRaise ? { label: t("complaints.newCta"), onPress: () => openNew() } : undefined}
                    isCompact
                  />
                </Card>
              </Reveal>
            ) : null}

            {complaints.isSuccess && rows.length > 0 ? (
              <>
                <Reveal index={2}>
                  <View className="flex-row gap-3">
                    <View className="flex-1">
                      <StatTile
                        icon={CircleDot}
                        tone="info"
                        label={t("complaints.list.open")}
                        value={fmt.count(counts.open)}
                        onPress={() => pickFilter("open")}
                        accessibilityHint={t("complaints.list.countHint")}
                      />
                    </View>
                    <View className="flex-1">
                      <StatTile
                        icon={Clock}
                        tone="warning"
                        label={t("complaints.list.inProgress")}
                        value={fmt.count(counts.in_progress)}
                        onPress={() => pickFilter("in_progress")}
                        accessibilityHint={t("complaints.list.countHint")}
                      />
                    </View>
                    <View className="flex-1">
                      <StatTile
                        icon={CircleCheck}
                        tone="success"
                        label={t("complaints.list.resolved")}
                        value={fmt.count(counts.resolved)}
                        onPress={() => pickFilter("resolved")}
                        accessibilityHint={t("complaints.list.countHint")}
                      />
                    </View>
                  </View>
                </Reveal>

                <Reveal index={3}>
                  <View className="gap-3">
                    <SectionHeader title={t("complaints.list.title")} />
                    <View className="flex-row items-end gap-2">
                      <View className="flex-1">
                        <TextInputField
                          label={t("complaints.list.searchLabel")}
                          placeholder={t("complaints.list.searchPlaceholder")}
                          value={search}
                          onChangeText={setSearch}
                          returnKeyType="search"
                          autoCorrect={false}
                          leading={<Search size={18} color={muted} strokeWidth={2} />}
                          trailing={
                            search ? (
                              <Pressable
                                onPress={() => setSearch("")}
                                accessibilityRole="button"
                                accessibilityLabel={t("common.clear")}
                                hitSlop={8}
                                className="items-center justify-center"
                                style={{ width: 36, height: 36 }}
                              >
                                <X size={16} color={muted} strokeWidth={2} />
                              </Pressable>
                            ) : undefined
                          }
                        />
                      </View>
                      <Button
                        label={
                          extraFilters > 0
                            ? t("complaints.filters.openCount", { count: extraFilters })
                            : t("complaints.filters.open")
                        }
                        icon={ListFilter}
                        variant={extraFilters > 0 ? "secondary" : "outline"}
                        onPress={() => setFilterOpen(true)}
                      />
                    </View>
                    <SegmentedControl
                      options={segments}
                      value={filter}
                      onChange={setFilter}
                      accessibilityLabel={t("complaints.list.filterLabel")}
                    />
                    {visible.length === 0 ? (
                      <Card>
                        <EmptyState
                          icon={Search}
                          title={t("complaints.list.noneForFilter")}
                          action={
                            isFiltered
                              ? {
                                  label: t("complaints.filters.clearAll"),
                                  onPress: () => {
                                    setFilter("all");
                                    setSearch("");
                                    setListFilters(DEFAULT_LIST_FILTERS);
                                  },
                                }
                              : undefined
                          }
                          isCompact
                        />
                      </Card>
                    ) : (
                      <Card padded={false}>
                        {visible.map((c, i) => (
                          <View key={c.id}>
                            {i > 0 ? <ListSeparator /> : null}
                            <ComplaintListRow complaint={c} fmt={fmt} onPress={() => openDetail(c.id)} />
                          </View>
                        ))}
                      </Card>
                    )}
                    {rows.length >= MY_COMPLAINTS_LIMIT ? (
                      <Text variant="footnote" color="muted" className="text-center">
                        {t("complaints.list.limitNote", { count: MY_COMPLAINTS_LIMIT })}
                      </Text>
                    ) : null}
                  </View>
                </Reveal>
              </>
            ) : null}
          </>
        )}
      </Screen>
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
    <StudentKycGate>
      <StudentComplaintsScreen />
    </StudentKycGate>
  );
}
