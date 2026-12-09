/**
 * Mobile equivalent of web `StaffModuleGuard` (RoleGuard.tsx): a staff module
 * opened without its permission key never mounts (so none of its queries
 * run). Web redirects to /403; a native tab or pushed screen cannot redirect
 * away from itself, so mobile shows a "no access" panel in place, with the
 * module's name and who can turn it on. The scope is resolved before the
 * tabs mount, so there is no loading state here.
 *
 * UX only: RLS (the can_manage_ / can_view_ checkers) remains the boundary.
 */
import { Building2, Lock } from "lucide-react-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";

import { EmptyState, ScreenView } from "@/design";
import { AdminFirstPropertyState, useAdminHasNoProperties } from "@/features/shell/AdminNoPropertyState";

import { canOpenStaffModule, type StaffModuleId } from "../modules";
import { useStaffScope } from "../staff-scope";

export function StaffNoAccess({ module }: { module: StaffModuleId }) {
  const { t } = useTranslation();
  return (
    <ScreenView>
      <EmptyState
        icon={Lock}
        tone="neutral"
        title={t("staff.guard.title", { module: t(`staff.moduleNames.${module}`) })}
        description={t("staff.guard.body")}
      />
    </ScreenView>
  );
}

/**
 * "No property assigned" (warden) / "pick a property" (admin) panel for full
 * screens. An admin whose tenant has no property yet gets "Add your first
 * property" with the web hand-off (the header switcher is disabled then).
 */
export function StaffNoProperty({ isCompact = false }: { isCompact?: boolean }) {
  const { t } = useTranslation();
  const scope = useStaffScope();
  const hasNoProperties = useAdminHasNoProperties();
  if (scope.kind === "admin" && hasNoProperties) {
    const first = <AdminFirstPropertyState isCompact={isCompact} />;
    return isCompact ? first : <ScreenView>{first}</ScreenView>;
  }
  const panel = (
    <EmptyState
      icon={Building2}
      tone="neutral"
      title={scope.kind === "admin" ? t("staff.noProperty.adminTitle") : t("staff.noProperty.title")}
      description={scope.kind === "admin" ? t("staff.noProperty.adminBody") : t("staff.noProperty.body")}
      isCompact={isCompact}
    />
  );
  return isCompact ? panel : <ScreenView>{panel}</ScreenView>;
}

export function StaffModuleGuard({ module, children }: { module: StaffModuleId; children: ReactNode }) {
  const scope = useStaffScope();
  if (!canOpenStaffModule(scope.permissions.can, module)) return <StaffNoAccess module={module} />;
  return <>{children}</>;
}
