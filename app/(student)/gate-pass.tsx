/**
 * Student Gate Pass — request form + pass list + QR for APPROVED/ACTIVE passes.
 * QR payload: JSON.stringify({ id: passId, t: token }) — same as web.
 * Token hashed via sha256Hex before being stored as qr_token_hash.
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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { AlertCircle, Send } from "lucide-react-native";

import { supabase } from "@/lib/supabase";
import { useStudentSelf, useMyPasses, useKycComplete, formatDateTime } from "@/lib/student-queries";
import { sha256Hex, randomHex } from "@/lib/sha256";
import { QrCode } from "@/components/QrCode";
import { StudentScreenHeader } from "@/components/student/StudentScreenHeader";
import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";
import { useThemeColors } from "@/theme/use-theme-colors";

// ---------------------------------------------------------------------------
// Status badge
// ---------------------------------------------------------------------------

const PASS_STATUS_COLORS: Record<string, string> = {
  PENDING_WARDEN: "text-yellow-700",
  PENDING_PARENT: "text-yellow-700",
  APPROVED: "text-green-700",
  ACTIVE: "text-green-700",
  REJECTED: "text-red-700",
  COMPLETED: "text-muted-foreground",
  CANCELLED: "text-muted-foreground",
};

const GATE_PASS_PENDING = ["PENDING_WARDEN", "PENDING_PARENT"];

function PassStatusBadge({ status }: { status: string }) {
  const label = GATE_PASS_PENDING.includes(status) ? "Pending" : status;
  const color = PASS_STATUS_COLORS[status] ?? "text-muted-foreground";
  return (
    <View className="rounded-full border border-border px-2 py-0.5">
      <Text className={`text-xs font-medium ${color}`}>{label}</Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// QR card — rotates hash on mount then shows QR
// ---------------------------------------------------------------------------

interface PassRow {
  id: string;
  pass_number: string;
  status: string;
  reason: string;
  destination: string | null;
  out_at: string;
  expected_in_at: string;
  created_at: string;
  qr_token_hash: string | null;
}

function PassCard({ pass }: { pass: PassRow }) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const scannable = pass.status === "APPROVED" || pass.status === "ACTIVE";

  // Generate a fresh token and update the hash in the DB (same approach as web's reissueGatePassQrToken).
  // staleTime/gcTime Infinity → rotates once per page load, not on every re-render.
  const qrQ = useQuery({
    queryKey: ["gate-pass-qr", pass.id],
    enabled: scannable,
    staleTime: Infinity,
    gcTime: Infinity,
    queryFn: async () => {
      const token = randomHex(24);
      const hash = sha256Hex(token);
      // Student has update access on their own gate pass (RLS policy on gate_passes).
      const { error } = await supabase
        .from("gate_passes")
        .update({ qr_token_hash: hash })
        .eq("id", pass.id);
      if (error) throw new Error(error.message);
      return { token, qrPayload: JSON.stringify({ id: pass.id, t: token }) };
    },
  });

  return (
    <View className="mx-4 mb-3 rounded-2xl border border-border bg-card overflow-hidden">
      {/* Header */}
      <View className="flex-row items-center justify-between px-4 pt-4 pb-3 border-b border-border">
        <View className="flex-1 mr-2">
          <Text className="text-sm font-semibold text-foreground">{pass.pass_number || "Pass"}</Text>
          <Text className="text-xs text-muted-foreground mt-0.5" numberOfLines={1}>
            {pass.reason}
          </Text>
        </View>
        <PassStatusBadge status={pass.status} />
      </View>

      {/* Details */}
      <View className="px-4 py-3">
        <Text className="text-xs text-muted-foreground">
          Out: {formatDateTime(pass.out_at)} → In: {formatDateTime(pass.expected_in_at)}
        </Text>
        {pass.destination ? (
          <Text className="text-xs text-muted-foreground mt-0.5">To: {pass.destination}</Text>
        ) : null}
      </View>

      {/* QR section */}
      {scannable ? (
        <View className="border-t border-border px-4 py-4 items-center">
          {qrQ.isLoading ? (
            <View className="flex-row items-center gap-2">
              <ActivityIndicator size="small" color={colors.primary} />
              <Text className="text-xs text-muted-foreground">{t("student.gatePassQRPreparing")}</Text>
            </View>
          ) : qrQ.isError ? (
            <View className="items-center gap-2">
              <Text className="text-xs text-destructive">{t("student.gatePassQRError")}</Text>
              <Pressable
                accessibilityRole="button"
                className="rounded-lg border border-border px-3 py-1.5 active:opacity-70"
                onPress={() => qrQ.refetch()}
              >
                <Text className="text-xs font-medium text-foreground">{t("student.gatePassQRRetry")}</Text>
              </Pressable>
            </View>
          ) : qrQ.data ? (
            <View className="items-center gap-3">
              <View className="rounded-xl border border-border bg-white p-3">
                <QrCode value={qrQ.data.qrPayload} size={180} />
              </View>
              <Text className="text-xs text-muted-foreground">Show this QR at the gate</Text>
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Request form
// ---------------------------------------------------------------------------

function RequestForm({ studentId, student }: { studentId: string; student: { tenant_id: string; property_id: string; is_minor: boolean } }) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const [destination, setDestination] = useState("");
  const [outDate, setOutDate] = useState("");
  const [outTime, setOutTime] = useState("");
  const [inDate, setInDate] = useState("");
  const [inTime, setInTime] = useState("");

  const outAt = outDate && outTime ? `${outDate}T${outTime}:00` : "";
  const inAt = inDate && inTime ? `${inDate}T${inTime}:00` : "";
  const canSubmit = !!reason.trim() && !!outAt && !!inAt;

  const create = useMutation({
    mutationFn: async () => {
      const token = randomHex(24);
      const hash = sha256Hex(token);
      const requiresParent = student.is_minor;
      const initialStatus = requiresParent ? "PENDING_PARENT" : "PENDING_WARDEN";

      const { error } = await supabase.from("gate_passes").insert({
        tenant_id: student.tenant_id,
        property_id: student.property_id,
        student_id: studentId,
        pass_number: "",
        reason: reason.trim(),
        destination: destination.trim() || null,
        out_at: new Date(outAt).toISOString(),
        expected_in_at: new Date(inAt).toISOString(),
        status: initialStatus,
        requires_parent_approval: requiresParent,
        qr_token_hash: hash,
        qr_expires_at: new Date(inAt).toISOString(),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      setReason(""); setDestination(""); setOutDate(""); setOutTime(""); setInDate(""); setInTime("");
      qc.invalidateQueries({ queryKey: ["my-passes"] });
    },
  });

  return (
    <View className="mx-4 mb-5 rounded-2xl border border-border bg-card overflow-hidden">
      <View className="px-4 pt-4 pb-3 border-b border-border">
        <Text className="text-sm font-semibold text-foreground">{t("student.gatePassNew")}</Text>
      </View>
      <View className="p-4 gap-3">
        {/* Reason */}
        <View>
          <Text className="text-xs text-muted-foreground mb-1">{t("student.gatePassReason")} *</Text>
          <TextInput
            className="rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
            placeholder={t("student.gatePassReasonHint")}
            placeholderTextColor={colors.mutedForeground}
            value={reason}
            onChangeText={setReason}
            maxLength={200}
          />
        </View>

        {/* Destination */}
        <View>
          <Text className="text-xs text-muted-foreground mb-1">
            {t("student.gatePassDest")} {t("common.optional")}
          </Text>
          <TextInput
            className="rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
            placeholder="e.g. Home, Market"
            placeholderTextColor={colors.mutedForeground}
            value={destination}
            onChangeText={setDestination}
            maxLength={200}
          />
        </View>

        {/* Out date/time */}
        <View className="flex-row gap-2">
          <View className="flex-1">
            <Text className="text-xs text-muted-foreground mb-1">{t("student.gatePassOutDate")}</Text>
            <TextInput
              className="rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.mutedForeground}
              value={outDate}
              onChangeText={setOutDate}
              keyboardType="numbers-and-punctuation"
            />
          </View>
          <View className="flex-1">
            <Text className="text-xs text-muted-foreground mb-1">{t("student.gatePassOutTime")}</Text>
            <TextInput
              className="rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
              placeholder="HH:MM"
              placeholderTextColor={colors.mutedForeground}
              value={outTime}
              onChangeText={setOutTime}
              keyboardType="numbers-and-punctuation"
            />
          </View>
        </View>

        {/* In date/time */}
        <View className="flex-row gap-2">
          <View className="flex-1">
            <Text className="text-xs text-muted-foreground mb-1">{t("student.gatePassInDate")}</Text>
            <TextInput
              className="rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
              placeholder="YYYY-MM-DD"
              placeholderTextColor={colors.mutedForeground}
              value={inDate}
              onChangeText={setInDate}
              keyboardType="numbers-and-punctuation"
            />
          </View>
          <View className="flex-1">
            <Text className="text-xs text-muted-foreground mb-1">{t("student.gatePassInTime")}</Text>
            <TextInput
              className="rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-foreground"
              placeholder="HH:MM"
              placeholderTextColor={colors.mutedForeground}
              value={inTime}
              onChangeText={setInTime}
              keyboardType="numbers-and-punctuation"
            />
          </View>
        </View>

        {!canSubmit ? (
          <View className="flex-row items-center gap-1.5">
            <AlertCircle size={12} color={colors.mutedForeground} strokeWidth={1.8} />
            <Text className="text-xs text-muted-foreground flex-1">
              {!reason.trim() ? t("student.gatePassReasonHint") : t("student.gatePassDateTimeHint")}
            </Text>
          </View>
        ) : null}

        {create.isError ? (
          <Text className="text-xs text-destructive">
            {create.error instanceof Error ? create.error.message : "Failed to create pass."}
          </Text>
        ) : null}

        <Pressable
          accessibilityRole="button"
          className={`flex-row items-center justify-center gap-2 rounded-xl py-3.5 ${
            canSubmit && !create.isPending ? "bg-primary active:opacity-80" : "bg-muted"
          }`}
          disabled={!canSubmit || create.isPending}
          onPress={() => create.mutate()}
        >
          {create.isPending ? (
            <ActivityIndicator size="small" color={colors.primaryForeground} />
          ) : (
            <Send size={16} color={canSubmit ? colors.primaryForeground : colors.mutedForeground} strokeWidth={2} />
          )}
          <Text
            className={`text-sm font-semibold ${
              canSubmit ? "text-primary-foreground" : "text-muted-foreground"
            }`}
          >
            {create.isPending ? t("student.gatePassRequesting") : t("student.gatePassRequest")}
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

export default function StudentGatePassScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const tabBarInset = useStudentTabBarInset();
  const student = useStudentSelf();
  const s = student.data;
  const studentId = s?.id ?? null;
  const passes = useMyPasses(studentId);
  const { complete: kycComplete } = useKycComplete(studentId);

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
        title={t("student.gatePassTitle")}
        subtitle={t("student.gatePassDesc")}
      />

      {/* KYC gate */}
      {!kycComplete && studentId ? (
        <View className="mx-4 mb-4 rounded-2xl border border-destructive/20 bg-destructive/5 p-4">
          <Text className="text-sm font-semibold text-destructive">{t("student.kycBannerTitle")}</Text>
          <Text className="text-xs text-destructive/80 mt-0.5">
            Complete your KYC to request a gate pass.
          </Text>
        </View>
      ) : null}

      {/* Request form (only when kyc done) */}
      {kycComplete && s ? (
        <RequestForm
          studentId={s.id}
          student={{ tenant_id: s.tenant_id, property_id: s.property_id, is_minor: s.is_minor }}
        />
      ) : null}

      {/* My passes */}
      <View className="px-4 mb-3">
        <Text className="text-sm font-semibold text-foreground">{t("student.gatePassMyPasses")}</Text>
      </View>

      {passes.isLoading ? (
        <View className="px-4">
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : (passes.data ?? []).length === 0 ? (
        <View className="mx-4 rounded-2xl border border-border bg-card p-8 items-center">
          <Text className="text-sm text-muted-foreground">{t("student.gatePassEmpty")}</Text>
        </View>
      ) : (
        (passes.data ?? []).map((p) => (
          <PassCard key={p.id} pass={p as PassRow} />
        ))
      )}
    </ScrollView>
  );
}
