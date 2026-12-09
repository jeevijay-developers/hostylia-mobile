/**
 * No property in scope: finance reads are always scoped to one property.
 * Hostel Admin: with no property at all (new tenant, switcher disabled) the
 * "Add your first property" web hand-off; otherwise pick one with the header
 * switcher. Accountant: none is assigned yet (web AccountantNoPropertyCard: a
 * friendly card, never an error).
 */
import { Building2 } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EmptyState, Screen } from "@/design";
import { AdminFirstPropertyState, useAdminHasNoProperties } from "@/features/shell/AdminNoPropertyState";

import { useFinance } from "../context";

export function FinanceNoProperty() {
  const { t } = useTranslation();
  const { noProperty } = useFinance();
  const isUnassigned = noProperty === "unassigned";
  const hasNoProperties = useAdminHasNoProperties();
  if (!isUnassigned && hasNoProperties) {
    return (
      <Screen bottomInset="tabs">
        <AdminFirstPropertyState />
      </Screen>
    );
  }
  return (
    <Screen bottomInset="tabs">
      <EmptyState
        icon={Building2}
        title={isUnassigned ? t("accountantPortal.noProperty.title") : t("finance.noProperty")}
        description={isUnassigned ? t("accountantPortal.noProperty.body") : t("finance.noPropertyBody")}
      />
    </Screen>
  );
}
