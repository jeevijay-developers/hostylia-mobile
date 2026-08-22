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
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  MessageSquareWarning,
  Search,
  X,
} from "lucide-react-native";

import { EmptyState } from "@/components/EmptyState";
import { useResolvedRole } from "@/lib/user-role";
import { useMyStaffProperty } from "@/lib/staff-scope";
import {
  useComplaints,
  useComplaintComments,
  slaMeta,
  PENDING_COMPLAINT_STATUSES,
  WARDEN_STATUS_OPTIONS,
  type ComplaintWithRelations,
  type ComplaintCommentWithAuthor,
} from "@/lib/complaint";
import { supabase } from "@/lib/supabase";
import { colors } from "@/theme/colors";

// ── Priority + status helpers ─────────────────────────────────────────────────

function priorityColor(priority: string): string {
  if (priority === "URGENT" || priority === "HIGH") return colors.destructive;
  if (priority === "MEDIUM") return colors.warning;
  return colors.mutedForeground;
}

function statusColor(status: string): string {
  if (["RESOLVED", "CLOSED"].includes(status)) return colors.success;
  if (PENDING_COMPLAINT_STATUSES.includes(status)) return colors.warning;
  if (status === "CANCELLED") return colors.mutedForeground;
  return colors.info;
}

function statusBg(status: string): string {
  if (["RESOLVED", "CLOSED"].includes(status)) return "#DCFCE7";
  if (PENDING_COMPLAINT_STATUSES.includes(status)) return "#FEF3C7";
  if (status === "CANCELLED") return colors.muted;
  return "#DBEAFE";
}

// ── Complaint list card ───────────────────────────────────────────────────────

