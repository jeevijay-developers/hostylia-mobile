/**
 * Warden Complaints — filtered list + bottom-sheet detail for
 * status workflow, resolution notes, and comment thread.
 */
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  BottomSheet,
  Select,
} from "heroui-native";
import { useBottomSheetAwareHandlers } from "heroui-native/hooks";
import { MessageSquareWarning } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EmptyState } from "@/components/EmptyState";
import { BlurredBottomSheetOverlay } from "@/components/ui/BlurredOverlays";
import { WardenScreenChrome } from "@/components/warden/WardenScreenChrome";
import { WardenFilterSelect, WardenSearchBar } from "@/components/warden/ui";
import {
  WardenComplaintListSkeleton,
  WardenCommentsSkeleton,
} from "@/components/warden/WardenSkeletons";
import { useAppToast } from "@/hooks/use-app-toast";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  useComplaints,
  useComplaintCategories,
  useComplaintComments,
  slaMeta,
  PENDING_COMPLAINT_STATUSES,
  WARDEN_STATUS_OPTIONS,
  type ComplaintWithRelations,
  type ComplaintCommentWithAuthor,
} from "@/lib/complaint";
import { useMyStaffProperty, useWardenPermissions } from "@/lib/staff-scope";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";
import { useThemeColors } from "@/theme/use-theme-colors";

// ── Priority + status helpers ─────────────────────────────────────────────────

type ThemeColors = ReturnType<typeof useThemeColors>;

function priorityColor(priority: string, colors: ThemeColors): string {
  if (priority === "URGENT" || priority === "HIGH") return colors.destructive;
  if (priority === "MEDIUM") return colors.warning;
  return colors.mutedForeground;
}

function statusColor(status: string, colors: ThemeColors): string {
  if (["RESOLVED", "CLOSED"].includes(status)) return colors.success;
  if (PENDING_COMPLAINT_STATUSES.includes(status)) return colors.warning;
  if (status === "CANCELLED") return colors.mutedForeground;
  return colors.info;
}

function statusBg(status: string, colors: ThemeColors): string {
  if (["RESOLVED", "CLOSED"].includes(status)) return colors.successSoft;
  if (PENDING_COMPLAINT_STATUSES.includes(status)) return colors.warningSoft;
  if (status === "CANCELLED") return colors.muted;
  if (status === "REJECTED") return colors.destructiveSoft;
  return colors.infoSoft;
}

function formatStatusLabel(status: string) {
  return status.replace(/_/g, " ");
}

// ── Complaint list card ───────────────────────────────────────────────────────

function ComplaintCard({
  complaint,
  onOpen,
}: {
  complaint: ComplaintWithRelations;
  onOpen: () => void;
}) {
  const colors = useThemeColors();
  const sla = slaMeta(complaint);
  const slaColor =
    sla.tone === "breach"
      ? colors.destructive
      : sla.tone === "warn"
        ? colors.warning
        : sla.tone === "ok"
          ? colors.success
          : colors.mutedForeground;

  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      className="mx-4 mb-3 rounded-2xl border border-border bg-card p-4"
    >
      <View className="mb-1.5 flex-row items-start justify-between">
        <Text className="font-mono text-xs text-muted-foreground">
          {complaint.complaint_number}
        </Text>
        <View className="flex-row items-center gap-1.5">
          <View
            className="h-2 w-2 rounded-full"
            style={{ backgroundColor: priorityColor(complaint.priority, colors) }}
          />
          <Text
            style={{
              color: priorityColor(complaint.priority, colors),
              fontSize: 11,
              fontWeight: "600",
            }}
          >
            {complaint.priority}
          </Text>
        </View>
      </View>

      <Text className="mb-1 text-sm font-semibold text-foreground" numberOfLines={2}>
        {complaint.title}
      </Text>

      {complaint.students ? (
        <Text className="mb-2 text-xs text-muted-foreground" numberOfLines={1}>
          {complaint.students.full_name}
          {complaint.rooms?.room_number ? ` · Room ${complaint.rooms.room_number}` : ""}
          {complaint.blocks?.name ? ` · ${complaint.blocks.name}` : ""}
        </Text>
      ) : null}

      <View className="flex-row items-center justify-between">
        <View
          className="rounded-full px-2.5 py-1"
          style={{ backgroundColor: statusBg(complaint.status, colors) }}
        >
          <Text
            style={{
              color: statusColor(complaint.status, colors),
              fontSize: 11,
              fontWeight: "600",
            }}
          >
            {formatStatusLabel(complaint.status)}
          </Text>
        </View>
        <Text style={{ color: slaColor, fontSize: 11 }}>{sla.label}</Text>
      </View>
    </Pressable>
  );
}

