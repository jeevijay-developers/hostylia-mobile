/**
 * The staff module registry: which permission opens each module (web
 * StaffModuleGuard on the warden routes) and the secondary modules shown in
 * the Brief "Quick access" and the Profile & Settings sheet (web
 * useWardenNav().secondaryItems), so the two never drift apart.
 *
 * Guards (web src/routes/_authenticated/warden.*.tsx):
 * | Module     | Key              | Note                                              |
 * |------------|------------------|---------------------------------------------------|
 * | brief      | –                | overview page, no module                          |
 * | students   | students_view    | web nav: no module key; the page refuses without students_view |
 * | attendance | attendance_view  |                                                   |
 * | complaints | complaints       |                                                   |
 * | gate       | gate_any         | synthetic: gate_passes_view or visitors_view       |
 * | mess       | mess_menus       |                                                   |
 * | notices    | notices          |                                                   |
 * | reports    | reports_view     |                                                   |
 * | activity   | –                | mobile page of the Brief's activity feed           |
 * | staff      | –                | Hostel Admin only (`roles`): no warden Staff section (owner 2026-12-09) |
 * | vacancy    | rooms_beds_view  | V13; web Rooms & Beds guard (hidden by default)   |
 * | messages   | –                | web Topbar MessagesPanel, wardens only (`roles`)  |
 * | property   | –                | Hostel Admin only (`roles`): property overview (web /admin/properties/{slug}) and the Properties list (web /admin/properties) |
 * | support    | –                | Hostel Admin only (`roles`): tickets with Hostylia (web /admin/support, RLS HOSTEL_ADMIN) |
 * | finance    | –                | Hostel Admin only (`roles`): Revenue & Collections and the deposit ledger in the Finance tab; a warden's Finance stays web-only |
 *
 * Secondary modules on web that stay web-only (V2-PLAN §9): Allocations
 * (allocations_create) and the warden Finance workspace (finance_any). They
 * are listed in `STAFF_WEB_MODULES` and shown as "Continue on web" rows to a
 * warden granted them (web useWardenNav().secondaryItems), so a granted
 * module is never invisible on the phone.
 * Admin permissions are all true, so every module is open for the admin.
 */
import {
  Activity,
  BarChart3,
  BedDouble,
  BedSingle,
  Building,
  Building2,
  CalendarRange,
  ChartColumn,
  DoorOpen,
  FileBadge,
  LifeBuoy,
  Megaphone,
  MessageSquareWarning,
  MessagesSquare,
  PiggyBank,
  UserCog,
  UtensilsCrossed,
  Wallet,
  type LucideIcon,
} from "lucide-react-native";

import type { StaffNavigator } from "./staff-navigator";
import type { StaffRole } from "./staff-scope";

export type StaffModuleId =
  | "brief"
  | "students"
  | "attendance"
  | "complaints"
  | "gate"
  | "mess"
  | "notices"
  | "reports"
  | "activity"
  | "staff"
  | "vacancy"
  | "messages"
  | "finance"
  | "property"
  | "support";

/** Permission key that opens a module; null = open to every staff member. */
export const STAFF_MODULE_PERMISSION: Readonly<Record<StaffModuleId, string | null>> = {
  brief: null,
  students: "students_view",
  attendance: "attendance_view",
  complaints: "complaints",
  gate: "gate_any",
  mess: "mess_menus",
  notices: "notices",
  reports: "reports_view",
  activity: null,
  staff: null,
  vacancy: "rooms_beds_view",
  messages: null,
  finance: null,
  property: null,
  support: null,
};

export function canOpenStaffModule(can: (key: string) => boolean, id: StaffModuleId): boolean {
  const key = STAFF_MODULE_PERMISSION[id];
  return key === null || can(key);
}

