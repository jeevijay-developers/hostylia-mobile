import type { AppRole } from "@/lib/user-role";
import { studentTab } from "@/lib/routes";

/**
 * Post-login destinations — parity with web RoleRedirect for mobile roles.
 * Web: /student/home, /parent/overview, /warden/daily-brief
 */
export type MobileHref =
  | typeof studentTab.home
  | "/(parent)"
  | "/(warden)"
  | "/login"
  | "/unsupported-role";

export function destinationForRole(role: AppRole): MobileHref {
  switch (role) {
    case "STUDENT":
      return studentTab.home;
    case "PARENT":
      return "/(parent)";
    case "WARDEN":
      return "/(warden)";
    case "SUPER_ADMIN":
    case "HOSTEL_ADMIN":
    case "ACCOUNTANT":
      return "/unsupported-role";
    default:
      return "/login";
  }
}
