/**
 * "Needs your attention" (web AttentionCard): what is waiting on the admin in
 * the active property, each row deep-linking to where it is handled. Web has
 * three tiles (open complaints, KYC approvals, move-out notices); mobile
 * lists the whole Approvals hub (KYC, refunds, leave) separately because each
 * opens its own segment, and the counts come from the same queries as the
 * destination screens (one cache, the number you tap is the number you see).
 *
 * Each row: tone icon well + label + what it means, and a trailing pill with
 * the count (tone + icon), "All clear" (success + check) at zero, a skeleton
 * while loading, or "Retry" (danger + alert) when the count failed.
 */
import { CircleAlert, CircleCheck, Zap, type LucideIcon } from "lucide-react-native";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, IconWell, ListRow, ListSeparator, Skeleton, Text, TonePill } from "@/design";
import type { Formatters } from "@/lib/format";
import type { StatusTone } from "@/theme/status";

export interface AttentionItem {
  key: string;
  icon: LucideIcon;
  tone: StatusTone;
  label: string;
  description: string;
  count: number | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onPress: () => void;
  /** Spoken destination, e.g. "Opens the KYC queue". */
  hint: string;
}

export function AttentionCard({
  items,
  fmt,
  title,
  subtitle,
  allClear,
}: {
  items: readonly AttentionItem[];
  fmt: Formatters;
  /** Overrides for another portal (the accountant's "Refunds to follow up"); admin wording by default. */
  title?: string;
  subtitle?: string;
  allClear?: string;
}) {
  const { t } = useTranslation();
  const settled = items.every((i) => !i.isLoading && !i.isError);
  const waiting = items.reduce((s, i) => s + (i.count ?? 0), 0);

  return (
    <Card padded={false}>
      <View className="flex-row items-center gap-3 px-4 pb-1 pt-4">
        <IconWell icon={Zap} tone="brand" size={36} />
        <View className="min-w-0 flex-1">
          <Text variant="headline" accessibilityRole="header">
            {title ?? t("adminDashboard.attention.title")}
          </Text>
          <Text variant="footnote" color="muted">
            {settled && waiting === 0
              ? (allClear ?? t("adminDashboard.attention.allClear"))
              : (subtitle ?? t("adminDashboard.attention.subtitle"))}
          </Text>
        </View>
      </View>
      {items.map((item, index) => {
        let trailing;
        let trailingLabel: string;
        if (item.isLoading) {
          trailing = <Skeleton className="h-6 w-12 rounded-full" />;
          trailingLabel = t("common.loading");
        } else if (item.isError) {
          trailingLabel = t("adminDashboard.attention.retry");
          trailing = <TonePill tone="danger" icon={CircleAlert} label={trailingLabel} />;
        } else if ((item.count ?? 0) > 0) {
          trailingLabel = t("adminDashboard.attention.waiting", { count: item.count ?? 0, value: fmt.count(item.count ?? 0) });
          trailing = <TonePill tone={item.tone} icon={item.icon} label={fmt.count(item.count ?? 0)} accessibilityLabel={trailingLabel} />;
        } else {
          trailingLabel = t("adminDashboard.attention.clear");
          trailing = <TonePill tone="success" icon={CircleCheck} label={trailingLabel} />;
        }
        return (
          <Fragment key={item.key}>
            {index > 0 ? <ListSeparator isInset /> : null}
            <ListRow
              title={item.label}
              subtitle={item.description}
              leading={<IconWell icon={item.icon} tone={item.tone} size={40} shape="circle" />}
              trailing={trailing}
              trailingAccessibilityLabel={trailingLabel}
              onPress={item.isError ? item.onRetry : item.onPress}
              accessibilityHint={item.isError ? t("adminDashboard.attention.retryHint") : item.hint}
            />
          </Fragment>
        );
      })}
    </Card>
  );
}
