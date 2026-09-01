/**
 * Warden Complaints — filtered list + bottom-sheet-style modal for
 * status workflow, resolution notes, and comment thread.
 * Mirrors web warden.complaints.tsx adapted for React Native.
 */
import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useMutation } from "@tanstack/react-query";
import {
  MessageSquareWarning,
  X,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EmptyState } from "@/components/EmptyState";
import {
  KeyboardAwareField,
  KeyboardAwareScroll,
} from "@/components/ui/KeyboardAwareScroll";
import { WardenScreenChrome } from "@/components/warden/WardenScreenChrome";
import { WardenSearchBar } from "@/components/warden/ui";
import { useResolvedRole } from "@/lib/user-role";
import { useMyStaffProperty, useWardenPermissions } from "@/lib/staff-scope";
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
import { supabase } from "@/lib/supabase";
import {
  WardenComplaintListSkeleton,
  WardenCommentsSkeleton,
} from "@/components/warden/WardenSkeletons";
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

// ── Complaint list card ───────────────────────────────────────────────────────

function ComplaintCard({ complaint, onOpen }: { complaint: ComplaintWithRelations; onOpen: () => void }) {
  const colors = useThemeColors();
  const sla = slaMeta(complaint);
  const slaColor =
    sla.tone === "breach" ? colors.destructive
    : sla.tone === "warn" ? colors.warning
    : sla.tone === "ok" ? colors.success
    : colors.mutedForeground;

  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      className="mx-4 mb-3 rounded-2xl border border-border bg-card p-4"
    >
      {/* Row 1: number + priority */}
      <View className="flex-row items-start justify-between mb-1.5">
        <Text className="text-xs font-mono text-muted-foreground">{complaint.complaint_number}</Text>
        <View className="flex-row items-center gap-1.5">
          <View
            className="rounded-full w-2 h-2"
            style={{ backgroundColor: priorityColor(complaint.priority, colors) }}
          />
          <Text style={{ color: priorityColor(complaint.priority, colors), fontSize: 11, fontWeight: "600" }}>
            {complaint.priority}
          </Text>
        </View>
      </View>

      {/* Title */}
      <Text className="text-sm font-semibold text-foreground mb-1" numberOfLines={2}>
        {complaint.title}
      </Text>

      {/* Student + room */}
      {complaint.students && (
        <Text className="text-xs text-muted-foreground mb-2" numberOfLines={1}>
          {complaint.students.full_name}
          {complaint.rooms?.room_number ? ` · Room ${complaint.rooms.room_number}` : ""}
          {complaint.blocks?.name ? ` · ${complaint.blocks.name}` : ""}
        </Text>
      )}

      {/* Status + SLA */}
      <View className="flex-row items-center justify-between">
        <View className="rounded-full px-2.5 py-1" style={{ backgroundColor: statusBg(complaint.status, colors) }}>
          <Text style={{ color: statusColor(complaint.status, colors), fontSize: 11, fontWeight: "600" }}>
            {complaint.status.replace(/_/g, " ")}
          </Text>
        </View>
        <Text style={{ color: slaColor, fontSize: 11 }}>{sla.label}</Text>
      </View>
    </Pressable>
  );
}

// ── Complaint Detail Modal ────────────────────────────────────────────────────

