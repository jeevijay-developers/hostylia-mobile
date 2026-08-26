/**
 * Student tab layout — mirrors the web's student.tsx agreement gate.
 * Headerless shell: floating rounded tab bar with raised Gate Pass center action.
 * Profile lives inline beside each screen's heading/greeting.
 */
import { useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";
import { Tabs } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck } from "lucide-react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { BrandLockup } from "@/components/BrandLockup";
import { StudentTabBar } from "@/components/student/StudentTabBar";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";
import { fnv1a } from "@/lib/sha256";
import { useThemeColors } from "@/theme/use-theme-colors";

// Must match web AgreementViewer exactly — same text → same hash.
const AGREEMENT_TEXT = `HOSTYLIA STANDARD BOARDING AGREEMENT (v1)

By clicking Accept, you agree to abide by the hostel's code of conduct,
rent schedule, notice period, security deposit terms, and grievance
procedures as published by the property. This is a click-wrap acceptance
recorded with your IP address and timestamp as legal evidence.`;

interface AgreementGateProps {
  studentId: string;
  agreementId: string;
  templateVersion: string | null;
  onAccepted: () => void;
}

function AgreementGate({
  studentId: _studentId,
  agreementId,
  templateVersion,
  onAccepted,
}: AgreementGateProps) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const [checked, setChecked] = useState(false);
  const docHash = fnv1a(AGREEMENT_TEXT);

  const accept = useMutation({
    mutationFn: async () => {
      const now = new Date().toISOString();
      const { error } = await supabase
        .from("agreements")
        .update({
          status: "SIGNED",
          signed_at: now,
          signature_method: "CLICK_CONSENT",
          signature_evidence: {
            accepted_at: now,
            ip_address: "mobile",
            user_agent: "Hostylia Mobile App",
            document_hash: docHash,
          },
        })
        .eq("id", agreementId);
      if (error) throw new Error(error.message);

      const { error: advErr } = await supabase.rpc(
        "advance_allocation_after_signing",
        {
          p_agreement_id: agreementId,
        },
      );
      if (advErr) {
        console.warn(
          "[AgreementGate] advance_allocation RPC error:",
          advErr.message,
        );
      }
    },
    onSuccess: onAccepted,
  });

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ padding: 20, paddingBottom: 48 }}
      showsVerticalScrollIndicator={false}
    >
      <View className="mb-6 items-center">
        <BrandLockup variant="lockup" height={28} isDecorative />
      </View>

      <Text className="mb-1 text-xl font-bold text-foreground">
        {t("student.agreementGateTitle")}
      </Text>
      <Text className="mb-6 text-sm text-muted-foreground">
        {t("student.agreementGateDesc")}
      </Text>

      <View className="mb-5 overflow-hidden rounded-2xl border border-border bg-card">
        <View className="flex-row items-center justify-between border-b border-border px-4 pb-3 pt-4">
          <Text className="text-sm font-semibold text-foreground">
            {t("student.agreementTitle")}
          </Text>
          {templateVersion ? (
            <Text className="text-xs text-muted-foreground">v{templateVersion}</Text>
          ) : null}
        </View>
        <View className="p-4">
          <Text className="font-mono text-xs leading-5 text-muted-foreground">
            {AGREEMENT_TEXT}
          </Text>
        </View>
      </View>

      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        className="mb-5 flex-row items-start gap-3"
        onPress={() => setChecked((v) => !v)}
      >
        <View
          className={`mt-0.5 h-5 w-5 items-center justify-center rounded border-2 ${
            checked ? "border-primary bg-primary" : "border-border bg-card"
          }`}
        >
          {checked ? (
            <ShieldCheck
              size={12}
              color={colors.primaryForeground}
              strokeWidth={2.5}
            />
          ) : null}
        </View>
        <Text className="flex-1 text-sm leading-5 text-foreground">
          {t("student.agreementCheck")}
        </Text>
      </Pressable>

      <Pressable
        accessibilityRole="button"
        className={`items-center rounded-xl py-4 ${
          checked && !accept.isPending
            ? "bg-primary active:opacity-80"
            : "bg-muted"
        }`}
        disabled={!checked || accept.isPending}
        onPress={() => accept.mutate()}
      >
        {accept.isPending ? (
          <ActivityIndicator color={colors.primaryForeground} size="small" />
        ) : (
          <Text
            className={`text-sm font-semibold ${
              checked ? "text-primary-foreground" : "text-muted-foreground"
            }`}
          >
            {t("student.agreementAccept")}
          </Text>
        )}
      </Pressable>

      {accept.isError ? (
        <Text className="mt-3 text-center text-xs text-destructive">
          {accept.error instanceof Error
            ? accept.error.message
            : "Failed to accept agreement."}
        </Text>
      ) : null}
    </ScrollView>
  );
}

export default function StudentLayout() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const colors = useThemeColors();
  const insets = useSafeAreaInsets();
  const { data: resolved } = useResolvedRole();
  const userId = resolved?.userId ?? null;

  const gateQ = useQuery({
    queryKey: ["student-agreement-gate", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { data: student } = await supabase
        .from("students")
        .select("id")
        .eq("profile_id", userId!)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!student) {
        return {
          studentId: null as string | null,
          pending: false,
          agreementId: null as string | null,
          templateVersion: null as string | null,
        };
      }

      const { data: agreement } = await supabase
        .from("agreements")
        .select("id, status, template_version")
        .eq("student_id", student.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      const pending = !!agreement && agreement.status !== "SIGNED";
      return {
        studentId: student.id,
        pending,
        agreementId: agreement?.id ?? null,
        templateVersion:
          (agreement as { template_version?: string } | null)
            ?.template_version ?? null,
      };
    },
  });

  if (gateQ.isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  if (gateQ.data?.pending && gateQ.data.studentId && gateQ.data.agreementId) {
    return (
      <AgreementGate
        studentId={gateQ.data.studentId}
        agreementId={gateQ.data.agreementId}
        templateVersion={gateQ.data.templateVersion}
        onAccepted={() =>
          qc.invalidateQueries({ queryKey: ["student-agreement-gate", userId] })
        }
      />
    );
  }

  return (
    <View className="flex-1 bg-background" style={{ paddingTop: insets.top }}>
      <Tabs
        tabBar={(props) => <StudentTabBar {...props} />}
        screenOptions={{ headerShown: false }}
      >
        <Tabs.Screen name="home" options={{ title: t("student.home") }} />
        <Tabs.Screen name="fees" options={{ title: t("student.fees") }} />
        <Tabs.Screen name="gate-pass" options={{ title: t("student.gatePass") }} />
        <Tabs.Screen name="mess" options={{ title: t("student.mess") }} />
        <Tabs.Screen name="complaints" options={{ title: t("student.complaints") }} />
        <Tabs.Screen name="profile" options={{ href: null, title: t("student.profile") }} />
        <Tabs.Screen name="profile-edit" options={{ href: null, title: t("student.profileEdit") }} />
      </Tabs>
    </View>
  );
}
