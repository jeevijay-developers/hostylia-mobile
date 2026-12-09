/**
 * Recent activity (web RecentActivityCard + useAdminRecentActivity): the
 * newest events across students, staff invites, allocations, payments,
 * invoices, complaints and notices of the active property, newest first.
 * Rows that have a mobile screen open it (student, complaint, notice); a
 * simulated payment carries a "Test" pill (icon + tone) as on web.
 */
import { FlaskConical, Hourglass } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { IconWell, ListRow, TonePill } from "@/design";
import type { Formatters } from "@/lib/format";

import { BriefPanel } from "@/features/staff/brief/components/BriefPanel";

import { ADMIN_ACTIVITY_VISUAL, type AdminActivityItem } from "../model";

function useDescribe(fmt: Formatters) {
  const { t } = useTranslation();
  return (item: AdminActivityItem): { title: string; detail: string } => {
    const title = t(`adminDashboard.activity.types.${item.kind}`);
    switch (item.kind) {
      case "student":
        return { title, detail: [item.primary, item.secondary ? `(${item.secondary})` : null].filter(Boolean).join(" ") };
      case "staff":
        return {
          title,
          detail: t(item.role === "WARDEN" ? "adminDashboard.activity.staffWarden" : "adminDashboard.activity.staffAccountant"),
        };
      case "allocation":
        return { title, detail: item.primary ?? t("adminDashboard.activity.allocationFallback") };
      case "payment":
        return {
          title,
          detail: item.secondary
            ? t("adminDashboard.activity.paymentFrom", { number: item.primary ?? "", amount: fmt.money(item.amountPaise), name: item.secondary })
            : t("adminDashboard.activity.payment", { number: item.primary ?? "", amount: fmt.money(item.amountPaise) }),
        };
      case "invoice":
        return { title, detail: [item.primary, item.secondary].filter(Boolean).join(" · ") };
      case "complaintCreated":
      case "complaintResolved":
        return { title, detail: [item.primary, item.secondary].filter(Boolean).join(" · ") };
      case "notice":
        return { title, detail: item.primary ?? "" };
    }
  };
}

export function RecentActivityCard({
  items,
  isLoading,
  isError,
  onRetry,
  onOpen,
  fmt,
  relative,
}: {
  items: readonly AdminActivityItem[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  /** Opens the row's screen; null when the kind has none on mobile. */
  onOpen: (item: AdminActivityItem) => (() => void) | undefined;
  fmt: Formatters;
  /** "5 min ago" style text for an instant. */
  relative: (iso: string) => string;
}) {
  const { t } = useTranslation();
  const describe = useDescribe(fmt);
  return (
    <BriefPanel
      title={t("adminDashboard.activity.title")}
      subtitle={t("adminDashboard.activity.subtitle")}
      isLoading={isLoading}
      isError={isError}
      errorTitle={t("adminDashboard.activity.error")}
      onRetry={onRetry}
      skeletonRows={3}
      empty={{ icon: Hourglass, tone: "neutral", title: t("adminDashboard.activity.empty") }}
    >
      {items.map((item) => {
        const visual = ADMIN_ACTIVITY_VISUAL[item.kind];
        const text = describe(item);
        const when = relative(item.at);
        const testLabel = t("adminDashboard.activity.test");
        const open = onOpen(item);
        return (
          <ListRow
            key={item.key}
            title={text.title}
            subtitle={text.detail || undefined}
            meta={when}
            leading={<IconWell icon={visual.icon} tone={visual.tone} size={36} shape="circle" />}
            trailing={item.isTest ? <TonePill tone="neutral" icon={FlaskConical} label={testLabel} /> : undefined}
            trailingAccessibilityLabel={item.isTest ? testLabel : undefined}
            onPress={open}
            hasChevron={!!open}
          />
        );
      })}
    </BriefPanel>
  );
}
