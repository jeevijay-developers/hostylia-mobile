/**
 * Warden Student Detail — profile fields the warden can view.
 * Reached from students.tsx via router.push.
 */
import { useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BedDouble,
  CalendarDays,
  ExternalLink,
  FileCheck2,
  Hash,
  Home,
  Pencil,
  ShieldCheck,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";

import {
  KeyboardAwareField,
  KeyboardAwareScroll,
} from "@/components/ui/KeyboardAwareScroll";
import { WardenBackHeader } from "@/components/warden/WardenBackHeader";
import { useAppToast } from "@/hooks/use-app-toast";
import { useWardenPermissions } from "@/lib/staff-scope";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";
import {
  WardenKycQueueSkeleton,
  WardenStudentDetailSkeleton,
} from "@/components/warden/WardenSkeletons";
import { useThemeColors } from "@/theme/use-theme-colors";

interface StudentDetail {
  id: string;
  full_name: string;
  admission_number: string;
  phone: string | null;
  email: string | null;
  date_of_birth: string | null;
  gender: string | null;
  academic_institute: string | null;
  course_name: string | null;
  academic_year: string | null;
  is_minor: boolean;
  profile_id: string | null;
  status: string;
  created_at: string;
  allocations: Array<{
    id: string;
    status: string;
    start_date: string | null;
    beds: { code: string } | null;
    rooms: { room_number: string; floor_id: string | null } | null;
    blocks: { name: string } | null;
  }>;
}

interface StudentDocument {
  id: string;
  document_type: string;
  verification_status: string;
  rejection_reason: string | null;
  created_at: string;
  storage_bucket: string | null;
  storage_path: string | null;
}

function formatDocumentType(documentType: string) {
  return documentType.replace(/_/g, " ");
}

interface StudentGuardian {
  is_primary: boolean;
  guardians: { phone: string | null } | null;
}

function useStudentDetail(studentId: string | null) {
  return useQuery({
    queryKey: ["student-detail", studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("students")
        .select(
          "id, full_name, admission_number, phone, email, date_of_birth, gender, academic_institute, course_name, academic_year, is_minor, profile_id, status, created_at, allocations(id, status, start_date, beds(code), rooms(room_number, floor_id), blocks(name))",
        )
        .eq("id", studentId!)
        .maybeSingle();
      if (error) throw error;
      return data as unknown as StudentDetail | null;
    },
  });
}

function useStudentDocuments(studentId: string | null) {
  return useQuery({
    queryKey: ["student-docs", studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("documents")
        .select(
          "id, document_type, verification_status, rejection_reason, created_at, storage_bucket, storage_path",
        )
        .eq("owner_type", "STUDENT")
        .eq("owner_id", studentId!)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as StudentDocument[];
    },
  });
}

function useStudentGuardians(studentId: string | null) {
  return useQuery({
    queryKey: ["student-guardians-summary", studentId],
    enabled: !!studentId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("student_guardians")
        .select("is_primary, guardians(phone)")
        .eq("student_id", studentId!)
        .is("unlinked_at", null);
      if (error) return [];
      return (data ?? []) as unknown as StudentGuardian[];
    },
  });
}

function InfoRow({
  label,
  value,
  last,
}: {
  label: string;
  value: string | null | undefined;
  last?: boolean;
}) {
  if (!value) return null;
  return (
    <View className={`flex-row justify-between py-3 ${last ? "" : "border-b border-border"}`}>
      <Text className="text-sm text-muted-foreground">{label}</Text>
      <Text className="ml-4 flex-1 text-right text-sm font-medium text-foreground" numberOfLines={2}>
        {value}
      </Text>
    </View>
  );
}

function SectionTitle({ title, first }: { title: string; first?: boolean }) {
  return (
    <Text
      className={`pb-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground ${
        first ? "pt-1" : "mt-2 border-t border-border pt-4"
      }`}
    >
      {title}
    </Text>
  );
}

function StatusBadge({ status }: { status: string }) {
  const colors = useThemeColors();
  const isActive = status === "ACTIVE";
  return (
    <View
      className="self-start rounded-full px-3 py-1"
      style={{ backgroundColor: isActive ? colors.successSoft : colors.warningSoft }}
    >
      <Text style={{ color: isActive ? colors.success : colors.warning, fontSize: 12, fontWeight: "600" }}>
        {status}
      </Text>
    </View>
  );
}

