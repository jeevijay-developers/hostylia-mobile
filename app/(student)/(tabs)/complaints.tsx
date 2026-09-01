/**
 * Student Complaints — new complaint form + collapsible list with comments.
 * HeroUI Card / Button / TextField / Chip / Toast / Spinner / Alert.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  Chip,
  Input,
  Label,
  Spinner,
  TextArea,
  TextField,
  Typography,
} from "heroui-native";
import { ChevronDown, MessageSquare, Plus } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import { StudentScreenHeader } from "@/components/student/StudentScreenHeader";
import {
  CommentsSkeleton,
  StudentCardListSkeleton,
  StudentListScreenSkeleton,
} from "@/components/student/StudentSkeletons";
import {
  KeyboardAwareField,
  KeyboardAwareScroll,
} from "@/components/ui/KeyboardAwareScroll";
import { useAppToast } from "@/hooks/use-app-toast";
import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";
import {
  useStudentSelf,
  useMyComplaints,
  useComplaintCategories,
  useComplaintComments,
  useKycComplete,
  formatDate,
} from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";
import { useThemeColors } from "@/theme/use-theme-colors";

function statusChipTone(
  status: string,
): { color: "accent" | "warning" | "success" | "default"; variant: "soft" | "secondary" } {
  if (status === "OPEN") return { color: "accent", variant: "soft" };
  if (status === "IN_PROGRESS") return { color: "warning", variant: "soft" };
  if (status === "RESOLVED") return { color: "success", variant: "soft" };
  return { color: "default", variant: "secondary" };
}

function StatusBadge({ status }: { status: string }) {
  const tone = statusChipTone(status);
  return (
    <Chip size="sm" variant={tone.variant} color={tone.color}>
      <Chip.Label>{status.replace("_", " ")}</Chip.Label>
    </Chip>
  );
}

function CommentsPanel({ complaintId }: { complaintId: string }) {
  const { t } = useTranslation();
  const comments = useComplaintComments(complaintId);
  const rows = comments.data ?? [];

  if (comments.isLoading) {
    return <CommentsSkeleton />;
  }

  if (rows.length === 0) {
    return (
      <Typography type="body-xs" color="muted" className="mt-2">
        {t("student.complaintsNoComments")}
      </Typography>
    );
  }

  return (
    <View className="mt-2 gap-2">
      {rows.map((c) => (
        <Card key={c.id} variant="secondary">
          <Card.Body className="gap-1 p-3">
            <View className="mb-1 flex-row items-center justify-between">
              <Typography type="body-xs" weight="medium">
                {c.authorName}
              </Typography>
              <Typography type="body-xs" color="muted">
                {formatDate(c.created_at)}
              </Typography>
            </View>
            <Typography type="body-sm">{c.body}</Typography>
          </Card.Body>
        </Card>
      ))}
    </View>
  );
}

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
    <Card className="mx-4 mb-3 overflow-hidden">
      <Card.Header className="gap-2 border-b border-border px-4 pb-3 pt-4">
        <View className="flex-row items-start justify-between gap-2">
          <View className="flex-1">
            <Typography type="body-sm" weight="semibold" numberOfLines={2}>
              {complaint.title}
            </Typography>
            <Typography type="body-xs" color="muted" className="mt-0.5">
              #{complaint.complaint_number || "—"} ·{" "}
              {complaint.complaint_categories?.name ?? "Uncategorized"}
            </Typography>
          </View>
          <StatusBadge status={complaint.status} />
        </View>
      </Card.Header>

      <Card.Body className="gap-1.5 px-4 py-3">
        <Typography type="body-sm" color="muted" numberOfLines={3}>
          {complaint.description}
        </Typography>
        <Typography type="body-xs" color="muted">
          {formatDate(complaint.created_at)}
        </Typography>
      </Card.Body>

      <Card.Footer className="border-t border-border px-4 py-3">
        <Pressable
          accessibilityRole="button"
          className="flex-row items-center gap-1.5 active:opacity-70"
          onPress={() => setOpen((v) => !v)}
        >
          <MessageSquare size={14} color={colors.primary} strokeWidth={1.8} />
          <Typography type="body-xs" weight="medium" className="flex-1 text-primary">
            {open
              ? t("student.complaintsHideComments")
              : t("student.complaintsShowComments", { count: commentCount })}
          </Typography>
          <ChevronDown
            size={14}
            color={colors.primary}
            strokeWidth={1.8}
            style={{ transform: [{ rotate: open ? "180deg" : "0deg" }] }}
          />
        </Pressable>
        {open ? <CommentsPanel complaintId={complaint.id} /> : null}
      </Card.Footer>
    </Card>
  );
}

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
  const { show } = useAppToast();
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
      show({
        variant: "success",
        label: t("student.complaintsSuccessTitle"),
        description: t("student.complaintsSuccessDesc"),
      });
      onSubmitted();
    },
  });

  if (!expanded) {
    return (
      <Card className="mx-4 mb-5">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("student.complaintsNew")}
          className="min-h-14 flex-row items-center justify-between gap-3 px-4 py-4 active:opacity-80"
          onPress={() => setExpanded(true)}
        >
          <View className="h-10 w-10 items-center justify-center rounded-xl bg-accent/15">
            <Plus size={18} color={colors.primary} strokeWidth={2.2} />
          </View>
          <Typography type="body-sm" weight="semibold" className="flex-1 text-foreground">
            {t("student.complaintsNew")}
          </Typography>
          <ChevronDown size={18} color={colors.mutedForeground} strokeWidth={1.8} />
        </Pressable>
      </Card>
    );
  }

  return (
    <Card className="mx-4 mb-5 overflow-hidden">
      <Pressable
        accessibilityRole="button"
        className="min-h-12 flex-row items-center justify-between border-b border-border px-4 pb-3 pt-4 active:opacity-80"
        onPress={() => setExpanded(false)}
      >
        <Typography type="body-sm" weight="semibold" className="text-foreground">
          {t("student.complaintsNew")}
        </Typography>
        <ChevronDown
          size={16}
          color={colors.mutedForeground}
          strokeWidth={1.8}
          style={{ transform: [{ rotate: "180deg" }] }}
        />
      </Pressable>

      <Card.Body className="gap-3 p-4">
        <View className="gap-1.5">
          <Label>{t("student.complaintsCategory")}</Label>
          <View className="flex-row flex-wrap gap-1.5">
            {(categories.data ?? []).map((c) => (
              <Chip
                key={c.id}
                size="sm"
                variant={categoryId === c.id ? "soft" : "secondary"}
                color={categoryId === c.id ? "accent" : "default"}
                onPress={() => setCategoryId(c.id)}
              >
                <Chip.Label>{c.name}</Chip.Label>
              </Chip>
            ))}
          </View>
        </View>

        <KeyboardAwareField>
          {({ onFocus }) => (
            <TextField isRequired>
              <Label>{t("student.complaintsComplainsTitle")}</Label>
              <Input
                value={title}
                onChangeText={setTitle}
                onFocus={onFocus}
                maxLength={160}
                placeholder="Describe the issue briefly"
              />
            </TextField>
          )}
        </KeyboardAwareField>

        <KeyboardAwareField>
          {({ onFocus }) => (
            <TextField isRequired>
              <Label>{t("student.complaintsDesc2")}</Label>
              <TextArea
                value={description}
                onChangeText={setDescription}
                onFocus={onFocus}
                maxLength={4000}
                placeholder="Provide as much detail as possible"
                className="min-h-24"
              />
            </TextField>
          )}
        </KeyboardAwareField>

        <View className="gap-1.5">
          <Label>{t("student.complaintsPriority")}</Label>
          <View className="flex-row gap-1.5">
            {PRIORITIES.map((p) => (
              <Chip
                key={p}
                size="sm"
                variant={priority === p ? "soft" : "secondary"}
                color={priority === p ? "accent" : "default"}
                className="flex-1"
                onPress={() => setPriority(p)}
              >
                <Chip.Label>{p}</Chip.Label>
              </Chip>
            ))}
          </View>
        </View>

        <Typography type="body-xs" color="muted">
          {student.allocation
            ? t("student.complaintsRoomTag")
            : t("student.complaintsNoAlloc")}
        </Typography>

        {!kycComplete ? (
          <Alert status="danger">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>
                {t("student.kycBannerTitle")} — Complete your KYC to submit a complaint.
              </Alert.Description>
            </Alert.Content>
          </Alert>
        ) : null}

        {submit.isError ? (
          <Typography type="body-xs" className="text-danger">
            {submit.error instanceof Error ? submit.error.message : "Failed to submit."}
          </Typography>
        ) : null}

        <Button
          onPress={() => submit.mutate()}
          isDisabled={
            !kycComplete ||
            submit.isPending ||
            !title.trim() ||
            !description.trim()
          }
        >
          {submit.isPending ? <Spinner size="sm" /> : null}
          <Button.Label>
            {submit.isPending
              ? t("student.complaintsSubmitting")
              : t("student.complaintsSubmit")}
          </Button.Label>
        </Button>
      </Card.Body>
    </Card>
  );
}

export default function StudentComplaintsScreen() {
  const { t } = useTranslation();
  const tabBarInset = useStudentTabBarInset();
  const student = useStudentSelf();
  const s = student.data;
  const studentId = s?.id ?? null;
  const complaints = useMyComplaints(studentId, s?.property_id ?? null);
  const { complete: kycComplete } = useKycComplete(studentId);
  const qc = useQueryClient();

  if (student.isLoading) {
    return <StudentListScreenSkeleton rows={2} tall />;
  }

  return (
    <KeyboardAwareScroll
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: tabBarInset }}
      bottomExtra={16}
    >
      <StudentScreenHeader
        title={t("student.complaintsTitle")}
        subtitle={t("student.complaintsDesc")}
      />

      {s ? (
        <NewComplaintForm
          student={s as StudentData}
          kycComplete={kycComplete}
          onSubmitted={() => void qc.invalidateQueries({ queryKey: ["complaints"] })}
        />
      ) : null}

      <View className="mb-3 px-4">
        <Typography type="body-sm" weight="semibold">
          {t("student.complaintsYours")}
        </Typography>
      </View>

      {complaints.isLoading ? (
        <StudentCardListSkeleton rows={3} />
      ) : (complaints.data ?? []).length === 0 ? (
        <Card className="mx-4">
          <Card.Body className="items-center p-8">
            <Typography type="body-sm" color="muted">
              {t("student.complaintsEmpty")}
            </Typography>
          </Card.Body>
        </Card>
      ) : (
        (complaints.data ?? []).map((c) => (
          <ComplaintCard key={c.id} complaint={c as unknown as Complaint} />
        ))
      )}
    </KeyboardAwareScroll>
  );
}
