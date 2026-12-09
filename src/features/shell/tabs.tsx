/**
 * NativeTabs styling and badges for the role shells (V2-PLAN §4, §5 "Shell").
 *
 * - iOS: the system Liquid Glass tab bar (iOS 26) or the standard bar; only
 *   the selected tint and badge colour are set, so the glass keeps its
 *   vibrancy. The bar minimises on scroll down (iOS 26+).
 * - Android: the Material 3 navigation bar tinted with the brand tokens
 *   (bar surface, active indicator, ripple, icon/label colours), labels always
 *   shown. Android caps the bar at 5 items, which every role respects.
 *
 * Colours come from the resolved theme (`useNavColors`), never hex.
 * Checked against expo-router/build/native-tabs/types.d.ts (NativeTabsProps).
 */
import type { NativeTabsProps } from "expo-router/unstable-native-tabs";
import { useMemo } from "react";
import { Platform } from "react-native";

import { useBriefPendingComplaints, useBriefPendingPasses } from "@/features/staff/brief/queries";
import { useKycPendingCount } from "@/features/staff/kyc/queries";
import { useLeavePendingCount } from "@/features/staff/leave/queries";
import { useWorkspace } from "@/features/auth/use-workspace";
import { useStaffUnreadChatCount } from "@/features/staff/messages/queries";
import { canOpenStaffModule } from "@/features/staff/modules";
import { useStaffScope } from "@/features/staff/staff-scope";
import { useStudentSelf } from "@/lib/student-queries";
import { useMyComplaints } from "@/features/complaints/queries";
import { useStudentInvoices } from "@/features/fees/queries";
import { useNavColors } from "@/theme/use-theme-colors";

type TabsStyleProps = Pick<
  NativeTabsProps,
  | "tintColor"
  | "iconColor"
  | "labelStyle"
  | "backgroundColor"
  | "badgeBackgroundColor"
  | "badgeTextColor"
  | "indicatorColor"
  | "rippleColor"
  | "labelVisibilityMode"
  | "minimizeBehavior"
>;

export function useNativeTabsStyle(): TabsStyleProps {
  const nav = useNavColors();
  return useMemo<TabsStyleProps>(() => {
    if (Platform.OS === "ios") {
      return {
        tintColor: nav.tint,
        // White system text on iOS: a fill that stays AA in dark mode too.
        badgeBackgroundColor: nav.iosBadgeBackground,
        minimizeBehavior: "onScrollDown",
      };
    }
    return {
      tintColor: nav.tint,
      iconColor: { default: nav.inactiveTint, selected: nav.tint },
      labelStyle: { default: { color: nav.inactiveTint }, selected: { color: nav.tint } },
      backgroundColor: nav.barBackground,
      indicatorColor: nav.indicator,
      rippleColor: nav.ripple,
      badgeBackgroundColor: nav.badgeBackground,
      badgeTextColor: nav.badgeText,
      labelVisibilityMode: "labeled",
    };
  }, [nav]);
}

/** Badge text for a count: hidden at 0, capped at "99+". */
export function badgeText(count: number): string | undefined {
  if (count <= 0) return undefined;
  return count > 99 ? "99+" : String(count);
}

/**
 * Warden tab badges from the Brief's server-side counts (same query keys, so
 * no extra reads once the Brief is open): pending complaints, gate passes
 * only a warden can move (PENDING_WARDEN), and KYC documents to review
 * (Students tab, one head count). A badge's read runs only when the
 * module is open for this warden (web StaffModuleGuard keys). Brief carries
 * the unread parent-chat total (Messages is reached from the Brief). The tabs
 * layout's StaffLiveScope keeps them live from every tab.
 */
export function useWardenTabBadges(): {
  brief?: string;
  students?: string;
  attendance?: string;
  complaints?: string;
  gate?: string;
} {
  const scope = useStaffScope();
  const { userId } = useWorkspace();
  // Brief: unread parent-chat messages (its Quick access opens Messages; web Topbar badge).
  const chatsQ = useStaffUnreadChatCount({ tenantId: scope.tenantId, propertyId: scope.propertyId, userId }, true);
  const can = scope.permissions.can;
  const base = { tenantId: scope.tenantId, propertyId: scope.propertyId };
  const complaintsQ = useBriefPendingComplaints({ ...base, enabled: canOpenStaffModule(can, "complaints") });
  const passesQ = useBriefPendingPasses({ ...base, enabled: can("gate_passes_view") });
  // Students: KYC documents waiting for review (the tab's KYC view; same key as its segment count).
  const kycQ = useKycPendingCount(scope.tenantId, scope.propertyId, canOpenStaffModule(can, "students"));
  // Attendance: leave requests waiting for a decision (only for a warden who may decide them).
  const leaveQ = useLeavePendingCount(
    scope.tenantId,
    scope.propertyId,
    canOpenStaffModule(can, "attendance") && can("attendance_edit"),
  );
  return {
    brief: badgeText(chatsQ.data ?? 0),
    students: badgeText(kycQ.data ?? 0),
    attendance: badgeText(leaveQ.data ?? 0),
    complaints: badgeText(complaintsQ.data?.total ?? 0),
    gate: badgeText(passesQ.data?.waiting ?? 0),
  };
}

/**
 * Student tab badges from queries Home already runs: invoices with a balance
 * due, and complaints waiting for the student's reply.
 */
export function useStudentTabBadges(): { fees?: string; complaints?: string } {
  const student = useStudentSelf();
  const studentId = student.data?.id ?? null;
  const invoices = useStudentInvoices(studentId);
  const complaints = useMyComplaints(studentId);

  const due = (invoices.data ?? []).filter((i) => i.balance_paise > 0 && i.status !== "VOID").length;
  const waiting = (complaints.data ?? []).filter((c) => c.status === "WAITING_FOR_STUDENT").length;
  return { fees: badgeText(due), complaints: badgeText(waiting) };
}
