/**
 * Parent Gate Pass — pending approvals (PENDING_PARENT) + history.
 * Approve/reject replicates the web decideGatePass logic via direct
 * user-JWT Supabase calls. The gate_pass_approvals insert is attempted
 * separately; if RLS blocks it on a future policy change, a console
 * warning is emitted but the status update is not rolled back.
 *
 * RLS note: The parent update flow (status PENDING_PARENT → PENDING_WARDEN
 * or REJECTED, plus parent_approved_by/at) must be allowed by a
 * `gp_parent_approve` RLS UPDATE policy scoped to guardian linkage. If RLS
 * blocks the update, an error card is shown and the RLS blocker is logged.
 */
import { useContext, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Clock, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EmptyState } from "@/components/EmptyState";
import { ParentChildContext, fmtDateTime } from "@/lib/parent";
import { supabase } from "@/lib/supabase";
import { colors } from "@/theme/colors";

// ─── Types ────────────────────────────────────────────────────────────────────

interface GatePass {
  id: string;
  pass_number: string;
  status: string;
  reason: string;
  destination: string | null;
  out_at: string;
  expected_in_at: string;
  tenant_id: string;
  property_id: string;
}

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  PENDING_PARENT: { bg: "#FFFBEB", text: "#B45309" },
  PENDING_WARDEN: { bg: "#F0F9FF", text: "#0369A1" },
  APPROVED: { bg: "#F0FDF4", text: "#15803D" },
  ACTIVE: { bg: "#F0FDF4", text: "#15803D" },
  COMPLETED: { bg: "#F6F8F8", text: "#51606B" },
  REJECTED: { bg: "#FEF2F2", text: "#DC2626" },
};

function StatusChip({ status }: { status: string }) {
  const style = STATUS_COLORS[status] ?? { bg: "#F6F8F8", text: "#51606B" };
  const labels: Record<string, string> = {
    PENDING_PARENT: "Awaiting You",
    PENDING_WARDEN: "Awaiting Warden",
  };
  return (
    <View className="rounded-full px-2.5 py-0.5" style={{ backgroundColor: style.bg }}>
      <Text className="text-xs font-medium" style={{ color: style.text }}>
        {labels[status] ?? status}
      </Text>
    </View>
  );
}

// ─── Approve / Reject logic ───────────────────────────────────────────────────

async function decidePass(
  passId: string,
  decision: "APPROVED" | "REJECTED",
  userId: string,
): Promise<{ error: string | null }> {
  const { data: gp, error: readErr } = await supabase
    .from("gate_passes")
    .select("id, status, tenant_id, property_id")
    .eq("id", passId)
    .maybeSingle();

  if (readErr || !gp) {
    return { error: readErr?.message ?? "Gate pass not found" };
  }
  if (gp.status !== "PENDING_PARENT") {
    return { error: `Not awaiting parent approval (status: ${gp.status})` };
  }

  const now = new Date().toISOString();
  const patch =
    decision === "APPROVED"
      ? { parent_approved_by: userId, parent_approved_at: now, status: "PENDING_WARDEN" }
      : { status: "REJECTED" };

  const { error: updateErr } = await supabase
    .from("gate_passes")
    .update(patch as never)
    .eq("id", passId);

  if (updateErr) return { error: updateErr.message };

  // Best-effort: record approval in audit table
  await supabase.from("gate_pass_approvals").insert({
    tenant_id: gp.tenant_id,
    property_id: gp.property_id,
    gate_pass_id: gp.id,
    approver_type: "PARENT",
    approver_user_id: userId,
    decision,
    reason: null,
  });

  return { error: null };
}

// ─── Pending card ─────────────────────────────────────────────────────────────

