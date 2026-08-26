/**
 * Student Complaints — new complaint form + collapsible complaint list with comments.
 * Mirrors the web's student.complaints.tsx + ComplaintForm.tsx.
 * Complaint insert goes directly via RLS-authed client (same as the web's ComplaintForm).
 */
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { ChevronDown, MessageSquare } from "lucide-react-native";

import { supabase } from "@/lib/supabase";
import {
  useStudentSelf,
  useMyComplaints,
  useComplaintCategories,
  useComplaintComments,
  useKycComplete,
  formatDate,
} from "@/lib/student-queries";
import { StudentScreenHeader } from "@/components/student/StudentScreenHeader";
import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";
import { useThemeColors } from "@/theme/use-theme-colors";

// ---------------------------------------------------------------------------
// Status badge
// ---------------------------------------------------------------------------

const STATUS_TONE: Record<string, string> = {
  OPEN: "text-blue-700",
  IN_PROGRESS: "text-yellow-700",
  RESOLVED: "text-green-700",
  CLOSED: "text-muted-foreground",
  CANCELLED: "text-muted-foreground",
};

function StatusBadge({ status }: { status: string }) {
  return (
    <View className="rounded-full border border-border px-2 py-0.5">
      <Text
        className={`text-xs font-medium ${STATUS_TONE[status] ?? "text-muted-foreground"}`}
      >
        {status.replace("_", " ")}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Comments panel
// ---------------------------------------------------------------------------

function CommentsPanel({ complaintId }: { complaintId: string }) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const comments = useComplaintComments(complaintId);
  const rows = comments.data ?? [];

  if (comments.isLoading) {
    return (
      <ActivityIndicator
        size="small"
        color={colors.primary}
        style={{ marginTop: 8 }}
      />
    );
  }

  if (rows.length === 0) {
    return (
      <Text className="text-xs text-muted-foreground mt-2">
        {t("student.complaintsNoComments")}
      </Text>
    );
  }

  return (
    <View className="gap-2 mt-2">
      {rows.map((c) => (
        <View
          key={c.id}
          className="rounded-xl bg-muted/40 border border-border p-3"
        >
          <View className="flex-row items-center justify-between mb-1">
            <Text className="text-xs font-medium text-foreground">
              {c.authorName}
            </Text>
            <Text className="text-xs text-muted-foreground">
              {formatDate(c.created_at)}
            </Text>
          </View>
          <Text className="text-sm text-foreground leading-5">{c.body}</Text>
        </View>
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Complaint card
// ---------------------------------------------------------------------------

interface Complaint {
  id: string;
  complaint_number: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  created_at: string;
  updated_at: string;
  complaint_categories: { name: string } | null;
}

function ComplaintCard({ complaint }: { complaint: Complaint }) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const [open, setOpen] = useState(false);
  const comments = useComplaintComments(open ? complaint.id : null);
  const commentCount = comments.data?.length ?? 0;

  return (
    <View className="mx-4 mb-3 rounded-2xl border border-border bg-card overflow-hidden">
      {/* Header */}
      <View className="px-4 pt-4 pb-3 border-b border-border">
        <View className="flex-row items-start justify-between gap-2">
          <View className="flex-1">
            <Text
              className="text-sm font-semibold text-foreground"
              numberOfLines={2}
            >
              {complaint.title}
            </Text>
            <Text className="text-xs text-muted-foreground mt-0.5">
              #{complaint.complaint_number || "—"} ·{" "}
              {complaint.complaint_categories?.name ?? "Uncategorized"}
            </Text>
          </View>
          <StatusBadge status={complaint.status} />
        </View>
      </View>

      {/* Description */}
      <View className="px-4 py-3">
        <Text
          className="text-sm text-muted-foreground leading-5"
          numberOfLines={3}
        >
          {complaint.description}
        </Text>
        <Text className="text-xs text-muted-foreground mt-1.5">
          {formatDate(complaint.created_at)}
        </Text>
      </View>

      {/* Comments toggle */}
      <View className="border-t border-border px-4 py-3">
        <Pressable
          accessibilityRole="button"
          className="flex-row items-center gap-1.5 active:opacity-70"
          onPress={() => setOpen((v) => !v)}
        >
          <MessageSquare size={14} color={colors.primary} strokeWidth={1.8} />
          <Text className="text-xs font-medium text-primary flex-1">
            {open
              ? t("student.complaintsHideComments")
              : t("student.complaintsShowComments", { count: commentCount })}
          </Text>
          <ChevronDown
            size={14}
            color={colors.primary}
            strokeWidth={1.8}
            style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}
          />
        </Pressable>
        {open ? <CommentsPanel complaintId={complaint.id} /> : null}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// New complaint form
// ---------------------------------------------------------------------------

const PRIORITIES = ["LOW", "MEDIUM", "HIGH", "URGENT"] as const;

interface StudentData {
  id: string;
  tenant_id: string;
  property_id: string;
  allocation: {
    block_id: string | null;
    room_id: string | null;
    bed_id: string | null;
  } | null;
}

function NewComplaintForm({
  student,
  kycComplete,
  onSubmitted,
}: {
  student: StudentData;
  kycComplete: boolean;
  onSubmitted: () => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const qc = useQueryClient();
  const categories = useComplaintCategories(student.property_id);

  const [categoryId, setCategoryId] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [priority, setPriority] = useState<string>("MEDIUM");
  const [expanded, setExpanded] = useState(false);

  const submit = useMutation({
    mutationFn: async () => {
      if (!title.trim() || !description.trim())
        throw new Error("Title and description required");
      const { error } = await supabase.from("complaints").insert({
        tenant_id: student.tenant_id,
        property_id: student.property_id,
        student_id: student.id,
        block_id: student.allocation?.block_id ?? null,
        room_id: student.allocation?.room_id ?? null,
        bed_id: student.allocation?.bed_id ?? null,
        category_id: categoryId || null,
        title: title.trim(),
        description: description.trim(),
        priority,
        complaint_number: "",
        sla_due_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      setCategoryId("");
      setTitle("");
      setDescription("");
      setPriority("MEDIUM");
      setExpanded(false);
      void qc.invalidateQueries({ queryKey: ["complaints"] });
      onSubmitted();
    },
  });

  if (!expanded) {
    return (
      <Pressable
        accessibilityRole="button"
        className="mx-4 mb-5 rounded-2xl border border-border bg-card px-4 py-4 flex-row items-center gap-2 active:opacity-70"
        onPress={() => setExpanded(true)}
      >
        <Text className="flex-1 text-sm font-medium text-primary">
          {t("student.complaintsNew")}
        </Text>
        <ChevronDown size={16} color={colors.primary} strokeWidth={1.8} />
      </Pressable>
    );
  }

  return (
    <View className="mx-4 mb-5 rounded-2xl border border-border bg-card overflow-hidden">
      <Pressable
        accessibilityRole="button"
        className="flex-row items-center justify-between px-4 pt-4 pb-3 border-b border-border active:opacity-70"
        onPress={() => setExpanded(false)}
      >
        <Text className="text-sm font-semibold text-foreground">
          {t("student.complaintsNew")}
        </Text>
        <ChevronDown
          size={16}
          color={colors.primary}
          strokeWidth={1.8}
          style={{ transform: [{ rotate: "180deg" }] }}
        />
      </Pressable>

      <View className="p-4 gap-3">
        {/* Category picker */}
        <View>
          <Text className="text-xs text-muted-foreground mb-1">
            {t("student.complaintsCategory")}
          </Text>
          <View className="flex-row flex-wrap gap-1.5">
            {(categories.data ?? []).map((c) => (
              <Pressable
                key={c.id}
                accessibilityRole="button"
                className={`rounded-full border px-3 py-1 ${
                  categoryId === c.id
                    ? "border-primary bg-primary/10"
                    : "border-border bg-background"
                }`}
                onPress={() => setCategoryId(c.id)}
              >
                <Text
                  className={`text-xs font-medium ${
                    categoryId === c.id ? "text-primary" : "text-foreground"
                  }`}
                >
                  {c.name}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Title */}
        <View>
          <Text className="text-xs text-muted-foreground mb-1">
            {t("student.complaintsComplainsTitle")} *
          </Text>
          <TextInput
            className="rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
            placeholder="Describe the issue briefly"
            placeholderTextColor={colors.mutedForeground}
            value={title}
            onChangeText={setTitle}
            maxLength={160}
          />
        </View>

        {/* Description */}
        <View>
          <Text className="text-xs text-muted-foreground mb-1">
            {t("student.complaintsDesc2")} *
          </Text>
          <TextInput
            className="rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground min-h-24"
            placeholder="Provide as much detail as possible"
            placeholderTextColor={colors.mutedForeground}
            value={description}
            onChangeText={setDescription}
            multiline
            maxLength={4000}
            textAlignVertical="top"
          />
        </View>

        {/* Priority */}
        <View>
          <Text className="text-xs text-muted-foreground mb-1">
            {t("student.complaintsPriority")}
          </Text>
          <View className="flex-row gap-1.5">
            {PRIORITIES.map((p) => (
              <Pressable
                key={p}
                accessibilityRole="button"
                className={`flex-1 rounded-lg border py-1.5 items-center ${
                  priority === p
                    ? "border-primary bg-primary/10"
                    : "border-border bg-background"
                }`}
                onPress={() => setPriority(p)}
              >
                <Text
                  className={`text-xs font-medium ${priority === p ? "text-primary" : "text-muted-foreground"}`}
                >
                  {p}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>

        {/* Allocation context */}
        <Text className="text-xs text-muted-foreground">
          {student.allocation
            ? t("student.complaintsRoomTag")
            : t("student.complaintsNoAlloc")}
        </Text>

        {/* KYC gate */}
        {!kycComplete ? (
          <View className="rounded-xl border border-destructive/20 bg-destructive/5 p-3">
            <Text className="text-xs text-destructive">
              {t("student.kycBannerTitle")} — Complete your KYC to submit a
              complaint.
            </Text>
          </View>
        ) : null}

        {submit.isError ? (
          <Text className="text-xs text-destructive">
            {submit.error instanceof Error
              ? submit.error.message
              : "Failed to submit."}
          </Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          className={`rounded-xl py-3.5 items-center ${
            kycComplete && !submit.isPending
              ? "bg-primary active:opacity-80"
              : "bg-muted"
          }`}
          disabled={
            !kycComplete ||
            submit.isPending ||
            !title.trim() ||
            !description.trim()
          }
          onPress={() => submit.mutate()}
        >
          {submit.isPending ? (
            <ActivityIndicator size="small" color={colors.primaryForeground} />
          ) : (
            <Text
              className={`text-sm font-semibold ${
                kycComplete
                  ? "text-primary-foreground"
                  : "text-muted-foreground"
              }`}
            >
              {submit.isPending
                ? t("student.complaintsSubmitting")
                : t("student.complaintsSubmit")}
            </Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

export default function StudentComplaintsScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const tabBarInset = useStudentTabBarInset();
  const student = useStudentSelf();
  const s = student.data;
  const studentId = s?.id ?? null;
  const complaints = useMyComplaints(studentId, s?.property_id ?? null);
  const { complete: kycComplete } = useKycComplete(studentId);
  const qc = useQueryClient();

  if (student.isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: tabBarInset }}
      showsVerticalScrollIndicator={false}
    >
      <StudentScreenHeader
        title={t("student.complaintsTitle")}
        subtitle={t("student.complaintsDesc")}
      />

      {/* New complaint form */}
      {s ? (
        <NewComplaintForm
          student={s as StudentData}
          kycComplete={kycComplete}
          onSubmitted={() => qc.invalidateQueries({ queryKey: ["complaints"] })}
        />
      ) : null}

      {/* Your complaints */}
      <View className="px-4 mb-3">
        <Text className="text-sm font-semibold text-foreground">
          {t("student.complaintsYours")}
        </Text>
      </View>

      {complaints.isLoading ? (
        <View className="px-4">
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (complaints.data ?? []).length === 0 ? (
        <View className="mx-4 rounded-2xl border border-border bg-card p-8 items-center">
          <Text className="text-sm text-muted-foreground">
            {t("student.complaintsEmpty")}
          </Text>
        </View>
      ) : (
        (complaints.data ?? []).map((c) => (
          <ComplaintCard key={c.id} complaint={c as unknown as Complaint} />
        ))
      )}
    </ScrollView>
  );
}
