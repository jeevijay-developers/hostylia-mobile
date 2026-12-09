/**
 * One Brief section (web BriefPanel): title + subtitle + "See all", then a
 * solid card holding exactly one of: skeleton rows, error + Retry (never a
 * misleading empty state), the all-clear empty state, or the rows.
 */
import { CircleAlert, type LucideIcon } from "lucide-react-native";
import { Children, Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, EmptyState, ListSeparator, SectionHeader, SkeletonListRow } from "@/design";
import type { StatusTone } from "@/theme/status";

export interface BriefPanelProps {
  title: string;
  subtitle?: string;
  /** Total behind the preview; shown in the header once loaded. */
  count?: number | null;
  onSeeAll?: () => void;
  seeAllA11y?: string;
  isLoading: boolean;
  isError: boolean;
  errorTitle: string;
  onRetry: () => void;
  empty: { icon: LucideIcon; tone?: StatusTone; title: string; description?: string };
  skeletonRows?: number;
  /** Preview rows; separators are inserted between them. */
  children?: ReactNode;
}

export function BriefPanel({
  title,
  subtitle,
  count,
  onSeeAll,
  seeAllA11y,
  isLoading,
  isError,
  errorTitle,
  onRetry,
  empty,
  skeletonRows = 2,
  children,
}: BriefPanelProps) {
  const { t } = useTranslation();
  const rows = Children.toArray(children);
  const showCount = !isLoading && !isError && typeof count === "number";
  const heading = showCount && count > 0 ? t("staff.brief.titleWithCount", { title, count }) : title;
  return (
    <View className="gap-3">
      <SectionHeader
        title={heading}
        subtitle={subtitle}
        actionLabel={onSeeAll && !isLoading && !isError ? t("warden.seeAll") : undefined}
        onAction={onSeeAll && !isLoading && !isError ? onSeeAll : undefined}
        actionAccessibilityLabel={seeAllA11y}
      />
      <Card padded={false}>
        {isLoading ? (
          <View accessible accessibilityLabel={t("common.loading")}>
            {Array.from({ length: skeletonRows }, (_, i) => (
              <SkeletonListRow key={i} />
            ))}
          </View>
        ) : isError ? (
          <EmptyState
            icon={CircleAlert}
            tone="danger"
            title={errorTitle}
            action={{ label: t("common.retry"), onPress: onRetry }}
            isCompact
          />
        ) : rows.length === 0 ? (
          <EmptyState
            icon={empty.icon}
            tone={empty.tone ?? "success"}
            title={empty.title}
            description={empty.description}
            isCompact
          />
        ) : (
          rows.map((row, i) => (
            <Fragment key={i}>
              {i > 0 ? <ListSeparator isInset /> : null}
              {row}
            </Fragment>
          ))
        )}
      </Card>
    </View>
  );
}