export interface StaffSecondaryModule {
  /** Unique row key (defaults to `id`; set when one module has several rows). */
  key?: string;
  /** The module whose permission key gates the row. */
  id: StaffModuleId;
  icon: LucideIcon;
  titleKey: string;
  subtitleKey: string;
  /** The navigator intent that opens it in the current shell. */
  open: (nav: StaffNavigator) => void;
  /** Roles that have the module at all (default: every staff role). */
  roles?: readonly StaffRole[];
}

/**
 * Secondary modules in V2-PLAN §4 order (Notices, Mess, Reports, Activity,
 * Staff, Vacancy, Messages), then the admin Property overview, Complaints for the Hostel Admin (a warden
 * has it as a tab; the admin's lives in the Operations hub), Leave requests (Attendance) and the
 * Students tab's KYC and Move-out views, the admin Finance shortcuts and
 * Support (last, as web's sidebar footer). Messages is warden-only, like the
 * web Topbar MessagesPanel (B8 never adds Hostel Admins as participants, and
 * messages are participant-only under RLS).
 */
export const STAFF_SECONDARY_MODULES: readonly StaffSecondaryModule[] = [
  {
    id: "notices",
    icon: Megaphone,
    titleKey: "staff.modules.notices",
    subtitleKey: "staff.modules.noticesSub",
    open: (nav) => nav.toNotices(),
  },
  {
    id: "mess",
    icon: UtensilsCrossed,
    titleKey: "staff.modules.mess",
    subtitleKey: "staff.modules.messSub",
    open: (nav) => nav.toMess(),
  },
  {
    id: "reports",
    icon: ChartColumn,
    titleKey: "staff.modules.reports",
    subtitleKey: "staff.modules.reportsSub",
    open: (nav) => nav.toReports(),
  },
  {
    id: "activity",
    icon: Activity,
    titleKey: "staff.modules.activity",
    subtitleKey: "staff.modules.activitySub",
    open: (nav) => nav.toActivity(),
  },
  {
    id: "staff",
    icon: UserCog,
    titleKey: "staff.modules.staff",
    subtitleKey: "staff.modules.staffSub",
    open: (nav) => nav.toStaffRoster(),
    roles: ["HOSTEL_ADMIN"],
  },
  {
    id: "vacancy",
    icon: BedDouble,
    titleKey: "staff.modules.vacancy",
    subtitleKey: "staff.modules.vacancySub",
    open: (nav) => nav.toVacancy(),
  },
  {
    id: "messages",
    icon: MessagesSquare,
    titleKey: "staff.modules.messages",
    subtitleKey: "staff.modules.messagesSub",
    open: (nav) => nav.toMessages(),
    roles: ["WARDEN"],
  },
  // Admin: every property of the tenant (web /admin/properties).
  {
    key: "properties",
    id: "property",
    icon: Building,
    titleKey: "adminProperties.module",
    subtitleKey: "adminProperties.moduleSub",
    open: (nav) => nav.toProperties(),
    roles: ["HOSTEL_ADMIN"],
  },
  // Admin: the property overview (beds, residents, trend, staff on duty).
  {
    id: "property",
    icon: Building2,
    titleKey: "staff.modules.property",
    subtitleKey: "staff.modules.propertySub",
    open: (nav) => nav.toPropertyOverview(),
    roles: ["HOSTEL_ADMIN"],
  },
  // Admin: the Operations hub's Complaints segment (triage, assign, edit).
  {
    key: "complaints",
    id: "complaints",
    icon: MessageSquareWarning,
    titleKey: "staff.modules.complaints",
    subtitleKey: "staff.modules.complaintsSub",
    open: (nav) => nav.toComplaints(),
    roles: ["HOSTEL_ADMIN"],
  },
  // Attendance stack (warden) / Approvals Leave segment (admin), gated like the Attendance tab.
  {
    key: "leave",
    id: "attendance",
    icon: CalendarRange,
    titleKey: "staffLeave.module",
    subtitleKey: "staffLeave.moduleSub",
    open: (nav) => nav.toLeaveReview(),
  },
  // Students tab views (warden) / Approvals KYC segment (admin), gated like the tab.
  {
    key: "kyc",
    id: "students",
    icon: FileBadge,
    titleKey: "staffStudents.modules.kyc",
    subtitleKey: "staffStudents.modules.kycSub",
    open: (nav) => nav.toKycQueue(),
  },
  {
    key: "moveouts",
    id: "students",
    icon: DoorOpen,
    titleKey: "staffStudents.modules.moveouts",
    subtitleKey: "staffStudents.modules.moveoutsSub",
    open: (nav) => nav.toStudentsView("moveouts"),
  },
  // Admin: Finance tab screens a tap away (the tab root lists them all too).
  {
    key: "revenue",
    id: "finance",
    icon: BarChart3,
    titleKey: "finance.sections.revenue",
    subtitleKey: "finance.sections.revenueSub",
    open: (nav) => nav.toFinance("revenue"),
    roles: ["HOSTEL_ADMIN"],
  },
  {
    key: "depositLedger",
    id: "finance",
    icon: PiggyBank,
    titleKey: "finance.sections.ledger",
    subtitleKey: "finance.sections.ledgerSub",
    open: (nav) => nav.toFinance("depositLedger"),
    roles: ["HOSTEL_ADMIN"],
  },
  // Admin: support tickets with the Hostylia team (V2-PLAN §4 Settings row, last).
  {
    id: "support",
    icon: LifeBuoy,
    titleKey: "staff.modules.support",
    subtitleKey: "staff.modules.supportSub",
    open: (nav) => nav.toSupport(),
    roles: ["HOSTEL_ADMIN"],
  },
];

