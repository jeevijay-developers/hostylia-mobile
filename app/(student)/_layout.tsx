/**
 * Student tab layout — mirrors the web's student.tsx agreement gate.
 * If the student's latest agreement is not SIGNED, all tab content is
 * replaced by a click-wrap accept UI. Tabs are restored once signed.
 */
import { useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, View } from "react-native";
import { Tabs, useRouter } from "expo-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  DoorOpen,
  Home,
  IndianRupee,
  MessageSquare,
  ShieldCheck,
  UserCircle,
  UtensilsCrossed,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { BrandLockup } from "@/components/BrandLockup";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";
import { fnv1a } from "@/lib/sha256";
import { colors } from "@/theme/colors";

const TAB_ICON_SIZE = 22;

function TabIcon(
  Icon: React.ComponentType<{ size: number; color: string; strokeWidth?: number }>,
  focused: boolean,
) {
  return (
    <Icon
      size={TAB_ICON_SIZE}
      color={focused ? colors.primary : colors.mutedForeground}
      strokeWidth={focused ? 2.2 : 1.8}
    />
  );
}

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

function AgreementGate({ studentId: _studentId, agreementId, templateVersion, onAccepted }: AgreementGateProps) {
  const { t } = useTranslation();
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

      // Advance allocation to PENDING_PAYMENT (SECURITY DEFINER RPC — student can call)
      const { error: advErr } = await supabase.rpc("advance_allocation_after_signing", {
        p_agreement_id: agreementId,
      });
      if (advErr) {
        // Non-fatal — allocation might already be in the right state
        console.warn("[AgreementGate] advance_allocation RPC error:", advErr.message);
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
      {/* Header */}
      <View className="mb-6 items-center">
        <BrandLockup variant="lockup" height={28} isDecorative />
      </View>

      <Text className="text-xl font-bold text-foreground mb-1">
        {t("student.agreementGateTitle")}
      </Text>
      <Text className="text-sm text-muted-foreground mb-6">
        {t("student.agreementGateDesc")}
      </Text>

      {/* Agreement card */}
      <View className="rounded-2xl border border-border bg-card overflow-hidden mb-5">
        <View className="flex-row items-center justify-between px-4 pt-4 pb-3 border-b border-border">
          <Text className="text-sm font-semibold text-foreground">
            {t("student.agreementTitle")}
          </Text>
          {templateVersion ? (
            <Text className="text-xs text-muted-foreground">v{templateVersion}</Text>
          ) : null}
        </View>
        <View className="p-4">
          <Text className="text-xs leading-5 text-muted-foreground font-mono">
            {AGREEMENT_TEXT}
          </Text>
        </View>
      </View>

      {/* Checkbox row */}
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        className="flex-row items-start gap-3 mb-5"
        onPress={() => setChecked((v) => !v)}
      >
        <View
          className={`mt-0.5 h-5 w-5 rounded border-2 items-center justify-center ${
            checked ? "border-primary bg-primary" : "border-border bg-card"
          }`}
        >
          {checked ? (
            <ShieldCheck size={12} color={colors.primaryForeground} strokeWidth={2.5} />
          ) : null}
        </View>
        <Text className="flex-1 text-sm text-foreground leading-5">
          {t("student.agreementCheck")}
        </Text>
      </Pressable>

      {/* Accept button */}
      <Pressable
        accessibilityRole="button"
        className={`rounded-xl py-4 items-center ${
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
          {accept.error instanceof Error ? accept.error.message : "Failed to accept agreement."}
        </Text>
      ) : null}
    </ScrollView>
  );
}

export default function StudentLayout() {
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const { data: resolved } = useResolvedRole();
  const userId = resolved?.userId ?? null;

  // Agreement gate query — matches web's "student-agreement-gate" key.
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
      if (!student) return { studentId: null as string | null, pending: false, agreementId: null as string | null, templateVersion: null as string | null };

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
        templateVersion: (agreement as { template_version?: string } | null)?.template_version ?? null,
      };
    },
  });

  // Loading state
  if (gateQ.isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  // Agreement gate — block all tabs until signed
  if (gateQ.data?.pending && gateQ.data.studentId && gateQ.data.agreementId) {
    return (
      <AgreementGate
        studentId={gateQ.data.studentId}
        agreementId={gateQ.data.agreementId}
        templateVersion={gateQ.data.templateVersion}
        onAccepted={() => qc.invalidateQueries({ queryKey: ["student-agreement-gate", userId] })}
      />
    );
  }

  // Normal tab shell
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: colors.card },
        headerShadowVisible: false,
        headerTintColor: colors.foreground,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.mutedForeground,
        tabBarStyle: {
          backgroundColor: colors.card,
          borderTopColor: colors.border,
          borderTopWidth: 1,
          height: 60,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: {
          fontSize: 10,
          fontWeight: "500",
        },
        headerRight: () => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("student.profile")}
            className="mr-4 h-8 w-8 items-center justify-center rounded-full bg-muted"
            onPress={() => router.push("/(student)/profile")}
          >
            <UserCircle size={22} color={colors.primary} strokeWidth={1.8} />
          </Pressable>
        ),
      }}
    >
      <Tabs.Screen
        name="home"
        options={{
          title: t("student.home"),
          tabBarIcon: ({ focused }) => TabIcon(Home, focused),
          headerTitle: () => (
            <BrandLockup variant="lockup" height={24} isDecorative />
          ),
        }}
      />
      <Tabs.Screen
        name="fees"
        options={{
          title: t("student.fees"),
          tabBarIcon: ({ focused }) => TabIcon(IndianRupee, focused),
        }}
      />
      <Tabs.Screen
        name="gate-pass"
        options={{
          title: t("student.gatePass"),
          tabBarIcon: ({ focused }) => TabIcon(DoorOpen, focused),
        }}
      />
      <Tabs.Screen
        name="mess"
        options={{
          title: t("student.mess"),
          tabBarIcon: ({ focused }) => TabIcon(UtensilsCrossed, focused),
        }}
      />
      <Tabs.Screen
        name="complaints"
        options={{
          title: t("student.complaints"),
          tabBarIcon: ({ focused }) => TabIcon(MessageSquare, focused),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          href: null,
          title: t("student.profile"),
        }}
      />
    </Tabs>
  );
}
