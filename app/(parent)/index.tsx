/**
 * Parent Home — real child snapshot: name, property, bed, status, outstanding
 * fees summary, recent notices. Uses ParentChildContext set up in _layout.tsx.
 */
import { useContext } from "react";
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import {
  BedDouble,
  Bell,
  Building2,
  IndianRupee,
  MapPin,
  Shield,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EmptyState } from "@/components/EmptyState";
import { LegalLinks } from "@/components/LegalLinks";
import { ParentChildContext, formatInr, useLinkedChildren } from "@/lib/parent";
import { useResolvedRole } from "@/lib/user-role";
import { supabase } from "@/lib/supabase";
import { colors } from "@/theme/colors";

// ─── Sub-components ───────────────────────────────────────────────────────────

function MetaRow({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
}) {
  return (
    <View className="flex-row items-center gap-3">
      <View className="h-8 w-8 items-center justify-center rounded-lg bg-default">
        {icon}
      </View>
      <View className="flex-1">
        <Text className="text-xs text-muted-foreground">{label}</Text>
        <Text className="text-sm font-semibold text-foreground">{value}</Text>
      </View>
    </View>
  );
}

function StatusBadge({ status }: { status: string }) {
  const isActive = status === "ACTIVE";
  return (
    <View
      className={`rounded-full px-2.5 py-0.5 ${isActive ? "bg-success/10" : "bg-default"}`}
    >
      <Text
        className={`text-xs font-medium ${isActive ? "text-success" : "text-muted-foreground"}`}
      >
        {status}
      </Text>
    </View>
  );
}

function FeesSummary({ studentId, canPayFees }: { studentId: string; canPayFees: boolean }) {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ["parent-dues", studentId],
    enabled: canPayFees,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoices")
        .select("balance_paise")
        .eq("student_id", studentId)
        .in("status", ["ISSUED", "PARTIALLY_PAID", "OVERDUE"])
        .is("deleted_at", null);
      if (error) throw error;
      return (data ?? []).reduce((sum, inv) => sum + (inv.balance_paise ?? 0), 0);
    },
  });

  if (!canPayFees) return null;
  if (q.isLoading) {
    return (
      <View className="mt-3 rounded-xl border border-border bg-default/30 p-3">
        <ActivityIndicator size="small" color={colors.primary} />
      </View>
    );
  }

  const due = q.data ?? 0;
  return (
    <View
      className={`mt-3 rounded-xl border p-3 ${
        due > 0 ? "border-warning/30 bg-warning/5" : "border-success/20 bg-success/5"
      }`}
    >
      <View className="flex-row items-center justify-between">
        <View className="flex-row items-center gap-2">
          <IndianRupee
            size={15}
            color={due > 0 ? "#B45309" : "#15803D"}
            strokeWidth={2}
          />
          <Text className="text-sm font-medium text-foreground">
            {t("parent.home.outstanding")}
          </Text>
        </View>
        <Text
          className={`text-base font-bold ${due > 0 ? "text-warning" : "text-success"}`}
        >
          {formatInr(due)}
        </Text>
      </View>
    </View>
  );
}

function RecentNotices({ propertyId }: { propertyId: string }) {
  const { t } = useTranslation();
  const q = useQuery({
    queryKey: ["parent-notices", propertyId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notices")
        .select("id, title, body, audience, created_at")
        .eq("property_id", propertyId)
        .in("audience", ["ALL", "PARENTS"])
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(5);
      if (error) throw error;
      return data ?? [];
    },
  });

  if (q.isLoading) {
    return <ActivityIndicator size="small" color={colors.primary} />;
  }

  const items = q.data ?? [];
  if (items.length === 0) {
    return (
      <Text className="text-sm text-muted-foreground px-1">
        {t("parent.home.noNotices")}
      </Text>
    );
  }

  return (
    <View className="gap-2">
      {items.map((n) => (
        <View
          key={n.id}
          className="rounded-xl border border-info/20 bg-info/5 p-3"
        >
          <View className="flex-row items-start gap-2">
            <Bell size={14} color={colors.primary} strokeWidth={1.8} style={{ marginTop: 2 }} />
            <View className="flex-1">
              <Text className="text-sm font-semibold text-foreground">{n.title}</Text>
              {n.body ? (
                <Text className="mt-0.5 text-xs leading-4 text-muted-foreground" numberOfLines={2}>
                  {n.body}
                </Text>
              ) : null}
            </View>
          </View>
        </View>
      ))}
    </View>
  );
}

// ─── ChildSwitcher ────────────────────────────────────────────────────────────

function ChildSwitcher() {
  const ctx = useContext(ParentChildContext);
  if (!ctx || ctx.children.length <= 1) return null;
  const { children, child, setChildId } = ctx;

  return (
    <View className="mx-4 mb-4">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="gap-2">
        <View className="flex-row gap-2 py-1">
          {children.map((c) => {
            const active = c.student_id === child.student_id;
            return (
              <View
                key={c.student_id}
                className={`rounded-full border px-4 py-1.5 ${
                  active
                    ? "border-primary bg-primary"
                    : "border-border bg-card"
                }`}
              >
                <Text
                  className={`text-sm font-medium ${
                    active ? "text-primary-foreground" : "text-foreground"
                  }`}
                  onPress={() => setChildId(c.student_id)}
                >
                  {c.student_name}
                </Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function ParentHomeScreen() {
  const { t } = useTranslation();
  const roleQ = useResolvedRole();
  const userId = roleQ.data?.userId ?? null;
  const childrenQ = useLinkedChildren(userId);
  const ctx = useContext(ParentChildContext);

  if (roleQ.isLoading || childrenQ.isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (!ctx || !ctx.child) {
    return (
      <EmptyState
        title={t("parent.noChildren")}
        description={t("parent.noChildrenDesc")}
      />
    );
  }

  const { child } = ctx;

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: 32 }}
      showsVerticalScrollIndicator={false}
    >
      {/* Child switcher — only shows when linked to multiple students */}
      <View className="pt-4">
        <ChildSwitcher />
      </View>

      {/* Child identity card */}
      <View className="mx-4 rounded-2xl border border-border bg-card p-4 mb-4">
        <View className="flex-row items-center justify-between mb-3">
          <Text className="text-lg font-bold text-foreground">{child.student_name}</Text>
          <StatusBadge status={child.status} />
        </View>

        <View className="gap-3">
          <MetaRow
            icon={<Building2 size={15} color={colors.primary} strokeWidth={1.8} />}
            label={t("parent.home.property")}
            value={child.property_name || "—"}
          />
          <MetaRow
            icon={<BedDouble size={15} color={colors.primary} strokeWidth={1.8} />}
            label={t("parent.home.bed")}
            value={child.bed_code ?? "—"}
          />
          <MetaRow
            icon={<Shield size={15} color={colors.primary} strokeWidth={1.8} />}
            label={t("parent.home.allocationStatus")}
            value={child.allocation_status ?? "—"}
          />
          <MetaRow
            icon={<MapPin size={15} color={colors.primary} strokeWidth={1.8} />}
            label={t("parent.home.location")}
            value={child.property_name || "—"}
          />
        </View>

        <FeesSummary studentId={child.student_id} canPayFees={child.can_pay_fees} />
      </View>

      {/* Notices */}
      <View className="mx-4">
        <Text className="mb-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {t("parent.home.noticesSection")}
        </Text>
        <RecentNotices propertyId={child.property_id} />
      </View>

      <View className="mx-4 mt-8 mb-4">
        <LegalLinks />
      </View>
    </ScrollView>
  );
}
