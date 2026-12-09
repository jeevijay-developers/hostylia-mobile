/**
 * A failed read: danger EmptyState with localized copy and Retry (QA UX-1).
 *
 * Raw PostgREST / Postgres / network messages ("permission denied for table
 * …", "TypeError: Network request failed", "scope is required") are English
 * internals: they go to Sentry, never onto the screen. The description is
 * `common.offline` for a connectivity failure, otherwise `bodyKey`.
 */
import { CircleAlert, type LucideIcon } from "lucide-react-native";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";

import { EmptyState } from "@/design";
import { isNetworkError, userErrorKey } from "@/lib/errors";
import { captureError } from "@/lib/sentry";

export function LoadErrorState({
  error,
  title,
  onRetry,
  where,
  bodyKey = "common.loadErrorBody",
  icon = CircleAlert,
  isCompact = true,
}: {
  error: unknown;
  title: string;
  onRetry: () => void;
  /** Sentry context: the screen / section the failure came from. */
  where: string;
  /** en.json key for a non-network failure. */
  bodyKey?: string;
  icon?: LucideIcon;
  isCompact?: boolean;
}) {
  const { t } = useTranslation();
  useEffect(() => {
    if (error && !isNetworkError(error)) captureError(error, { where });
  }, [error, where]);
  return (
    <EmptyState
      icon={icon}
      tone="danger"
      title={title}
      description={t(userErrorKey(error, bodyKey))}
      action={{ label: t("common.retry"), onPress: onRetry }}
      isCompact={isCompact}
    />
  );
}
