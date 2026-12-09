/**
 * Parent Complaints (V2-PLAN §4: a Home quick action + Profile & Settings
 * row on mobile, not a tab; web /parent/complaints = ParentComplaintsScreen),
 * for the SELECTED linked child only. Needs the link's `can_view_complaints`
 * (the flag `complaints parent read` checks); "not shared" otherwise.
 *
 * - Child strip (whose complaints these are, Switch).
 * - Hero: one glance at where things stand (the hostel is waiting on the
 *   child → past the target time → being worked on → all sorted → nothing
 *   raised), with Raise a complaint (`can_create_complaints`, web) and
 *   Categories & help. View-only note when raising is off (web).
 * - Open / In progress / Resolved counts that act as filters, search
 *   (title, category, number), status segments (Cancelled only when one
 *   exists), filter sheet (priority, category, sort); rows → detail.
 * - Live: `complaints` realtime for this child (RLS-filtered) and COMPLAINT_*
 *   notifications refresh it; pull to refresh; skeleton / error / empty.
 * - Links: `?complaintId=` (notifications) pushes that complaint once, even
 *   before the flag check, so a complaint of a sibling (payload without
 *   `student_id`) can switch child on the detail. `?new=1[&category=]`
 *   (Home "Raise a complaint") opens the form once when allowed.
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
import { useEffect, useMemo, useRef, useState } from "react";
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
  StatTile,
  StatusHero,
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
import {
  isValidComplaintId,
  MY_COMPLAINTS_LIMIT,
  useComplaintsRealtime,
  useMyComplaints,
} from "@/features/complaints/queries";
import { ChildContextBar } from "@/features/parent/ChildContextBar";
import {
  childFirstName,
  complaintsHeroState,
  ParentComplaintsSkeleton,
} from "@/features/parent/complaints";
import { ParentNotSharedScreen, ParentScopeGate } from "@/features/parent/ParentScopeGate";
import type { ParentScope } from "@/features/parent/scope";
import { useFormatters } from "@/lib/format";
import type { ParentChild } from "@/lib/parent";
import { usePropertyToday } from "@/lib/property-time";
import { parentStack } from "@/lib/routes";
import { useCSSColor } from "@/theme/use-theme-colors";

function ParentComplaints({ child, scope }: { child: ParentChild; scope: ParentScope }) {
  const { t } = useTranslation();
  const router = useRouter();
  const muted = useCSSColor("mutedForeground");
  const params = useLocalSearchParams<{ new?: string; category?: string }>();
  const studentId = child.student_id;
  const name = childFirstName(child);
  const canRaise = child.can_create_complaints;
  const { tz } = usePropertyToday(child.property_id);
  const fmt = useFormatters(tz);
  const complaints = useMyComplaints(studentId);
  useComplaintsRealtime(studentId);

  const [filter, setFilter] = useState<ComplaintFilter>("all");
  const [search, setSearch] = useState("");
  const [listFilters, setListFilters] = useState<ComplaintListFilters>(DEFAULT_LIST_FILTERS);
  const [isFilterOpen, setFilterOpen] = useState(false);

  const openNew = (category?: string) =>
    router.push({ pathname: parentStack.complaintNew, params: category ? { category } : {} });
  const openDetail = (id: string) => router.push({ pathname: parentStack.complaintDetail, params: { id } });

  // Home "Raise a complaint" (?new=1): open the form once, only when allowed.
  const appliedNew = useRef(false);
  useEffect(() => {
    if (params.new !== "1" || appliedNew.current) return;
    appliedNew.current = true;
    const category = typeof params.category === "string" ? params.category : undefined;
    router.setParams({ new: undefined, category: undefined });
    if (canRaise) router.push({ pathname: parentStack.complaintNew, params: category ? { category } : {} });
  }, [canRaise, params.category, params.new, router]);

  const rows = useMemo(() => complaints.data ?? [], [complaints.data]);
  const counts = useMemo(() => countComplaintsByFilter(rows), [rows]);
  const categories = useMemo(() => categoryOptions(rows), [rows]);
  const hero = useMemo(() => complaintsHeroState(rows, name, t), [name, rows, t]);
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
  const isFiltered = filter !== "all" || search.trim().length > 0 || extraFilters > 0;

  const segments = [
    { value: "all" as const, label: t("complaints.list.all") },
    { value: "open" as const, label: t("complaints.list.open") },
    { value: "in_progress" as const, label: t("complaints.list.inProgress") },
    { value: "resolved" as const, label: t("complaints.list.resolved") },
    ...(counts.cancelled > 0 ? [{ value: "cancelled" as const, label: t("complaints.list.cancelled") }] : []),
  ];
  const pickFilter = (next: ComplaintFilter) => setFilter((cur) => (cur === next ? "all" : next));
  const clearFilters = () => {
    setFilter("all");
    setSearch("");
    setListFilters(DEFAULT_LIST_FILTERS);
  };

  return (
    <>
      <Screen
        refreshing={complaints.isRefetching || scope.isRefetching}
        onRefresh={() => {
          scope.refetch();
          void complaints.refetch();
        }}
        contentClassName="gap-5"
      >
        <Reveal index={0}>
          <ChildContextBar child={child} scope={scope} />
        </Reveal>

        <Reveal index={1}>
          <StatusHero
            isLoading={complaints.isLoading}
            loadingLabel={t("common.loading")}
            stateKey={hero.key}
            tone={hero.tone}
            icon={hero.icon}
            title={hero.title}
            description={hero.description}
          >
            <View className="flex-row gap-3">
              {canRaise ? (
                <View className="flex-1">
                  <Button
                    label={t("parentComplaints.raiseCta")}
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
                  label={canRaise ? t("parentComplaints.helpShort") : t("complaints.helpCta")}
                  icon={LifeBuoy}
                  size="lg"
                  variant="outline"
                  isFullWidth={!canRaise}
                  accessibilityLabel={t("complaints.helpCta")}
                  onPress={() => router.push(parentStack.complaintHelp)}
                />
              </View>
            </View>
          </StatusHero>
        </Reveal>

        {!canRaise ? <Banner tone="neutral" icon={Eye} description={t("parentComplaints.viewOnly")} /> : null}

        {complaints.isLoading ? <ParentComplaintsSkeleton /> : null}

        {complaints.isError && !complaints.data ? (
          <Card>
            <EmptyState
              icon={CircleAlert}
              tone="danger"
              title={t("parentComplaints.loadErrorTitle")}
              description={t("parentScope.error.body")}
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
                title={t("parentComplaints.emptyTitle")}
                description={
                  canRaise ? t("parentComplaints.emptyBody", { name }) : t("parentComplaints.emptyViewOnly", { name })
                }
                action={canRaise ? { label: t("parentComplaints.raiseCta"), onPress: () => openNew() } : undefined}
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
                <SectionHeader title={t("parentComplaints.listTitle", { name })} />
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
                            style={{ width: 44, height: 44 }}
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
                      action={isFiltered ? { label: t("complaints.filters.clearAll"), onPress: clearFilters } : undefined}
                      isCompact
                    />
                  </Card>
                ) : (
                  <Card padded={false}>
                    {visible.map((c, i) => (
                      <View key={c.id}>
                        {i > 0 ? <ListSeparator /> : null}
                        <ComplaintListRow complaint={c} fmt={fmt} audience="parent" onPress={() => openDetail(c.id)} />
                      </View>
                    ))}
                  </Card>
                )}
                {rows.length >= MY_COMPLAINTS_LIMIT ? (
                  <Text variant="footnote" color="muted" className="text-center">
                    {t("parentComplaints.limitNote", { count: MY_COMPLAINTS_LIMIT })}
                  </Text>
                ) : null}
              </View>
            </Reveal>
          </>
        ) : null}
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

/**
 * `?complaintId=` from a notification: push the detail once. Runs outside
 * the `can_view_complaints` check, because the complaint may be a SIBLING's
 * (the detail switches child, then gates on that child's flag).
 */
function ComplaintLinkForwarder() {
  const router = useRouter();
  const params = useLocalSearchParams<{ complaintId?: string; owner?: string }>();
  const id = typeof params.complaintId === "string" ? params.complaintId : null;
  const owner = typeof params.owner === "string" && params.owner ? params.owner : null;
  const applied = useRef<string | null>(null);
  useEffect(() => {
    if (!id || applied.current === id) return;
    applied.current = id;
    router.setParams({ complaintId: undefined, owner: undefined });
    // The one-shot owner token travels with the link (a sibling's complaint).
    if (isValidComplaintId(id)) {
      router.push({ pathname: parentStack.complaintDetail, params: owner ? { id, owner } : { id } });
    }
  }, [id, owner, router]);
  return null;
}

export default function ParentComplaintsScreen() {
  return (
    <ParentScopeGate>
      {(child, scope) => (
        <>
          <ComplaintLinkForwarder />
          {child.can_view_complaints ? (
            <ParentComplaints key={child.student_id} child={child} scope={scope} />
          ) : (
            <ParentNotSharedScreen child={child} scope={scope} />
          )}
        </>
      )}
    </ParentScopeGate>
  );
}
