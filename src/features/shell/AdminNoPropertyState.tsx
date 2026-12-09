/**
 * The Hostel Admin with no property at all (a new tenant). `active` is null
 * only when the property list is empty (admin-property.tsx falls back to the
 * workspace property, then the first one), and then the header switcher is
 * disabled, so "pick one from the header" would be a dead end. Every admin tab
 * shows web's "Add your first property" with a "Continue on web" hand-off to
 * /admin/properties instead (property setup stays on web, V2-PLAN §9).
 */
import * as WebBrowser from "expo-web-browser";
import { Building2 } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EmptyState, useNotify } from "@/design";
import { WEB_APP_ORIGIN } from "@/lib/web-app";

import { useAdminPropertyOptional } from "./admin-property";

export const ADMIN_PROPERTIES_WEB_URL = `${WEB_APP_ORIGIN}/admin/properties`;

/** True inside the Hostel Admin shell when the tenant has no readable property. */
export function useAdminHasNoProperties(): boolean {
  const admin = useAdminPropertyOptional();
  return admin !== null && admin.properties.length === 0;
}

export function AdminFirstPropertyState({ isCompact = false }: { isCompact?: boolean }) {
  const { t } = useTranslation();
  const notify = useNotify();
  return (
    <EmptyState
      icon={Building2}
      tone="brand"
      title={t("adminDashboard.noProperty.title")}
      description={t("adminDashboard.noProperty.body")}
      isCompact={isCompact}
      action={{
        label: t("shell.continueOnWeb"),
        onPress: () => {
          void WebBrowser.openBrowserAsync(ADMIN_PROPERTIES_WEB_URL).catch(() => notify.error(t("adminDashboard.webFailed")));
        },
      }}
    />
  );
}
