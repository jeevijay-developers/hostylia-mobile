/**
 * Hostel Admin triage (V3 "complaint triage"): the three queues an admin
 * clears first, each with its live count, tapping one applies that view to
 * the list below:
 * - Unassigned: open complaints nobody owns yet (assign a warden);
 * - SLA overdue: open complaints past their SLA (same rule as the SLA KPI);
 * - Urgent & high: open urgent / high priority complaints.
 * The selected queue is marked (check + "Showing"); tapping it again clears it.
 * A failed count shows "—" with a retry, never a made-up 0.
 */
import { Check, Flame, Siren, UserX, type LucideIcon } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, IconWell, ListRow, ListSeparator, Text, TonePill } from "@/design";
import type { Formatters } from "@/lib/format";
import type { StatusTone } from "@/theme/status";

import type { ComplaintFilters } from "../model";
import type { TriageCounts } from "../queries";

export type TriageQueue = "UNASSIGNED" | "OVERDUE" | "URGENT";

export function activeTriageQueue(f: ComplaintFilters): TriageQueue | null {
  if (f.triage !== "NONE") return f.triage;
  if (f.scope === "URGENT") return "URGENT";
  return null;
}

/** The list filters for one queue (status chip back to All; other filters kept). */
export function filtersForQueue(f: ComplaintFilters, queue: TriageQueue | null): ComplaintFilters {
  if (queue === null) return { ...f, triage: "NONE", scope: "ALL", status: "ALL" };
  if (queue === "URGENT") return { ...f, triage: "NONE", scope: "URGENT", status: "ALL", sort: "priority-desc" };
  return { ...f, triage: queue, scope: "ALL", status: "ALL", sort: queue === "OVERDUE" ? "sla-asc" : f.sort };
}

const QUEUES: ReadonlyArray<{ key: TriageQueue; icon: LucideIcon; tone: StatusTone; countKey: keyof TriageCounts }> = [
  { key: "UNASSIGNED", icon: UserX, tone: "warning", countKey: "unassigned" },
  { key: "OVERDUE", icon: Siren, tone: "danger", countKey: "overdue" },
  { key: "URGENT", icon: Flame, tone: "warning", countKey: "urgent" },
];

export function ComplaintTriageCard({
  counts,
  isLoading,
  isError,
  onRetry,
  active,
  onSelect,
  fmt,
}: {
  counts: TriageCounts | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  active: TriageQueue | null;
  onSelect: (queue: TriageQueue | null) => void;
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  return (
    <Card padded={false}>
      <View className="flex-row items-center justify-between px-4 pb-1 pt-4">
        <Text variant="headline" accessibilityRole="header">
          {t("staffComplaints.triage.title")}
        </Text>
        {isError ? (
          <Text variant="footnote" color="muted">
            {t("staffComplaints.kpi.retry")}
          </Text>
        ) : null}
      </View>
      {QUEUES.map((q, i) => {
        const n = counts?.[q.countKey];
        const isActive = active === q.key;
        const value = isError ? "—" : n === undefined ? (isLoading ? "…" : "—") : fmt.count(n);
        const isClear = n === 0 && !isError;
        const label = t(`staffComplaints.triage.${q.key}`);
        return (
          <View key={q.key}>
            {i > 0 ? <ListSeparator isInset /> : null}
            <ListRow
              leading={<IconWell icon={isActive ? Check : q.icon} tone={isActive ? "success" : isClear ? "neutral" : q.tone} size={36} />}
              title={label}
              subtitle={isActive ? t("staffComplaints.triage.showing") : t(`staffComplaints.triage.sub.${q.key}`)}
              trailing={
                <TonePill
                  tone={isError ? "neutral" : isClear ? "success" : q.tone}
                  label={value}
                  size="sm"
                />
              }
              trailingAccessibilityLabel={
                isError ? t("staffComplaints.kpi.retry") : t("staffComplaints.triage.countA11y", { count: n ?? 0 })
              }
              hasChevron={!isActive}
              accessibilityHint={
                isError
                  ? t("staffComplaints.kpi.retryHint")
                  : isActive
                    ? t("staffComplaints.triage.clearHint")
                    : t("staffComplaints.triage.hint")
              }
              onPress={() => {
                if (isError) {
                  onRetry();
                  return;
                }
                onSelect(isActive ? null : q.key);
              }}
            />
          </View>
        );
      })}
    </Card>
  );
}
