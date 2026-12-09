/**
 * Support pills and the ticket row (web SupportBadges + the "Your tickets"
 * table row, phone layout). Status, priority and category are always tone +
 * icon + text, never colour alone.
 */
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { IconWell, ListRow, TonePill, type PillSize } from "@/design";
import type { Formatters } from "@/lib/format";

import {
  supportCategoryKey,
  supportCategoryVisual,
  supportPriorityKey,
  supportPriorityVisual,
  supportStatusKey,
  supportStatusVisual,
  ticketReference,
  type SupportTicketRow,
} from "../model";

export function useSupportLabels() {
  const { t } = useTranslation();
  return {
    status: (s: string) => {
      const key = supportStatusKey(s);
      return key ? t(key) : s;
    },
    priority: (p: string) => {
      const key = supportPriorityKey(p);
      return key ? t(key) : p;
    },
    category: (c: string) => {
      const key = supportCategoryKey(c);
      return key ? t(key) : c;
    },
  };
}

export function SupportStatusPill({ status, size = "sm" }: { status: string; size?: PillSize }) {
  const labels = useSupportLabels();
  const v = supportStatusVisual(status);
  return <TonePill tone={v.tone} icon={v.icon} label={labels.status(status)} size={size} />;
}

export function SupportPriorityPill({ priority, size = "sm" }: { priority: string; size?: PillSize }) {
  const { t } = useTranslation();
  const labels = useSupportLabels();
  const v = supportPriorityVisual(priority);
  return (
    <TonePill
      tone={v.tone}
      icon={v.icon}
      label={labels.priority(priority)}
      size={size}
      accessibilityLabel={t("support.priorityA11y", { priority: labels.priority(priority) })}
    />
  );
}

export function SupportCategoryPill({ category, size = "sm" }: { category: string; size?: PillSize }) {
  const labels = useSupportLabels();
  const v = supportCategoryVisual(category);
  return <TonePill tone="neutral" icon={v.icon} label={labels.category(category)} size={size} />;
}

export function SupportTicketListRow({
  row,
  fmt,
  onPress,
}: {
  row: SupportTicketRow;
  fmt: Formatters;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const labels = useSupportLabels();
  const category = supportCategoryVisual(row.category);
  const ref = ticketReference(row.id);
  return (
    <ListRow
      leading={<IconWell icon={category.icon} tone={category.tone} size={36} />}
      title={row.subject}
      subtitle={`${ref} · ${labels.category(row.category)}`}
      meta={t("support.list.updated", { date: fmt.dateTime(row.updated_at) })}
      trailing={
        <View className="items-end gap-1">
          <SupportStatusPill status={row.status} />
          <SupportPriorityPill priority={row.priority} />
        </View>
      }
      trailingAccessibilityLabel={`${labels.status(row.status)}, ${t("support.priorityA11y", { priority: labels.priority(row.priority) })}`}
      accessibilityHint={t("support.list.openHint")}
      onPress={onPress}
    />
  );
}
