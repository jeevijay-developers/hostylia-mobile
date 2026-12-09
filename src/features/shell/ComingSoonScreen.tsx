/**
 * Polished placeholder for a tab whose screen lands in a later phase
 * (Admin Approvals/Finance details, the Accountant portal, Parent Chat
 * without a conversation). A scroll root (so the iOS large title collapses),
 * an icon well, what will live here, and optionally "Continue on web" for
 * what the web app already does. Extra content (e.g. an existing module that
 * already works) goes in `children`, above the note.
 */
import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { Card, EmptyState, Screen } from "@/design";
import { useOpenWebPage } from "@/hooks/use-open-web-page";
import type { StatusTone } from "@/theme/status";
import { WEB_APP_ORIGIN } from "@/lib/web-app";

export function ComingSoonScreen({
  icon,
  title,
  description,
  tone = "brand",
  webPath,
  children,
}: {
  icon: LucideIcon;
  /** Already translated. */
  title: string;
  /** Already translated: what this screen will hold. */
  description: string;
  tone?: StatusTone;
  /** Web app path to hand off to (e.g. "/admin/finance"); omit for no button. */
  webPath?: string;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const openWebPage = useOpenWebPage();
  return (
    <Screen>
      {children}
      <Card padded={false}>
        <EmptyState
          isCompact
          icon={icon}
          tone={tone}
          title={title}
          description={description}
          action={
            webPath
              ? {
                  label: t("shell.continueOnWeb"),
                  onPress: () => openWebPage(`${WEB_APP_ORIGIN}${webPath}`),
                }
              : undefined
          }
        />
      </Card>
    </Screen>
  );
}
