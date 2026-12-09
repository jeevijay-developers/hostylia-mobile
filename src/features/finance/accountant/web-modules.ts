/**
 * Accountant modules that stay on the web (V1: the mobile Accountant portal
 * is read-only finance; V2-PLAN §4 gives it only Deposit ledger, Reports and
 * Fee plans). Web MORE_NAV.ACCOUNTANT lets a Hostel Admin grant an
 * Accountant operational modules (useAccountantNav().secondaryItems), each
 * the Warden page reused (and writable there): Attendance, Complaints, Gate,
 * Notices, Mess. A granted module is never invisible on the phone: it is a
 * "Continue on web" row in Profile & Settings, as a warden's web-only
 * modules are (`STAFF_WEB_MODULES`).
 *
 * Grants come from the web resolver (`accountantModuleGranted`), not from the
 * mobile `can()`, which is limited to read keys. UI only: web route guards and
 * RLS decide what the page shows.
 *
 * Since PRM1 (staff permission catalog, 20261209090100) an Accountant can never
 * hold these operational or student keys — the database rejects them — so these
 * lists resolve empty and nothing is shown. Kept so an older backend (before the
 * migration) still hands off whatever it granted.
 */
import {
  CalendarCheck,
  DoorOpen,
  Megaphone,
  MessageSquareWarning,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react-native";

import { accountantModuleGranted } from "@/features/auth/post-login";

export type AccountantWebModuleKey = "attendance" | "complaints" | "gate" | "notices" | "mess";

export interface AccountantWebModule {
  key: AccountantWebModuleKey;
  icon: LucideIcon;
  titleKey: string;
  subtitleKey: string;
  /** Web page (opened in the in-app browser). */
  path: string;
  /** Web module key (dashboard-nav.ts MORE_NAV.ACCOUNTANT `module`). */
  moduleKey: string;
}

/** Web MORE_NAV.ACCOUNTANT order (Attendance, Complaints, Gate, Notices, Mess). */
export const ACCOUNTANT_WEB_MODULES: readonly AccountantWebModule[] = [
  {
    key: "attendance",
    icon: CalendarCheck,
    titleKey: "accountantWeb.modules.attendance",
    subtitleKey: "accountantWeb.modules.attendanceSub",
    path: "/accountant/attendance",
    moduleKey: "attendance_view",
  },
  {
    key: "complaints",
    icon: MessageSquareWarning,
    titleKey: "accountantWeb.modules.complaints",
    subtitleKey: "accountantWeb.modules.complaintsSub",
    path: "/accountant/complaints",
    moduleKey: "complaints",
  },
  {
    key: "gate",
    icon: DoorOpen,
    titleKey: "accountantWeb.modules.gate",
    subtitleKey: "accountantWeb.modules.gateSub",
    path: "/accountant/gate",
    moduleKey: "gate_any",
  },
  {
    key: "notices",
    icon: Megaphone,
    titleKey: "accountantWeb.modules.notices",
    subtitleKey: "accountantWeb.modules.noticesSub",
    path: "/accountant/notices",
    moduleKey: "notices",
  },
  {
    key: "mess",
    icon: UtensilsCrossed,
    titleKey: "accountantWeb.modules.mess",
    subtitleKey: "accountantWeb.modules.messSub",
    path: "/accountant/mess",
    moduleKey: "mess_menus",
  },
];

/** The web-only modules this Accountant was granted (web useAccountantNav filter). */
export function visibleAccountantWebModules(bag: Record<string, boolean>): AccountantWebModule[] {
  return ACCOUNTANT_WEB_MODULES.filter((m) => accountantModuleGranted(bag, m.moduleKey));
}

/** The granted web module by key, or null (notification hand-offs). */
export function grantedAccountantWebModule(
  bag: Record<string, boolean>,
  key: AccountantWebModuleKey,
): AccountantWebModule | null {
  return visibleAccountantWebModules(bag).find((m) => m.key === key) ?? null;
}

/**
 * Web accountantCanOpenStudentProfile (students-access.ts): a student key
 * opens the full student workspace on web (/accountant/students/{id}); the
 * phone keeps its finance-only view (S3, V1) and hands off.
 */
export function accountantCanManageStudentsOnWeb(bag: Record<string, boolean>): boolean {
  return ["students_create", "students_edit", "students_delete"].some((k) => accountantModuleGranted(bag, k));
}