// ── Complaint Detail Bottom Sheet ─────────────────────────────────────────────

function ComplaintDetailSheet({
  complaint,
  userId,
  canUpdate,
  onClose,
}: {
  complaint: ComplaintWithRelations;
  userId: string | null;
  canUpdate: boolean;
  onClose: () => void;
}) {
  return (
    <BottomSheet
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <BottomSheet.Portal>
        <BlurredBottomSheetOverlay />
        <BottomSheet.Content
          snapPoints={["88%"]}
          enableDynamicSizing={false}
          enableOverDrag={false}
          keyboardBehavior="extend"
          contentContainerClassName="h-full"
        >
          <ComplaintDetailSheetBody
            complaint={complaint}
            userId={userId}
            canUpdate={canUpdate}
          />
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}

function ComplaintDetailSheetBody({
  complaint,
  userId,
  canUpdate,
}: {
  complaint: ComplaintWithRelations;
  userId: string | null;
  canUpdate: boolean;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const qc = useQueryClient();
  const toast = useAppToast();
  const sheetHandlers = useBottomSheetAwareHandlers();
  const [status, setStatus] = useState(complaint.status);
  const [savedStatus, setSavedStatus] = useState(complaint.status);
  const [resolutionSummary, setResolutionSummary] = useState(
    complaint.resolution_summary ?? "",
  );
  const [savedResolution, setSavedResolution] = useState(
    complaint.resolution_summary ?? "",
  );
  const [commentBody, setCommentBody] = useState("");
  const commentsQ = useComplaintComments(complaint.id);

  const statusOptions = Array.from(new Set([complaint.status, ...WARDEN_STATUS_OPTIONS]));
  const selectedStatusOption = {
    value: status,
    label: formatStatusLabel(status),
  };

  const statusUnchanged =
    status === savedStatus &&
    (status !== "RESOLVED" ||
      resolutionSummary.trim() === savedResolution.trim());

  const updateStatusMut = useMutation({
    mutationFn: async () => {
      if (!canUpdate) throw new Error(t("warden.noPermission"));
      if (status === "RESOLVED") {
        if (!resolutionSummary.trim()) {
          throw new Error(t("warden.complaintsScreen.resolutionRequired"));
        }
        const { error } = await supabase
          .from("complaints")
          .update({
            status: "RESOLVED",
            resolution_summary: resolutionSummary.trim(),
            resolved_by: userId,
          })
          .eq("id", complaint.id);
        if (error) throw new Error(error.message);
      } else {
        const { error } = await supabase
          .from("complaints")
          .update({ status })
          .eq("id", complaint.id);
        if (error) throw new Error(error.message);
      }
    },
    onSuccess: () => {
      setSavedStatus(status);
      setSavedResolution(resolutionSummary.trim());
      toast.show({
        variant: "success",
        label: t("warden.complaintsScreen.updated"),
        description: t("warden.complaintsScreen.updatedMessage"),
      });
      void qc.invalidateQueries({ queryKey: ["complaints"] });
    },
    onError: (e) =>
      toast.show({
        variant: "danger",
        label: t("common.error"),
        description: (e as Error).message,
      }),
  });

  const addCommentMut = useMutation({
    mutationFn: async () => {
      if (!commentBody.trim()) {
        throw new Error(t("warden.complaintsScreen.commentRequired"));
      }
      if (!userId) throw new Error(t("warden.profile.notAuthenticated"));
      const { error } = await supabase.from("complaint_comments").insert({
        complaint_id: complaint.id,
        tenant_id: complaint.tenant_id,
        property_id: complaint.property_id,
        author_user_id: userId,
        body: commentBody.trim(),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      setCommentBody("");
      void qc.invalidateQueries({ queryKey: ["complaint-comments", complaint.id] });
    },
    onError: (e) =>
      toast.show({
        variant: "danger",
        label: t("common.error"),
        description: (e as Error).message,
      }),
  });

  const isSaveDisabled =
    updateStatusMut.isPending || statusUnchanged;

  return (
    <>
      <BottomSheet.Close />
      <BottomSheet.Title>{complaint.complaint_number}</BottomSheet.Title>
      <BottomSheetScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: 40 }}
      >
        <Text className="mb-1 text-lg font-semibold text-foreground">
          {complaint.title}
        </Text>
        <Text className="mb-3 text-sm text-muted-foreground">
          {complaint.description}
        </Text>

        <View className="mb-4 flex-row flex-wrap gap-2">
          <View className="rounded-full bg-default px-2.5 py-1">
            <Text className="text-xs text-muted-foreground">
              {complaint.complaint_categories?.name ??
                t("warden.complaintsScreen.uncategorised")}
            </Text>
          </View>
          <View
            className="rounded-full px-2.5 py-1"
            style={{ backgroundColor: colors.warningSoft }}
          >
            <Text
              style={{
                color: priorityColor(complaint.priority, colors),
                fontSize: 12,
              }}
            >
              {complaint.priority}
            </Text>
          </View>
        </View>

        {complaint.students ? (
          <View className="mb-4 rounded-xl border border-border bg-card p-3">
            <Text className="text-sm font-semibold text-foreground">
              {complaint.students.full_name}
            </Text>
            <Text className="mt-0.5 text-xs text-muted-foreground">
              {complaint.students.admission_number}
              {complaint.rooms?.room_number
                ? ` · Room ${complaint.rooms.room_number}`
                : ""}
              {complaint.blocks?.name ? ` · ${complaint.blocks.name}` : ""}
            </Text>
          </View>
        ) : null}

        <View className="mb-4 rounded-xl border border-border bg-card p-4">
          <Text className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("warden.complaintsScreen.updateStatus")}
          </Text>
          {canUpdate ? (
            <>
              <Select
                presentation="bottom-sheet"
                value={selectedStatusOption}
                onValueChange={(option) => {
                  if (!option || Array.isArray(option)) return;
                  setStatus(option.value);
                }}
              >
                <Select.Trigger className="w-full min-h-11 rounded-xl border border-border bg-background px-3">
                  <Select.Value
                    placeholder={t("warden.complaintsScreen.statusFilter")}
                  />
                  <Select.TriggerIndicator />
                </Select.Trigger>
                <Select.Portal>
                  <Select.Overlay className="bg-default-soft" />
                  <Select.Content
                    presentation="bottom-sheet"
                    snapPoints={["45%"]}
                  >
                    <Select.Close />
                    <Select.ListLabel>
                      {t("warden.complaintsScreen.statusFilter")}
                    </Select.ListLabel>
                    {statusOptions.map((s) => (
                      <Select.Item
                        key={s}
                        value={s}
                        label={formatStatusLabel(s)}
                      />
                    ))}
                  </Select.Content>
                </Select.Portal>
              </Select>

              {status === "RESOLVED" ? (
                <TextInput
                  className="mt-3 min-h-20 rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
                  placeholder={t(
                    "warden.complaintsScreen.resolutionPlaceholder",
                  )}
                  placeholderTextColor={colors.mutedForeground}
                  value={resolutionSummary}
                  onChangeText={setResolutionSummary}
                  onFocus={sheetHandlers.onFocus}
                  onBlur={sheetHandlers.onBlur}
                  multiline
                  numberOfLines={3}
                />
              ) : null}

              <Pressable
                onPress={() => updateStatusMut.mutate()}
                disabled={isSaveDisabled}
                accessibilityRole="button"
                accessibilityState={{ disabled: isSaveDisabled }}
                className="mt-3 min-h-11 items-center justify-center rounded-xl bg-primary"
                style={{ opacity: isSaveDisabled ? 0.5 : 1 }}
              >
                {updateStatusMut.isPending ? (
                  <ActivityIndicator
                    size="small"
                    color={colors.primaryForeground}
                  />
                ) : (
                  <Text className="text-sm font-semibold text-primary-foreground">
                    {t("warden.complaintsScreen.saveStatus")}
                  </Text>
                )}
              </Pressable>
            </>
          ) : (
            <Text className="text-sm text-muted-foreground">
              {t("warden.noPermission")}
            </Text>
          )}
        </View>

        <View className="rounded-xl border border-border bg-card p-4">
          <Text className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t("warden.complaintsScreen.comments")}
          </Text>
          {commentsQ.isLoading ? <WardenCommentsSkeleton /> : null}
          {(commentsQ.data ?? []).map((c) => (
            <CommentRow key={c.id} comment={c} />
          ))}
          {!commentsQ.isLoading && (commentsQ.data ?? []).length === 0 ? (
            <Text className="text-xs text-muted-foreground">
              {t("warden.complaintsScreen.noComments")}
            </Text>
          ) : null}
          <View className="mt-3 flex-row gap-2">
            <TextInput
              className="min-h-11 flex-1 rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
              placeholder={t("warden.complaintsScreen.commentPlaceholder")}
              placeholderTextColor={colors.mutedForeground}
              value={commentBody}
              onChangeText={setCommentBody}
              onFocus={sheetHandlers.onFocus}
              onBlur={sheetHandlers.onBlur}
            />
            <Pressable
              onPress={() => addCommentMut.mutate()}
              disabled={addCommentMut.isPending || !commentBody.trim()}
              accessibilityRole="button"
              className="min-h-11 items-center justify-center rounded-xl bg-primary px-4"
              style={{ opacity: !commentBody.trim() ? 0.5 : 1 }}
            >
              {addCommentMut.isPending ? (
                <ActivityIndicator
                  size="small"
                  color={colors.primaryForeground}
                />
              ) : (
                <Text className="text-sm font-semibold text-primary-foreground">
                  {t("warden.complaintsScreen.post")}
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </BottomSheetScrollView>
    </>
  );
}

function CommentRow({ comment }: { comment: ComplaintCommentWithAuthor }) {
  return (
    <View className="mb-3 rounded-xl bg-default p-3">
      <View className="mb-1 flex-row items-center justify-between">
        <Text className="text-xs font-semibold text-foreground">
          {comment.profiles?.full_name ?? "Staff"}
        </Text>
        <Text className="text-xs text-muted-foreground">
          {new Date(comment.created_at).toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
          })}
        </Text>
      </View>
      <Text className="text-sm text-foreground">{comment.body}</Text>
    </View>
  );
}