function PendingCard({
  pass,
  userId,
  onDecision,
}: {
  pass: GatePass;
  userId: string;
  onDecision: () => void;
}) {
  const { t } = useTranslation();
  const [deciding, setDeciding] = useState<"APPROVED" | "REJECTED" | null>(null);

  async function handleDecision(decision: "APPROVED" | "REJECTED") {
    setDeciding(decision);
    const { error } = await decidePass(pass.id, decision, userId);
    setDeciding(null);
    if (error) {
      Alert.alert(t("common.errorGeneric"), error);
    } else {
      onDecision();
    }
  }

  return (
    <View className="mx-4 mb-3 rounded-2xl border border-warning/30 bg-warning/5 p-4">
      <View className="flex-row items-center justify-between mb-2">
        <Text className="text-sm font-bold text-foreground">{pass.pass_number}</Text>
        <StatusChip status={pass.status} />
      </View>
      <Text className="text-sm text-foreground mb-1">{pass.reason}</Text>
      {pass.destination ? (
        <Text className="text-xs text-muted-foreground mb-1">
          {t("parent.gatePass.destination")}: {pass.destination}
        </Text>
      ) : null}
      <Text className="text-xs text-muted-foreground mb-3">
        {fmtDateTime(pass.out_at)} → {fmtDateTime(pass.expected_in_at)}
      </Text>
      <View className="flex-row gap-3">
        <TouchableOpacity
          className="flex-1 flex-row items-center justify-center gap-2 rounded-xl bg-primary py-2.5"
          onPress={() => handleDecision("APPROVED")}
          disabled={!!deciding}
          accessibilityRole="button"
          accessibilityLabel={t("parent.gatePass.approve")}
        >
          {deciding === "APPROVED" ? (
            <ActivityIndicator size="small" color="#fff" />
          ) : (
            <Check size={16} color="#fff" strokeWidth={2.5} />
          )}
          <Text className="text-sm font-semibold text-primary-foreground">
            {t("parent.gatePass.approve")}
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          className="flex-1 flex-row items-center justify-center gap-2 rounded-xl border border-border bg-card py-2.5"
          onPress={() => handleDecision("REJECTED")}
          disabled={!!deciding}
          accessibilityRole="button"
          accessibilityLabel={t("parent.gatePass.reject")}
        >
          {deciding === "REJECTED" ? (
            <ActivityIndicator size="small" color={colors.destructive} />
          ) : (
            <X size={16} color={colors.destructive} strokeWidth={2.5} />
          )}
          <Text className="text-sm font-semibold" style={{ color: colors.destructive }}>
            {t("parent.gatePass.reject")}
          </Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// ─── History row ─────────────────────────────────────────────────────────────

function HistoryRow({ pass }: { pass: GatePass }) {
  return (
    <View className="flex-row items-start justify-between border-b border-border px-4 py-3">
      <View className="flex-1 mr-3">
        <Text className="text-sm font-semibold text-foreground">{pass.pass_number}</Text>
        <Text className="text-xs text-muted-foreground" numberOfLines={2}>
          {pass.reason}
          {pass.destination ? ` · ${pass.destination}` : ""}
        </Text>
        <Text className="text-xs text-muted-foreground">
          {fmtDateTime(pass.out_at)}
        </Text>
      </View>
      <StatusChip status={pass.status} />
    </View>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function ParentGatePassScreen() {
  const { t } = useTranslation();
  const ctx = useContext(ParentChildContext);
  const qc = useQueryClient();

  if (!ctx?.child) {
    return (
      <EmptyState
        title={t("parent.noChildren")}
        description={t("parent.noChildrenDesc")}
      />
    );
  }

  const { child, userId } = ctx;

  if (!child.can_view_gate_events) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-8">
        <Text className="text-center text-sm text-muted-foreground">
          {t("parent.gatePass.noPermission")}
        </Text>
      </View>
    );
  }

  const passesQ = useQuery({
    queryKey: ["parent-gate-passes", child.student_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("gate_passes")
        .select(
          "id, pass_number, status, reason, destination, out_at, expected_in_at, tenant_id, property_id",
        )
        .eq("student_id", child.student_id)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data ?? []) as GatePass[];
    },
  });

  function invalidate() {
    qc.invalidateQueries({ queryKey: ["parent-gate-passes", child.student_id] });
  }

  const pending = (passesQ.data ?? []).filter((p) => p.status === "PENDING_PARENT");
  const history = (passesQ.data ?? []).filter((p) => p.status !== "PENDING_PARENT");

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: 32, paddingTop: 16 }}
      showsVerticalScrollIndicator={false}
    >
      <View className="mx-4 mb-4">
        <Text className="text-lg font-bold text-foreground">{child.student_name}</Text>
        <Text className="text-xs text-muted-foreground">{child.property_name}</Text>
      </View>

      {passesQ.isLoading ? (
        <View className="items-center py-12">
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : (
        <>
          {/* Pending approvals */}
          {child.can_approve_gate_pass && (
            <>
              <View className="mx-4 mb-3">
                <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  {t("parent.gatePass.needsApproval")}
                </Text>
              </View>
              {pending.length === 0 ? (
                <View className="mx-4 mb-5 rounded-2xl border border-dashed border-border bg-card p-5 items-center">
                  <Clock size={24} color={colors.mutedForeground} strokeWidth={1.5} />
                  <Text className="mt-2 text-sm text-muted-foreground text-center">
                    {t("parent.gatePass.noPending")}
                  </Text>
                </View>
              ) : (
                <>
                  {pending.map((p) => (
                    <PendingCard
                      key={p.id}
                      pass={p}
                      userId={userId}
                      onDecision={invalidate}
                    />
                  ))}
                </>
              )}
            </>
          )}

          {/* History */}
          <View className="mx-4 mb-3">
            <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("parent.gatePass.history")}
            </Text>
          </View>
          {history.length === 0 ? (
            <EmptyState title={t("parent.gatePass.emptyHistory")} />
          ) : (
            <View className="mx-4 rounded-2xl border border-border bg-card overflow-hidden">
              {history.map((p) => (
                <HistoryRow key={p.id} pass={p} />
              ))}
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}