function DocumentRow({
  document,
  canReview,
  userId,
}: {
  document: StudentDocument;
  canReview: boolean;
  userId: string | null;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const toast = useAppToast();
  const qc = useQueryClient();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [opening, setOpening] = useState(false);
  const isPending = document.verification_status === "PENDING";
  const statusColor =
    document.verification_status === "VERIFIED"
      ? colors.success
      : document.verification_status === "REJECTED"
        ? colors.destructive
        : colors.warning;
  const statusBackground =
    document.verification_status === "VERIFIED"
      ? colors.successSoft
      : document.verification_status === "REJECTED"
        ? colors.destructiveSoft
        : colors.warningSoft;

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["student-docs"] });
    void qc.invalidateQueries({ queryKey: ["kyc-pending-queue"] });
  };

  const review = useMutation({
    mutationFn: async (decision: "VERIFIED" | "REJECTED") => {
      if (decision === "REJECTED" && !reason.trim()) {
        throw new Error(t("warden.kyc.reasonRequired"));
      }
      const { error } = await supabase
        .from("documents")
        .update({
          verification_status: decision,
          verified_by: userId,
          verified_at: new Date().toISOString(),
          rejection_reason: decision === "REJECTED" ? reason.trim() : null,
        })
        .eq("id", document.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      setRejecting(false);
      setReason("");
      invalidate();
    },
    onError: (error) =>
      toast.show({
        variant: "danger",
        label: t("common.error"),
        description: error instanceof Error ? error.message : t("common.errorGeneric"),
      }),
  });

  async function openDocument() {
    const bucket = document.storage_bucket || "kyc-documents";
    // Stored paths are object keys relative to the bucket (no leading slash).
    const path = document.storage_path?.replace(/^\/+/, "").trim() ?? "";
    if (!path) {
      toast.show({
        variant: "danger",
        label: t("common.error"),
        description: t("warden.studentDetail.documentUnavailable"),
      });
      return;
    }

    setOpening(true);
    try {
      const { data, error } = await supabase.storage.from(bucket).createSignedUrl(path, 300);
      if (error || !data?.signedUrl) {
        const msg = error?.message ?? "";
        if (/object not found|not found/i.test(msg)) {
          throw new Error(t("warden.studentDetail.documentUnavailable"));
        }
        throw new Error(msg || t("warden.studentDetail.documentOpenFailed"));
      }

      try {
        await WebBrowser.openBrowserAsync(data.signedUrl);
      } catch {
        const canOpen = await Linking.canOpenURL(data.signedUrl);
        if (!canOpen) {
          throw new Error(t("warden.studentDetail.documentOpenFailed"));
        }
        await Linking.openURL(data.signedUrl);
      }
    } catch (error) {
      toast.show({
        variant: "danger",
        label: t("common.error"),
        description:
          error instanceof Error ? error.message : t("warden.studentDetail.documentOpenFailed"),
      });
    } finally {
      setOpening(false);
    }
  }

  return (
    <View className="mb-3 rounded-xl border border-border bg-background p-3">
      <Pressable
        onPress={() => {
          void openDocument();
        }}
        accessibilityRole="button"
        accessibilityLabel={t("warden.studentDetail.openDocument")}
        disabled={opening}
        className="flex-row items-start gap-3"
      >
        <View className="h-10 w-10 items-center justify-center rounded-xl bg-primary/10">
          {opening ? (
            <ActivityIndicator size="small" color={colors.primary} />
          ) : (
            <FileCheck2 size={18} color={colors.primary} strokeWidth={1.8} />
          )}
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-sm font-semibold text-foreground" numberOfLines={1}>
            {formatDocumentType(document.document_type)}
          </Text>
          <View className="mt-2 self-start rounded-full px-2.5 py-1" style={{ backgroundColor: statusBackground }}>
            <Text style={{ color: statusColor, fontSize: 11, fontWeight: "600" }}>
              {document.verification_status}
            </Text>
          </View>
          {document.rejection_reason ? (
            <Text className="mt-2 text-xs text-destructive">
              {t("warden.studentDetail.rejectionReason", { reason: document.rejection_reason })}
            </Text>
          ) : null}
          <Text className="mt-2 text-xs font-medium text-primary">
            {opening ? t("warden.studentDetail.openingDocument") : t("warden.studentDetail.tapToOpen")}
          </Text>
        </View>
        <ExternalLink size={16} color={colors.mutedForeground} strokeWidth={1.8} />
      </Pressable>

      {canReview && isPending ? (
        rejecting ? (
          <View className="mt-3 gap-2">
            <KeyboardAwareField>
              {({ onFocus }) => (
                <TextInput
                  value={reason}
                  onChangeText={setReason}
                  onFocus={onFocus}
                  placeholder={t("warden.kyc.reasonPlaceholder")}
                  placeholderTextColor={colors.mutedForeground}
                  className="min-h-11 rounded-xl border border-border bg-card px-3 text-sm text-foreground"
                />
              )}
            </KeyboardAwareField>
            <View className="flex-row gap-2">
              <Pressable
                onPress={() => setRejecting(false)}
                className="min-h-11 flex-1 items-center justify-center rounded-xl border border-border"
              >
                <Text className="text-sm text-muted-foreground">{t("common.cancel")}</Text>
              </Pressable>
              <Pressable
                onPress={() => review.mutate("REJECTED")}
                disabled={review.isPending}
                className="min-h-11 flex-1 items-center justify-center rounded-xl bg-destructive"
              >
                <Text className="text-sm font-semibold text-destructive-foreground">{t("warden.kyc.reject")}</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View className="mt-3 flex-row gap-2">
            <Pressable
              onPress={() => review.mutate("VERIFIED")}
              disabled={review.isPending}
              className="min-h-11 flex-1 items-center justify-center rounded-xl bg-success"
            >
              <Text className="text-sm font-semibold text-success-foreground">{t("warden.kyc.approve")}</Text>
            </Pressable>
            <Pressable
              onPress={() => setRejecting(true)}
              className="min-h-11 flex-1 items-center justify-center rounded-xl border border-border"
            >
              <Text className="text-sm font-medium text-destructive">{t("warden.kyc.reject")}</Text>
            </Pressable>
          </View>
        )
      ) : null}
    </View>
  );
}