// ── Filter options ────────────────────────────────────────────────────────────

const STATUS_FILTER_OPTIONS = [
  "ALL",
  "OPEN",
  "IN_PROGRESS",
  "WAITING_FOR_STUDENT",
  "RESOLVED",
  "CLOSED",
] as const;
const PRIORITY_FILTER_OPTIONS = [
  "ALL",
  "URGENT",
  "HIGH",
  "MEDIUM",
  "LOW",
] as const;

// ── Main Screen ───────────────────────────────────────────────────────────────

export default function WardenComplaintsScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const propQ = useMyStaffProperty(userId);
  const propertyId = propQ.data ?? null;

  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 300);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [activeComplaint, setActiveComplaint] =
    useState<ComplaintWithRelations | null>(null);

  const complaintsQ = useComplaints({ propertyId });
  const categoriesQ = useComplaintCategories(propertyId);
  const permissions = useWardenPermissions();
  const canUpdate = permissions.can("complaints");

  const statusFilterOptions = useMemo(
    () =>
      STATUS_FILTER_OPTIONS.map((s) => ({
        value: s,
        label:
          s === "ALL"
            ? t("warden.complaintsScreen.all")
            : formatStatusLabel(s),
      })),
    [t],
  );

  const complexityFilterOptions = useMemo(
    () =>
      PRIORITY_FILTER_OPTIONS.map((p) => ({
        value: p,
        label:
          p === "ALL"
            ? t("warden.complaintsScreen.all")
            : t(`warden.complaintsScreen.priority.${p}`, {
                defaultValue: p,
              }),
      })),
    [t],
  );

  const typeFilterOptions = useMemo(
    () => [
      {
        value: "ALL",
        label: t("warden.complaintsScreen.all"),
      },
      ...(categoriesQ.data ?? []).map((category) => ({
        value: category.id,
        label: category.name,
      })),
    ],
    [categoriesQ.data, t],
  );

  const list = useMemo(() => {
    let l = complaintsQ.data ?? [];
    if (statusFilter !== "ALL") l = l.filter((c) => c.status === statusFilter);
    if (priorityFilter !== "ALL") {
      l = l.filter((c) => c.priority === priorityFilter);
    }
    if (categoryFilter !== "ALL") {
      l = l.filter((c) => c.category_id === categoryFilter);
    }
    const q = debouncedSearch.trim().toLowerCase();
    if (q) {
      l = l.filter(
        (c) =>
          c.complaint_number.toLowerCase().includes(q) ||
          (c.students?.full_name ?? "").toLowerCase().includes(q) ||
          (c.rooms?.room_number ?? "").toLowerCase().includes(q) ||
          c.title.toLowerCase().includes(q),
      );
    }
    return [...l].sort(
      (a, b) =>
        new Date(a.sla_due_at).getTime() - new Date(b.sla_due_at).getTime(),
    );
  }, [
    categoryFilter,
    complaintsQ.data,
    debouncedSearch,
    priorityFilter,
    statusFilter,
  ]);

  const filtersActive =
    debouncedSearch.trim() ||
    statusFilter !== "ALL" ||
    priorityFilter !== "ALL" ||
    categoryFilter !== "ALL";

  return (
    <WardenScreenChrome>
      <View className="px-4 pb-3 pt-3">
        <WardenSearchBar
          value={search}
          onChangeText={setSearch}
          placeholder={t("warden.complaintsScreen.searchPlaceholder")}
        />
      </View>

      <View className="gap-2 border-b border-border bg-card px-4 pb-3">
        <View className="flex-row gap-2">
          <WardenFilterSelect
            label={t("warden.complaintsScreen.statusFilter")}
            value={statusFilter}
            onChange={setStatusFilter}
            options={statusFilterOptions}
            placeholder={t("warden.complaintsScreen.all")}
          />
          <WardenFilterSelect
            label={t("warden.complaintsScreen.complexityFilter")}
            value={priorityFilter}
            onChange={setPriorityFilter}
            options={complexityFilterOptions}
            placeholder={t("warden.complaintsScreen.all")}
          />
        </View>
        <WardenFilterSelect
          label={t("warden.complaintsScreen.typeFilter")}
          value={categoryFilter}
          onChange={setCategoryFilter}
          options={typeFilterOptions}
          placeholder={t("warden.complaintsScreen.all")}
          className="w-full"
        />
      </View>

      {!complaintsQ.isLoading ? (
        <View className="flex-row items-center gap-1.5 border-b border-border bg-default px-4 py-2">
          <MessageSquareWarning
            size={12}
            color={colors.mutedForeground}
            strokeWidth={1.8}
          />
          <Text className="text-xs text-muted-foreground">
            {t("warden.complaintsScreen.count", { count: list.length })}
          </Text>
        </View>
      ) : null}

      {complaintsQ.isLoading ? (
        <View className="flex-1 pt-3">
          <WardenComplaintListSkeleton rows={5} />
        </View>
      ) : null}

      {complaintsQ.error && !complaintsQ.isLoading ? (
        <EmptyState
          title={t("warden.complaintsScreen.loadError")}
          description={(complaintsQ.error as Error).message}
          action={{
            label: t("common.retry"),
            onPress: () => complaintsQ.refetch(),
          }}
        />
      ) : null}

      {!complaintsQ.isLoading && !complaintsQ.error ? (
        <FlatList
          data={list}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ paddingTop: 12, paddingBottom: 100 }}
          renderItem={({ item }) => (
            <ComplaintCard
              complaint={item}
              onOpen={() => setActiveComplaint(item)}
            />
          )}
          ListEmptyComponent={
            <EmptyState
              illustration={
                <MessageSquareWarning
                  size={48}
                  color={colors.mutedForeground}
                  strokeWidth={1.2}
                />
              }
              title={
                filtersActive
                  ? t("warden.complaintsScreen.noMatches")
                  : t("warden.complaintsScreen.empty")
              }
              description={
                filtersActive
                  ? t("warden.complaintsScreen.adjustFilters")
                  : t("warden.complaintsScreen.emptyHint")
              }
            />
          }
        />
      ) : null}

      {activeComplaint ? (
        <ComplaintDetailSheet
          key={activeComplaint.id}
          complaint={activeComplaint}
          userId={userId}
          canUpdate={canUpdate}
          onClose={() => setActiveComplaint(null)}
        />
      ) : null}
    </WardenScreenChrome>
  );
}