function ComplaintDetailModal({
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
  const { t } = useTranslation();
  const colors = useThemeColors();
  const qc = useQueryClient();
  const [status, setStatus] = useState(complaint.status);
  const [resolutionSummary, setResolutionSummary] = useState(complaint.resolution_summary ?? "");
  const [commentBody, setCommentBody] = useState("");
  const commentsQ = useComplaintComments(complaint.id);

  const updateStatusMut = useMutation({
    mutationFn: async () => {
      if (!canUpdate) throw new Error(t("warden.noPermission"));
      if (status === "RESOLVED") {
        if (!resolutionSummary.trim()) throw new Error(t("warden.complaintsScreen.resolutionRequired"));
        const { error } = await supabase
          .from("complaints")
          .update({ status: "RESOLVED", resolution_summary: resolutionSummary.trim(), resolved_by: userId })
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
      Alert.alert(t("warden.complaintsScreen.updated"), t("warden.complaintsScreen.updatedMessage"));
      qc.invalidateQueries({ queryKey: ["complaints"] });
    },
    onError: (e) => Alert.alert(t("common.error"), (e as Error).message),
  });

  const addCommentMut = useMutation({
    mutationFn: async () => {
      if (!commentBody.trim()) throw new Error(t("warden.complaintsScreen.commentRequired"));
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
      qc.invalidateQueries({ queryKey: ["complaint-comments", complaint.id] });
    },
    onError: (e) => Alert.alert(t("common.error"), (e as Error).message),
  });

  const statusOptions = Array.from(new Set([complaint.status, ...WARDEN_STATUS_OPTIONS]));

  return (
    <Modal visible animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
      <View className="flex-1 bg-background">
        {/* Modal header */}
        <View className="flex-row items-center justify-between border-b border-border bg-card px-4 py-4">
          <Text className="text-base font-bold text-foreground flex-1" numberOfLines={1}>
            {complaint.complaint_number}
          </Text>
          <Pressable onPress={onClose} accessibilityRole="button" className="h-11 w-11 items-center justify-center">
            <X size={20} color={colors.mutedForeground} strokeWidth={1.8} />
          </Pressable>
        </View>

        <KeyboardAwareScroll
          contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
        >
          {/* Title + description */}
          <Text className="text-lg font-semibold text-foreground mb-1">{complaint.title}</Text>
          <Text className="text-sm text-muted-foreground mb-3" numberOfLines={6}>
            {complaint.description}
          </Text>

          {/* Meta */}
          <View className="flex-row gap-2 mb-4 flex-wrap">
            <View className="rounded-full bg-default px-2.5 py-1">
              <Text className="text-xs text-muted-foreground">
                {complaint.complaint_categories?.name ?? t("warden.complaintsScreen.uncategorised")}
              </Text>
            </View>
            <View
              className="rounded-full px-2.5 py-1"
              style={{ backgroundColor: colors.warningSoft }}
            >
              <Text style={{ color: priorityColor(complaint.priority, colors), fontSize: 12 }}>
                {complaint.priority}
              </Text>
            </View>
          </View>

          {/* Student info */}
          {complaint.students && (
            <View className="rounded-xl border border-border bg-card p-3 mb-4">
              <Text className="text-sm font-semibold text-foreground">
                {complaint.students.full_name}
              </Text>
              <Text className="text-xs text-muted-foreground mt-0.5">
                {complaint.students.admission_number}
                {complaint.rooms?.room_number ? ` · Room ${complaint.rooms.room_number}` : ""}
                {complaint.blocks?.name ? ` · ${complaint.blocks.name}` : ""}
              </Text>
            </View>
          )}

          {/* Status update */}
          <View className="rounded-xl border border-border bg-card p-4 mb-4">
            <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
              {t("warden.complaintsScreen.updateStatus")}
            </Text>
            {canUpdate ? (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <View className="flex-row gap-2">
                    {statusOptions.map((s) => (
                      <Pressable
                        key={s}
                        onPress={() => setStatus(s)}
                        accessibilityRole="radio"
                        accessibilityState={{ checked: status === s }}
                        className="min-h-11 justify-center rounded-full border px-3"
                        style={{
                          backgroundColor: status === s ? statusBg(s, colors) : "transparent",
                          borderColor: status === s ? statusColor(s, colors) : colors.border,
                        }}
                      >
                        <Text
                          style={{
                            color: status === s ? statusColor(s, colors) : colors.mutedForeground,
                            fontSize: 12,
                            fontWeight: status === s ? "600" : "400",
                          }}
                        >
                          {s.replace(/_/g, " ")}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </ScrollView>

                {status === "RESOLVED" && (
                  <KeyboardAwareField>
                    {({ onFocus }) => (
                      <TextInput
                        className="mt-3 min-h-20 rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
                        placeholder={t("warden.complaintsScreen.resolutionPlaceholder")}
                        placeholderTextColor={colors.mutedForeground}
                        value={resolutionSummary}
                        onChangeText={setResolutionSummary}
                        onFocus={onFocus}
                        multiline
                        numberOfLines={3}
                      />
                    )}
                  </KeyboardAwareField>
                )}

                <Pressable
                  onPress={() => updateStatusMut.mutate()}
                  disabled={updateStatusMut.isPending || (status === complaint.status && status !== "RESOLVED")}
                  accessibilityRole="button"
                  className="mt-3 min-h-11 items-center justify-center rounded-xl bg-primary"
                  style={{
                    opacity: updateStatusMut.isPending || (status === complaint.status && status !== "RESOLVED") ? 0.5 : 1,
                  }}
                >
                  {updateStatusMut.isPending ? (
                    <ActivityIndicator size="small" color={colors.primaryForeground} />
                  ) : (
                    <Text className="text-sm font-semibold text-primary-foreground">
                      {t("warden.complaintsScreen.saveStatus")}
                    </Text>
                  )}
                </Pressable>
              </>
            ) : (
              <Text className="text-sm text-muted-foreground">{t("warden.noPermission")}</Text>
            )}
          </View>

          {/* Comments */}
          <View className="rounded-xl border border-border bg-card p-4">
            <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
              {t("warden.complaintsScreen.comments")}
            </Text>
            {commentsQ.isLoading && <WardenCommentsSkeleton />}
            {(commentsQ.data ?? []).map((c) => (
              <CommentRow key={c.id} comment={c} />
            ))}
            {!commentsQ.isLoading && (commentsQ.data ?? []).length === 0 && (
              <Text className="text-xs text-muted-foreground">{t("warden.complaintsScreen.noComments")}</Text>
            )}
            {/* Add comment */}
            <View className="mt-3 flex-row gap-2">
              <KeyboardAwareField className="flex-1">
                {({ onFocus }) => (
                  <TextInput
                    className="rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
                    placeholder={t("warden.complaintsScreen.commentPlaceholder")}
                    placeholderTextColor={colors.mutedForeground}
                    value={commentBody}
                    onChangeText={setCommentBody}
                    onFocus={onFocus}
                  />
                )}
              </KeyboardAwareField>
              <Pressable
                onPress={() => addCommentMut.mutate()}
                disabled={addCommentMut.isPending || !commentBody.trim()}
                accessibilityRole="button"
                className="min-h-11 rounded-xl bg-primary px-4 items-center justify-center"
                style={{ opacity: !commentBody.trim() ? 0.5 : 1 }}
              >
                {addCommentMut.isPending ? (
                  <ActivityIndicator size="small" color={colors.primaryForeground} />
                ) : (
                  <Text className="text-sm font-semibold text-primary-foreground">
                    {t("warden.complaintsScreen.post")}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </KeyboardAwareScroll>
      </View>
    </Modal>
  );
}

function CommentRow({ comment }: { comment: ComplaintCommentWithAuthor }) {
  return (
    <View className="mb-3 rounded-xl bg-default p-3">
      <View className="flex-row items-center justify-between mb-1">
        <Text className="text-xs font-semibold text-foreground">
          {comment.profiles?.full_name ?? "Staff"}
        </Text>
        <Text className="text-xs text-muted-foreground">
          {new Date(comment.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </Text>
      </View>
      <Text className="text-sm text-foreground">{comment.body}</Text>
    </View>
  );
}

// ── Filter bar ────────────────────────────────────────────────────────────────

const STATUS_FILTER_OPTIONS = ["ALL", "OPEN", "IN_PROGRESS", "WAITING_FOR_STUDENT", "RESOLVED", "CLOSED"];
const PRIORITY_FILTER_OPTIONS = ["ALL", "URGENT", "HIGH", "MEDIUM", "LOW"];

// ── Main Screen ───────────────────────────────────────────────────────────────

export default function WardenComplaintsScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const propQ = useMyStaffProperty(userId);
  const propertyId = propQ.data ?? null;

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [activeComplaint, setActiveComplaint] = useState<ComplaintWithRelations | null>(null);

  const complaintsQ = useComplaints({ propertyId });
  const categoriesQ = useComplaintCategories(propertyId);
  const permissions = useWardenPermissions();
  const canUpdate = permissions.can("complaints");

  const list = useMemo(() => {
    let l = complaintsQ.data ?? [];
    if (statusFilter !== "ALL") l = l.filter((c) => c.status === statusFilter);
    if (priorityFilter !== "ALL") l = l.filter((c) => c.priority === priorityFilter);
    if (categoryFilter !== "ALL") l = l.filter((c) => c.category_id === categoryFilter);
    const q = search.trim().toLowerCase();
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
      (a, b) => new Date(a.sla_due_at).getTime() - new Date(b.sla_due_at).getTime(),
    );
  }, [categoryFilter, complaintsQ.data, statusFilter, priorityFilter, search]);

  return (
    <WardenScreenChrome>
      <View className="px-4 pb-3 pt-3">
        <WardenSearchBar
          value={search}
          onChangeText={setSearch}
          placeholder={t("warden.complaintsScreen.searchPlaceholder")}
        />
      </View>

      {/* Filter chips */}
      <View className="border-b border-border bg-card">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}
        >
          {STATUS_FILTER_OPTIONS.map((s) => {
            const active = statusFilter === s;
            return (
              <Pressable
                key={s}
                onPress={() => setStatusFilter(s)}
                accessibilityRole="button"
                className="min-h-11 justify-center rounded-full border px-3"
                style={{
                  backgroundColor: active ? colors.primary : "transparent",
                  borderColor: active ? colors.primary : colors.border,
                }}
              >
                <Text
                  style={{
                    color: active ? colors.primaryForeground : colors.mutedForeground,
                    fontSize: 12,
                    fontWeight: active ? "600" : "400",
                  }}
                >
                  {s === "ALL" ? t("warden.complaintsScreen.all") : s.replace(/_/g, " ")}
                </Text>
              </Pressable>
            );
          })}
          <View className="w-px bg-border mx-1" />
          {PRIORITY_FILTER_OPTIONS.slice(1).map((p) => {
            const active = priorityFilter === p;
            return (
              <Pressable
                key={p}
                onPress={() => setPriorityFilter(active ? "ALL" : p)}
                accessibilityRole="button"
                className="min-h-11 justify-center rounded-full border px-3"
                style={{
                  backgroundColor: active ? colors.warningSoft : "transparent",
                  borderColor: active ? priorityColor(p, colors) : colors.border,
                }}
              >
                <Text
                  style={{
                    color: active ? priorityColor(p, colors) : colors.mutedForeground,
                    fontSize: 12,
                    fontWeight: active ? "600" : "400",
                  }}
                >
                  {p}
                </Text>
              </Pressable>
            );
          })}
          <View className="w-px bg-border mx-1" />
          {(categoriesQ.data ?? []).map((category) => {
            const active = categoryFilter === category.id;
            return (
              <Pressable
                key={category.id}
                onPress={() => setCategoryFilter(active ? "ALL" : category.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                className="min-h-11 justify-center rounded-full border px-3"
                style={{
                  backgroundColor: active ? colors.infoSoft : "transparent",
                  borderColor: active ? colors.info : colors.border,
                }}
              >
                <Text
                  style={{
                    color: active ? colors.info : colors.mutedForeground,
                    fontSize: 12,
                    fontWeight: active ? "600" : "400",
                  }}
                >
                  {category.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Count */}
      {!complaintsQ.isLoading && (
        <View className="flex-row items-center gap-1.5 px-4 py-2 bg-default border-b border-border">
          <MessageSquareWarning size={12} color={colors.mutedForeground} strokeWidth={1.8} />
          <Text className="text-xs text-muted-foreground">
            {t("warden.complaintsScreen.count", { count: list.length })}
          </Text>
        </View>
      )}

      {complaintsQ.isLoading && (
        <View className="flex-1 pt-3">
          <WardenComplaintListSkeleton rows={5} />
        </View>
      )}

      {complaintsQ.error && !complaintsQ.isLoading && (
        <EmptyState
          title={t("warden.complaintsScreen.loadError")}
          description={(complaintsQ.error as Error).message}
          action={{ label: t("common.retry"), onPress: () => complaintsQ.refetch() }}
        />
      )}

      {!complaintsQ.isLoading && !complaintsQ.error && (
        <FlatList
          data={list}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ paddingTop: 12, paddingBottom: 100 }}
          renderItem={({ item }) => (
            <ComplaintCard complaint={item} onOpen={() => setActiveComplaint(item)} />
          )}
          ListEmptyComponent={
            <EmptyState
              illustration={
                <MessageSquareWarning size={48} color={colors.mutedForeground} strokeWidth={1.2} />
              }
              title={
                search.trim() || statusFilter !== "ALL" || priorityFilter !== "ALL" || categoryFilter !== "ALL"
                  ? t("warden.complaintsScreen.noMatches")
                  : t("warden.complaintsScreen.empty")
              }
              description={
                search.trim() || statusFilter !== "ALL" || priorityFilter !== "ALL" || categoryFilter !== "ALL"
                  ? t("warden.complaintsScreen.adjustFilters")
                  : t("warden.complaintsScreen.emptyHint")
              }
            />
          }
        />
      )}

      {activeComplaint && (
        <ComplaintDetailModal
          complaint={activeComplaint}
          userId={userId}
          canUpdate={canUpdate}
          onClose={() => setActiveComplaint(null)}
        />
      )}
    </WardenScreenChrome>
  );
}