export default function StudentDetailScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string; name: string }>();
  const studentId = params.id ?? null;
  const { data, isLoading, error } = useStudentDetail(studentId);
  const documentsQ = useStudentDocuments(studentId);
  const guardiansQ = useStudentGuardians(studentId);
  const permissions = useWardenPermissions();
  const roleQ = useResolvedRole();
  const canEditStudents = permissions.can("students_edit");
  const canEditAllocations = permissions.can("allocations_edit");

  const activeAlloc = data?.allocations?.find((a) => a.status === "ACTIVE");

  return (
    <View className="flex-1 bg-background">
      <WardenBackHeader title={params.name || t("warden.studentDetail.title")} />
      <KeyboardAwareScroll
        className="flex-1 bg-background"
        contentContainerStyle={{ paddingBottom: 40 }}
      >
      {isLoading && <WardenStudentDetailSkeleton />}

      {error && !isLoading && (
        <View className="p-8 items-center">
          <Text className="text-destructive text-sm">{(error as Error).message}</Text>
        </View>
      )}

      {data && !isLoading && (
        <>
          <View className="mx-4 mt-5 overflow-hidden rounded-2xl border border-border bg-card px-5 pb-2 pt-5">
            <View className="mb-4 flex-row items-start gap-3 border-b border-border pb-4">
              <View className="min-w-0 flex-1 gap-3">
                <View>
                  <Text className="text-xl font-bold text-foreground">{data.full_name}</Text>
                  <View className="mt-1 flex-row items-center gap-2">
                    <Hash size={12} color={colors.mutedForeground} strokeWidth={1.8} />
                    <Text className="text-sm text-muted-foreground">{data.admission_number}</Text>
                  </View>
                </View>
                <StatusBadge status={data.status} />
              </View>
              {canEditStudents ? (
                <Pressable
                  onPress={() =>
                    router.push({
                      pathname: "/(warden)/student-edit",
                      params: { id: data.id, name: data.full_name },
                    })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={t("warden.studentDetail.editTitle")}
                  hitSlop={8}
                  className="h-11 w-11 items-center justify-center rounded-full border border-border bg-background"
                >
                  <Pencil size={16} color={colors.foreground} strokeWidth={1.8} />
                </Pressable>
              ) : null}
            </View>

            <SectionTitle title={t("warden.studentDetail.contact")} first />
            <InfoRow label={t("warden.studentDetail.phone")} value={data.phone} />
            <InfoRow label={t("warden.studentDetail.email")} value={data.email} />
            <InfoRow label={t("warden.studentDetail.dateOfBirth")} value={data.date_of_birth} />
            <InfoRow label={t("warden.studentDetail.gender")} value={data.gender} />
            <InfoRow
              label={t("warden.studentDetail.enrolled")}
              value={new Date(data.created_at).toLocaleDateString("en-IN")}
              last
            />

            <SectionTitle title={t("warden.studentDetail.academics")} />
            <InfoRow label={t("warden.studentDetail.institute")} value={data.academic_institute} />
            <InfoRow label={t("warden.studentDetail.course")} value={data.course_name} />
            <InfoRow label={t("warden.studentDetail.academicYear")} value={data.academic_year} />
            <InfoRow
              label={t("warden.studentDetail.minor")}
              value={data.is_minor ? t("warden.studentDetail.yes") : t("warden.studentDetail.no")}
              last
            />

            {(guardiansQ.data ?? []).length > 0 ? (
              <>
                <SectionTitle title={t("warden.studentDetail.guardians")} />
                {(guardiansQ.data ?? []).map((guardian, index, arr) => (
                  <InfoRow
                    key={`${guardian.guardians?.phone ?? "guardian"}-${index}`}
                    label={
                      guardian.is_primary
                        ? t("warden.studentDetail.primaryGuardian")
                        : t("warden.studentDetail.guardian")
                    }
                    value={guardian.guardians?.phone}
                    last={index === arr.length - 1}
                  />
                ))}
              </>
            ) : null}

            <>
                <SectionTitle title={t("warden.studentDetail.currentStay")} />
                {activeAlloc ? (
                  <>
                    <View className="flex-row items-center gap-3 border-b border-border py-3">
                      <View className="h-8 w-8 items-center justify-center rounded-xl bg-primary/10">
                        <Home size={14} color={colors.primary} strokeWidth={1.8} />
                      </View>
                      <View className="min-w-0 flex-1">
                        <Text className="text-sm font-medium text-foreground">
                          {t("warden.studentDetail.room")} {activeAlloc.rooms?.room_number ?? "—"}
                          {activeAlloc.blocks?.name ? `, ${activeAlloc.blocks.name}` : ""}
                        </Text>
                        <Text className="text-xs text-muted-foreground">
                          {t("warden.studentDetail.bed")} {activeAlloc.beds?.code ?? "—"}
                        </Text>
                      </View>
                    </View>
                    {activeAlloc.start_date ? (
                      <View className="flex-row items-center gap-3 border-b border-border py-3">
                        <View className="h-8 w-8 items-center justify-center rounded-xl bg-info/10">
                          <CalendarDays size={14} color={colors.info} strokeWidth={1.8} />
                        </View>
                        <View>
                          <Text className="text-sm text-muted-foreground">
                            {t("warden.studentDetail.startDate")}
                          </Text>
                          <Text className="text-sm font-medium text-foreground">
                            {new Date(activeAlloc.start_date).toLocaleDateString("en-IN")}
                          </Text>
                        </View>
                      </View>
                    ) : null}
                    <View className="flex-row items-center gap-3 py-3">
                      <View className="h-8 w-8 items-center justify-center rounded-xl bg-success/10">
                        <BedDouble size={14} color={colors.success} strokeWidth={1.8} />
                      </View>
                      <View>
                        <Text className="text-sm text-muted-foreground">
                          {t("warden.studentDetail.status")}
                        </Text>
                        <Text className="text-sm font-semibold" style={{ color: colors.success }}>
                          {activeAlloc.status}
                        </Text>
                      </View>
                    </View>
                  </>
                ) : (
                  <Text className="py-3 text-sm text-muted-foreground">
                    {t("warden.studentDetail.noAllocation")}
                  </Text>
                )}
              </>

            {canEditAllocations && (data.allocations?.length ?? 0) > 1 ? (
              <>
                <SectionTitle title={t("warden.studentDetail.allocationHistory")} />
                {data.allocations
                  .filter((a) => a.status !== "ACTIVE")
                  .map((a, index, arr) => (
                    <View
                      key={a.id}
                      className={`flex-row justify-between py-3 ${
                        index === arr.length - 1 ? "" : "border-b border-border"
                      }`}
                    >
                      <Text className="text-xs text-muted-foreground">
                        {t("warden.studentDetail.room")} {a.rooms?.room_number ?? "—"}
                        {a.blocks?.name ? `, ${a.blocks.name}` : ""}
                      </Text>
                      <Text className="text-xs text-muted-foreground">{a.status}</Text>
                    </View>
                  ))}
              </>
            ) : null}
          </View>

          <View className="mx-4 mt-4 rounded-2xl border border-border bg-card p-4">
            <View className="mb-3 flex-row items-center gap-2">
              <ShieldCheck size={18} color={colors.primary} strokeWidth={1.8} />
              <View className="flex-1">
                <Text className="text-base font-semibold text-foreground">
                  {t("warden.studentDetail.kycTitle")}
                </Text>
                <Text className="text-xs text-muted-foreground">
                  {t("warden.studentDetail.kycSubtitle")}
                </Text>
              </View>
            </View>
            {documentsQ.isLoading ? <WardenKycQueueSkeleton rows={2} /> : null}
            {documentsQ.error ? (
              <Text className="py-4 text-center text-sm text-destructive">
                {(documentsQ.error as Error).message}
              </Text>
            ) : null}
            {!documentsQ.isLoading && !documentsQ.error && (documentsQ.data ?? []).length === 0 ? (
              <Text className="py-4 text-center text-sm text-muted-foreground">
                {t("warden.studentDetail.noDocuments")}
              </Text>
            ) : null}
            {(documentsQ.data ?? []).map((document) => (
              <DocumentRow
                key={document.id}
                document={document}
                canReview={canEditStudents}
                userId={roleQ.data?.userId ?? null}
              />
            ))}
          </View>
        </>
      )}
      </KeyboardAwareScroll>
    </View>
  );
}