/** The secondary modules this staff member (of `role`) may open. */
export function visibleSecondaryModules(can: (key: string) => boolean, role: StaffRole): StaffSecondaryModule[] {
  return STAFF_SECONDARY_MODULES.filter((m) => (!m.roles || m.roles.includes(role)) && canOpenStaffModule(can, m.id));
}

// ─── Web-only modules (V2-PLAN §9) ──────────────────────────────────────────

/**
 * The warden finance web row ("Collect payments", web /warden/invoices) needs
 * both keys of the optional Cash collection toggle (owner decision 2026-12-09,
 * off by default): "Collect" (payments_create) and "View dues" (invoices_view).
 * Under PRM1 these are the only finance keys a warden can hold; web's sidebar
 * shows the same single "Collect payments" entry. Recording also works natively
 * from the student profile (StudentDetailScreen "pay").
 */
export const WARDEN_FINANCE_ANY_KEYS = ["payments_create", "invoices_view"] as const;

export interface StaffWebModule {
  key: "allocations" | "finance";
  icon: LucideIcon;
  titleKey: string;
  subtitleKey: string;
  /** Web path for the warden area (opened in the in-app browser). */
  path: string;
  isVisible: (can: (key: string) => boolean) => boolean;
}

/**
 * Warden secondary modules that stay on web (web SIDEBAR_NAV.WARDEN order:
 * Allocations, Collect payments). Shown only when granted, as web does; the
 * Hostel Admin reaches them through "Continue on web" in Profile & Settings.
 */
export const STAFF_WEB_MODULES: readonly StaffWebModule[] = [
  {
    key: "allocations",
    icon: BedSingle,
    titleKey: "staff.webModules.allocations",
    subtitleKey: "staff.webModules.allocationsSub",
    path: "/warden/allocations",
    isVisible: (can) => can("allocations_create"),
  },
  {
    key: "finance",
    icon: Wallet,
    titleKey: "staff.webModules.finance",
    subtitleKey: "staff.webModules.financeSub",
    path: "/warden/invoices",
    isVisible: (can) => WARDEN_FINANCE_ANY_KEYS.every((k) => can(k)),
  },
];

/** The web-only modules this staff member was granted (wardens only). */
export function visibleWebModules(can: (key: string) => boolean, role: StaffRole): StaffWebModule[] {
  if (role !== "WARDEN") return [];
  return STAFF_WEB_MODULES.filter((m) => m.isVisible(can));
}
