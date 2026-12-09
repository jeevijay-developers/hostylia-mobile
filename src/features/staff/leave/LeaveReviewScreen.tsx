/**
 * Staff leave requests screen (warden Attendance stack → `leave`): the
 * property's Pending / Approved / Rejected requests with review. URL state:
 * `?status=` (list) and `?id=` (a LEAVE_REQUEST_* notification opens that
 * request once). Role-agnostic module: the route wrapper passes the scope;
 * the admin reviews the same list in Approvals → Leave.
 *
 * Opening needs attendance_view (the Attendance module guard, = the RLS read);
 * deciding needs attendance_edit (web canReviewLeave), admin always.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";

import { Banner, ScreenView } from "@/design";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import type { StaffModuleProps } from "../staff-scope";
import { LeaveReviewList } from "./LeaveReviewList";
import { canReviewLeave, parseLeaveStatus, type StaffLeaveStatus } from "./model";

export function LeaveReviewScreen({ role, tenantId, propertyId, permissions }: StaffModuleProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ status?: string; id?: string }>();
  const status = parseLeaveStatus(params.status);
  const canReview = canReviewLeave(role, permissions.can);
  const focusId = typeof params.id === "string" && params.id.length > 0 ? params.id : null;

  const onStatusChange = useCallback(
    (next: StaffLeaveStatus) => router.setParams({ status: next === "PENDING" ? undefined : next }),
    [router],
  );
  const onFocusHandled = useCallback(() => router.setParams({ id: undefined }), [router]);

  if (!propertyId) return <StaffNoProperty />;

  return (
    <ScreenView>
      <LeaveReviewList
        tenantId={tenantId}
        propertyId={propertyId}
        canReview={canReview}
        layout="list"
        status={status}
        onStatusChange={onStatusChange}
        focusRequestId={focusId}
        onFocusHandled={onFocusHandled}
        header={
          canReview ? undefined : (
            <Banner tone="info" description={t("staffLeave.noReviewPermission")} className="mx-4" />
          )
        }
      />
    </ScreenView>
  );
}
