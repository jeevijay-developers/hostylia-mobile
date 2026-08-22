/**
 * Parent Complaints — read-only list of the linked child's complaints.
 * Permission-gated: can_view_complaints.
 * RLS (comp_parent_read) already enforces guardian linkage + flag.
 */
import { useContext } from "react";
import {
  ActivityIndicator,
  ScrollView,
  Text,
  View,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import {
  CheckCircle2,
  Circle,
  Clock,
  TriangleAlert,
  XCircle,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EmptyState } from "@/components/EmptyState";
import { ParentChildContext, fmtDate } from "@/lib/parent";
import { supabase } from "@/lib/supabase";
import { colors } from "@/theme/colors";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Complaint {
  id: string;
  complaint_number: string;
  title: string;
  description: string | null;
  status: string;
  priority: string;
  created_at: string;
  resolved_at: string | null;
  resolution_summary: string | null;
  complaint_categories: { name: string } | null;
}

// ─── Status helpers ───────────────────────────────────────────────────────────

const STATUS_META: Record<
  string,
  { bg: string; text: string; Icon: typeof CheckCircle2 }
> = {
  OPEN: { bg: "#F0F9FF", text: "#0369A1", Icon: Circle },
  IN_PROGRESS: { bg: "#FFFBEB", text: "#B45309", Icon: Clock },
  RESOLVED: { bg: "#F0FDF4", text: "#15803D", Icon: CheckCircle2 },
  CLOSED: { bg: "#F6F8F8", text: "#51606B", Icon: CheckCircle2 },
  REJECTED: { bg: "#FEF2F2", text: "#DC2626", Icon: XCircle },
};

const PRIORITY_COLORS: Record<string, string> = {
  CRITICAL: "#DC2626",
  HIGH: "#B45309",
  MEDIUM: "#0369A1",
  LOW: "#51606B",
};

function StatusChip({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? { bg: "#F6F8F8", text: "#51606B", Icon: Circle };
  return (
    <View
      className="flex-row items-center gap-1 rounded-full px-2.5 py-0.5"
      style={{ backgroundColor: meta.bg }}
    >
      <meta.Icon size={11} color={meta.text} strokeWidth={2} />
      <Text className="text-xs font-medium" style={{ color: meta.text }}>
        {status.replace("_", " ")}
      </Text>
    </View>
  );
}

function PriorityDot({ priority }: { priority: string }) {
  const color = PRIORITY_COLORS[priority] ?? PRIORITY_COLORS.LOW;
  return (
    <View
      className="h-2 w-2 rounded-full"
      style={{ backgroundColor: color }}
    />
  );
}

// ─── Complaint card ───────────────────────────────────────────────────────────

function ComplaintCard({ complaint }: { complaint: Complaint }) {
  const { t } = useTranslation();
  const isResolved = ["RESOLVED", "CLOSED"].includes(complaint.status);

  return (
    <View
      className={`border-b border-border px-4 py-4 ${
        isResolved ? "opacity-70" : ""
      }`}
    >
      <View className="flex-row items-start justify-between mb-1.5">
        <View className="flex-1 mr-3">
          <View className="flex-row items-center gap-2 mb-0.5">
            <PriorityDot priority={complaint.priority} />
            <Text className="text-xs text-muted-foreground">
              {complaint.complaint_number}
            </Text>
            {complaint.complaint_categories?.name ? (
              <Text className="text-xs text-muted-foreground">
                · {complaint.complaint_categories.name}
              </Text>
            ) : null}
          </View>
          <Text className="text-sm font-semibold text-foreground">
            {complaint.title}
          </Text>
          {complaint.description ? (
            <Text
              className="mt-0.5 text-xs leading-4 text-muted-foreground"
              numberOfLines={2}
            >
              {complaint.description}
            </Text>
          ) : null}
        </View>
        <StatusChip status={complaint.status} />
      </View>

      <View className="flex-row items-center gap-2 mt-1.5">
        <Text className="text-xs text-muted-foreground">
          {t("parent.complaints.raised")}: {fmtDate(complaint.created_at)}
        </Text>
        {complaint.resolved_at && (
          <Text className="text-xs text-muted-foreground">
            · {t("parent.complaints.resolved")}: {fmtDate(complaint.resolved_at)}
          </Text>
        )}
      </View>

      {complaint.resolution_summary ? (
        <View className="mt-2 rounded-lg border border-dashed border-success/30 bg-success/5 px-3 py-2">
          <Text className="text-xs text-muted-foreground">
            {t("parent.complaints.resolution")}: {complaint.resolution_summary}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

// ─── Summary bar ─────────────────────────────────────────────────────────────

function SummaryBar({ complaints }: { complaints: Complaint[] }) {
  const { t } = useTranslation();
  const open = complaints.filter((c) => ["OPEN", "IN_PROGRESS"].includes(c.status)).length;
  const resolved = complaints.filter((c) => c.status === "RESOLVED").length;

  if (complaints.length === 0) return null;

  return (
    <View className="mx-4 mb-4 flex-row gap-3">
      <View className="flex-1 rounded-xl border border-border bg-card p-3">
        <Text className="text-xs text-muted-foreground">{t("parent.complaints.openCount")}</Text>
        <Text className="text-xl font-bold" style={{ color: open > 0 ? "#B45309" : colors.primary }}>
          {open}
        </Text>
      </View>
      <View className="flex-1 rounded-xl border border-border bg-card p-3">
        <Text className="text-xs text-muted-foreground">{t("parent.complaints.resolvedCount")}</Text>
        <Text className="text-xl font-bold" style={{ color: "#15803D" }}>
          {resolved}
        </Text>
      </View>
    </View>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function ParentComplaintsScreen() {
  const { t } = useTranslation();
  const ctx = useContext(ParentChildContext);

  if (!ctx?.child) {
    return (
      <EmptyState
        title={t("parent.noChildren")}
        description={t("parent.noChildrenDesc")}
      />
    );
  }

  const { child } = ctx;

  if (!child.can_view_complaints) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-8">
        <Text className="text-center text-sm text-muted-foreground">
          {t("parent.complaints.noPermission")}
        </Text>
      </View>
    );
  }

  const q = useQuery({
    queryKey: ["parent-complaints", child.student_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("complaints")
        .select(
          "id, complaint_number, title, description, status, priority, created_at, resolved_at, resolution_summary, complaint_categories(name)",
        )
        .eq("student_id", child.student_id)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as unknown as Complaint[];
    },
  });

  if (q.isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const complaints = q.data ?? [];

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

      {complaints.length === 0 ? (
        <EmptyState
          title={t("parent.complaints.emptyTitle")}
          description={t("parent.complaints.emptyDesc")}
        />
      ) : (
        <>
          <SummaryBar complaints={complaints} />
          <View className="mx-4 mb-3">
            <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("parent.complaints.allComplaints")}
            </Text>
          </View>
          <View className="mx-4 rounded-2xl border border-border bg-card overflow-hidden">
            {complaints.map((c) => (
              <ComplaintCard key={c.id} complaint={c} />
            ))}
          </View>
        </>
      )}
    </ScrollView>
  );
}
