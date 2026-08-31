import type { AppRole } from "@/lib/user-role";
import { studentTab, wardenTab } from "@/lib/routes";

/**
 * Post-login destinations — parity with web RoleRedirect for mobile roles.
 * Web: /student/home, /parent/overview, /warden/daily-brief
 */
export type MobileHref =
  | typeof studentTab.home
  | typeof wardenTab.brief
  | "/(parent)"
  | "/login"
  | "/unsupported-role";

export function destinationForRole(role: AppRole): MobileHref {
  switch (role) {
    case "STUDENT":
      return studentTab.home;
    case "PARENT":
      return "/(parent)";
    case "WARDEN":
      return wardenTab.brief;
    case "SUPER_ADMIN":
    case "HOSTEL_ADMIN":
    case "ACCOUNTANT":
      return "/unsupported-role";
    default:
      return "/login";
  }
}
