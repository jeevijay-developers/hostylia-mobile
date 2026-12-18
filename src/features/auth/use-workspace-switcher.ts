/**
 * V15 workspace switcher logic, shared by the grouped-list `WorkspaceSwitcher`
 * (Profile & Settings sheet, agreement gate, web hand-off) and the student
 * Profile hub's glass section. One entry per (role, hostel) the user holds,
 * with its spoken label; `select` runs `switchWorkspace` (permissions
 * re-resolved, cache cleared, the new role's shell mounted fresh) and keeps
 * every row disabled until it settles.
 */
import {
  Building2,
  GraduationCap,
  IndianRupee,
  MonitorSmartphone,
  ShieldCheck,
  UsersRound,
  type LucideIcon,
} from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { haptics } from "@/design/haptics";

import type { Workspace, WorkspaceRole } from "./post-login";
import { useWorkspace } from "./use-workspace";

export const WORKSPACE_ROLE_ICON: Readonly<Record<WorkspaceRole, LucideIcon>> = {
  SUPER_ADMIN: MonitorSmartphone,
  HOSTEL_ADMIN: Building2,
  ACCOUNTANT: IndianRupee,
  WARDEN: ShieldCheck,
  STUDENT: GraduationCap,
  PARENT: UsersRound,
};

function workspaceDetail(ws: Workspace): string {
  return [ws.studentName && ws.role === "PARENT" ? ws.studentName : null, ws.propertyName, ws.tenantName]
    .filter((v): v is string => Boolean(v))
    .join(" · ");
}

export interface WorkspaceOption {
  key: string;
  role: WorkspaceRole;
  roleLabel: string;
  /** "Child · Property · Tenant" (may be empty). */
  detail: string;
  isActive: boolean;
  isSwitching: boolean;
  accessibilityLabel: string;
}

export function useWorkspaceSwitcher(): {
  /** False with a single role and tenant: render nothing. */
  canSwitch: boolean;
  options: WorkspaceOption[];
  /** A switch is in flight: every row stays disabled. */
  isBusy: boolean;
  select: (key: string) => void;
} {
  const { t } = useTranslation();
  const ws = useWorkspace();
  const [switching, setSwitching] = useState<string | null>(null);

  const options = ws.workspaces.map((item): WorkspaceOption => {
    const isActive = item.key === ws.workspace?.key;
    const roleLabel = t(`auth.workspace.role.${item.role}`);
    const detail = workspaceDetail(item);
    const name = [roleLabel, detail].filter(Boolean).join(", ");
    return {
      key: item.key,
      role: item.role,
      roleLabel,
      detail,
      isActive,
      isSwitching: switching === item.key,
      accessibilityLabel: isActive ? t("account.workspaceActive", { name }) : name,
    };
  });

  return {
    canSwitch: ws.canSwitch,
    options,
    isBusy: switching !== null,
    select: (key) => {
      haptics.selection();
      setSwitching(key);
      void ws.switchWorkspace(key).finally(() => setSwitching(null));
    },
  };
}