function ComplaintCard({ complaint, onOpen }: { complaint: ComplaintWithRelations; onOpen: () => void }) {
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
            style={{ backgroundColor: priorityColor(complaint.priority) }}
          />
          <Text style={{ color: priorityColor(complaint.priority), fontSize: 11, fontWeight: "600" }}>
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
        <View className="rounded-full px-2.5 py-1" style={{ backgroundColor: statusBg(complaint.status) }}>
          <Text style={{ color: statusColor(complaint.status), fontSize: 11, fontWeight: "600" }}>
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
  onClose,
}: {
  complaint: ComplaintWithRelations;
  userId: string | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [status, setStatus] = useState(complaint.status);
  const [resolutionSummary, setResolutionSummary] = useState(complaint.resolution_summary ?? "");
  const [commentBody, setCommentBody] = useState("");
  const commentsQ = useComplaintComments(complaint.id);

  const updateStatusMut = useMutation({
    mutationFn: async () => {
      if (status === "RESOLVED") {
        if (!resolutionSummary.trim()) throw new Error("Resolution notes are required");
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
      Alert.alert("Updated", "Status updated successfully.");
      qc.invalidateQueries({ queryKey: ["complaints"] });
    },
    onError: (e) => Alert.alert("Error", (e as Error).message),
  });

  const addCommentMut = useMutation({
    mutationFn: async () => {
      if (!commentBody.trim()) throw new Error("Comment cannot be empty");
      if (!userId) throw new Error("Not authenticated");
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
    onError: (e) => Alert.alert("Error", (e as Error).message),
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
          <Pressable onPress={onClose} accessibilityRole="button" className="p-1">
            <X size={20} color={colors.mutedForeground} strokeWidth={1.8} />
          </Pressable>
        </View>

        <ScrollView
          className="flex-1"
          contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Title + description */}
          <Text className="text-lg font-semibold text-foreground mb-1">{complaint.title}</Text>
          <Text className="text-sm text-muted-foreground mb-3" numberOfLines={6}>
            {complaint.description}
          </Text>

          {/* Meta */}
          <View className="flex-row gap-2 mb-4 flex-wrap">
            <View className="rounded-full bg-muted px-2.5 py-1">
              <Text className="text-xs text-muted-foreground">
                {complaint.complaint_categories?.name ?? "Uncategorised"}
              </Text>
            </View>
            <View
              className="rounded-full px-2.5 py-1"
              style={{ backgroundColor: `${priorityColor(complaint.priority)}20` }}
            >
              <Text style={{ color: priorityColor(complaint.priority), fontSize: 12 }}>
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
              Update Status
            </Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View className="flex-row gap-2">
                {statusOptions.map((s) => (
                  <Pressable
                    key={s}
                    onPress={() => setStatus(s)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: status === s }}
                    className="rounded-full border px-3 py-1.5"
                    style={{
                      backgroundColor: status === s ? statusBg(s) : "transparent",
                      borderColor: status === s ? statusColor(s) : colors.border,
                    }}
                  >
                    <Text
                      style={{
                        color: status === s ? statusColor(s) : colors.mutedForeground,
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
              <TextInput
                className="mt-3 rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
                placeholder="Resolution notes (required)"
                placeholderTextColor={colors.mutedForeground}
                value={resolutionSummary}
                onChangeText={setResolutionSummary}
                multiline
                numberOfLines={3}
              />
            )}

            <Pressable
              onPress={() => updateStatusMut.mutate()}
              disabled={updateStatusMut.isPending || (status === complaint.status && status !== "RESOLVED")}
              accessibilityRole="button"
              className="mt-3 rounded-xl bg-primary py-2.5 items-center"
              style={{
                opacity: updateStatusMut.isPending || (status === complaint.status && status !== "RESOLVED") ? 0.5 : 1,
              }}
            >
              {updateStatusMut.isPending ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text className="text-sm font-semibold text-primary-foreground">Save Status</Text>
              )}
            </Pressable>
          </View>

          {/* Comments */}
          <View className="rounded-xl border border-border bg-card p-4">
            <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">
              Comments
            </Text>
            {commentsQ.isLoading && <ActivityIndicator color={colors.primary} />}
            {(commentsQ.data ?? []).map((c) => (
              <CommentRow key={c.id} comment={c} />
            ))}
            {!commentsQ.isLoading && (commentsQ.data ?? []).length === 0 && (
              <Text className="text-xs text-muted-foreground">No comments yet.</Text>
            )}
            {/* Add comment */}
            <View className="mt-3 flex-row gap-2">
              <TextInput
                className="flex-1 rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
                placeholder="Add a comment…"
                placeholderTextColor={colors.mutedForeground}
                value={commentBody}
                onChangeText={setCommentBody}
              />
              <Pressable
                onPress={() => addCommentMut.mutate()}
                disabled={addCommentMut.isPending || !commentBody.trim()}
                accessibilityRole="button"
                className="rounded-xl bg-primary px-4 items-center justify-center"
                style={{ opacity: !commentBody.trim() ? 0.5 : 1 }}
              >
                {addCommentMut.isPending ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text className="text-sm font-semibold text-primary-foreground">Post</Text>
                )}
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

function CommentRow({ comment }: { comment: ComplaintCommentWithAuthor }) {
  return (
    <View className="mb-3 rounded-xl bg-muted p-3">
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
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const propQ = useMyStaffProperty(userId);
  const propertyId = propQ.data ?? null;

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [priorityFilter, setPriorityFilter] = useState("ALL");
  const [activeComplaint, setActiveComplaint] = useState<ComplaintWithRelations | null>(null);

  const complaintsQ = useComplaints({ propertyId });

  const list = useMemo(() => {
    let l = complaintsQ.data ?? [];
    if (statusFilter !== "ALL") l = l.filter((c) => c.status === statusFilter);
    if (priorityFilter !== "ALL") l = l.filter((c) => c.priority === priorityFilter);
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
  }, [complaintsQ.data, statusFilter, priorityFilter, search]);

  return (
    <View className="flex-1 bg-background">
      {/* Search */}
      <View className="flex-row items-center gap-2 px-4 py-3 border-b border-border bg-card">
        <Search size={16} color={colors.mutedForeground} strokeWidth={1.8} />
        <TextInput
          className="flex-1 text-sm text-foreground"
          placeholder="Search by complaint ID, student, room…"
          placeholderTextColor={colors.mutedForeground}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          clearButtonMode="while-editing"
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
                className="rounded-full border px-3 py-1.5"
                style={{
                  backgroundColor: active ? colors.primary : "transparent",
                  borderColor: active ? colors.primary : colors.border,
                }}
              >
                <Text
                  style={{
                    color: active ? "#fff" : colors.mutedForeground,
                    fontSize: 12,
                    fontWeight: active ? "600" : "400",
                  }}
                >
                  {s === "ALL" ? "All" : s.replace(/_/g, " ")}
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
                className="rounded-full border px-3 py-1.5"
                style={{
                  backgroundColor: active ? `${priorityColor(p)}20` : "transparent",
                  borderColor: active ? priorityColor(p) : colors.border,
                }}
              >
                <Text
                  style={{
                    color: active ? priorityColor(p) : colors.mutedForeground,
                    fontSize: 12,
                    fontWeight: active ? "600" : "400",
                  }}
                >
                  {p}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Count */}
      {!complaintsQ.isLoading && (
        <View className="flex-row items-center gap-1.5 px-4 py-2 bg-muted border-b border-border">
          <MessageSquareWarning size={12} color={colors.mutedForeground} strokeWidth={1.8} />
          <Text className="text-xs text-muted-foreground">
            {list.length} complaint{list.length !== 1 ? "s" : ""}
          </Text>
        </View>
      )}

      {complaintsQ.isLoading && (
        <View className="flex-1 items-center justify-center">
          <ActivityIndicator color={colors.primary} />
        </View>
      )}

      {!complaintsQ.isLoading && (
        <FlatList
          data={list}
          keyExtractor={(c) => c.id}
          contentContainerStyle={{ paddingTop: 12, paddingBottom: 32 }}
          renderItem={({ item }) => (
            <ComplaintCard complaint={item} onOpen={() => setActiveComplaint(item)} />
          )}
          ListEmptyComponent={
            <EmptyState
              illustration={
                <MessageSquareWarning size={48} color={colors.mutedForeground} strokeWidth={1.2} />
              }
              title={
                search.trim() || statusFilter !== "ALL" || priorityFilter !== "ALL"
                  ? "Nothing matches your filters"
                  : "No complaints"
              }
              description={
                search.trim() || statusFilter !== "ALL" || priorityFilter !== "ALL"
                  ? "Try adjusting your search or filters."
                  : "Student complaints will appear here once submitted."
              }
            />
          }
        />
      )}

      {activeComplaint && (
        <ComplaintDetailModal
          complaint={activeComplaint}
          userId={userId}
          onClose={() => setActiveComplaint(null)}
        />
      )}
    </View>
  );
}
