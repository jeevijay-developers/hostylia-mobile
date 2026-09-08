import { useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { KeyboardAwareField } from "@/components/ui/KeyboardAwareScroll";
import { WardenSectionCard } from "@/components/warden/ui";
import { WardenTowerMark } from "@/components/warden/WardenTowerMark";
import { useAppToast } from "@/hooks/use-app-toast";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";
import { WardenKycQueueSkeleton } from "@/components/warden/WardenSkeletons";
import { useThemeColors } from "@/theme/use-theme-colors";

interface PendingKycDoc {
  id: string;
  document_type: string;
  owner_id: string;
  created_at: string;
  student: { id: string; full_name: string; admission_number: string } | null;
}

function formatDocumentType(documentType: string) {
  return documentType.replace(/_/g, " ");
}

function useKycQueue() {
  return useQuery({
    queryKey: ["kyc-pending-queue"],
    queryFn: async (): Promise<PendingKycDoc[]> => {
      const { data: docs, error } = await supabase
        .from("documents")
        .select("id, document_type, owner_id, created_at")
        .eq("owner_type", "STUDENT")
        .eq("verification_status", "PENDING")
        .is("deleted_at", null)
        .order("created_at", { ascending: true });
      if (error) throw error;
      const ownerIds = [...new Set((docs ?? []).map((d) => d.owner_id))];
      if (ownerIds.length === 0) return [];
      const { data: students } = await supabase
        .from("students")
        .select("id, full_name, admission_number")
        .in("id", ownerIds);
      const byId = new Map((students ?? []).map((s) => [s.id, s]));
      return (docs ?? []).map((d) => ({ ...d, student: byId.get(d.owner_id) ?? null }));
    },
  });
}

function KycEmptyState({ title }: { title: string }) {
  const colors = useThemeColors();
  return (
    <View
      className="items-center rounded-2xl border border-dashed border-border/80 bg-card px-6 py-12"
    >
      <View className="relative mb-4 items-center justify-center">
        <View
          className="absolute h-24 w-24 rounded-full"
          style={{ backgroundColor: `${colors.primary}1A` }}
        />
        <WardenTowerMark size={64} color={`${colors.primary}4D`} />
      </View>
      <Text className="text-center text-base font-semibold text-foreground">{title}</Text>
    </View>
  );
}

export function KycApprovalQueueCard() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const kycQ = useKycQueue();

  return (
    <WardenSectionCard
      title={t("warden.kyc.title")}
      titleAccessory={<ShieldCheck size={16} color={colors.primary} strokeWidth={2} />}
    >
      {kycQ.isLoading ? (
        <WardenKycQueueSkeleton rows={2} />
      ) : null}
      {!kycQ.isLoading && (kycQ.data ?? []).length === 0 ? (
        <KycEmptyState title={t("warden.kyc.empty")} />
      ) : null}
      {(kycQ.data ?? []).map((doc) => (
        <KycQueueRow key={doc.id} doc={doc} />
      ))}
    </WardenSectionCard>
  );
}

function KycQueueRow({ doc }: { doc: PendingKycDoc }) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const toast = useAppToast();
  const qc = useQueryClient();
  const role = useResolvedRole();
  const userId = role.data?.userId ?? null;
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");

  const invalidate = () => {
    void qc.invalidateQueries({ queryKey: ["kyc-pending-queue"] });
    void qc.invalidateQueries({ queryKey: ["student-docs", doc.owner_id] });
    void qc.invalidateQueries({ queryKey: ["kyc-complete", doc.owner_id] });
  };

  const approve = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("documents")
        .update({
          verification_status: "VERIFIED",
          verified_by: userId,
          verified_at: new Date().toISOString(),
          rejection_reason: null,
        })
        .eq("id", doc.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: invalidate,
    onError: (e) =>
      toast.show({
        variant: "danger",
        label: t("common.error"),
        description: e instanceof Error ? e.message : t("warden.kyc.approveFailed"),
      }),
  });

  const reject = useMutation({
    mutationFn: async () => {
      if (!reason.trim()) throw new Error(t("warden.kyc.reasonRequired"));
      const { error } = await supabase
        .from("documents")
        .update({
          verification_status: "REJECTED",
          verified_by: userId,
          verified_at: new Date().toISOString(),
          rejection_reason: reason.trim(),
        })
        .eq("id", doc.id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      setRejecting(false);
      setReason("");
      invalidate();
    },
    onError: (e) =>
      toast.show({
        variant: "danger",
        label: t("common.error"),
        description: e instanceof Error ? e.message : t("warden.kyc.rejectFailed"),
      }),
  });

  return (
    <View className="mb-2 rounded-xl border border-border bg-background p-3">
      <Text className="text-sm font-semibold text-foreground">
        {doc.student?.full_name ?? t("warden.kyc.unknownStudent")}
      </Text>
      <Text className="mt-0.5 text-xs text-muted-foreground">
        {formatDocumentType(doc.document_type)}
        {doc.student?.admission_number ? ` · ${doc.student.admission_number}` : ""}
      </Text>

      {rejecting ? (
        <View className="mt-2 gap-2">
          <KeyboardAwareField>
            {({ onFocus }) => (
              <TextInput
                value={reason}
                onChangeText={setReason}
                onFocus={onFocus}
                placeholder={t("warden.kyc.reasonPlaceholder")}
                placeholderTextColor={colors.mutedForeground}
                className="min-h-11 rounded-lg border border-border bg-card px-3 text-sm text-foreground"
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
              onPress={() => reject.mutate()}
              disabled={reject.isPending}
              className="min-h-11 flex-1 items-center justify-center rounded-xl bg-destructive"
            >
              <Text className="text-sm font-semibold text-destructive-foreground">
                {t("warden.kyc.reject")}
              </Text>
            </Pressable>
          </View>
        </View>
      ) : (
        <View className="mt-2 flex-row gap-2">
          <Pressable
            onPress={() => approve.mutate()}
            disabled={approve.isPending}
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
      )}
    </View>
  );
}
