/**
 * Hostel Admin Approvals hub (V2-PLAN §4 tab 2, §7 Phase 4 item 2) for the
 * admin's active property (header pill): KYC · Refunds · Leave, the three
 * queues web's admin decides (KYC approvals card, Finance → P&L refund
 * approvals, leave review). Each segment label carries its pending count;
 * the tab badge is their total (`useApprovalCounts`, same keys).
 *
 * - KYC: the shared staff queue (`KycQueueList`, `fn_decide_kyc_document`):
 *   swipe right verifies at once (no money moves), left asks the reason.
 * - Refunds: `RefundQueueList` (Pending · History, paged), swipe opens the
 *   money confirm sheet (`fn_approve_refund`, reason 3–500, maker-checker:
 *   approve is hidden on your own request); tap pushes the refund detail.
 * - Leave: the shared staff leave review (`LeaveReviewList`,
 *   `review_leave_request`).
 *
 * Layout: like the Operations hub, a fixed segmented control above the
 * active queue (inline header), each queue its own FlashList with pull to
 * refresh. Queues mount on first visit and stay mounted, so switching keeps
 * scroll position and open sheets.
 *
 * URL state: `?segment=` plus the deep-link item: `?doc=` (KYC_SUBMITTED
 * `document_id`) opens that document's review, `?id=` (LEAVE_REQUEST_*
 * `leave_request_id`) that leave request. Refund notifications push the
 * refund detail directly (`refund-detail?id=`).
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { SegmentedControl, Text, type SegmentOption } from "@/design";
import { useApprovalCounts } from "@/features/approvals/queries";
import { useWorkspace } from "@/features/auth/use-workspace";
import type { RefundQueueView } from "@/features/finance/refunds/model";
import { RefundQueueList } from "@/features/finance/refunds/RefundQueueList";
import { StaffNoProperty } from "@/features/staff/components/StaffModuleGuard";
import { KycQueueList } from "@/features/staff/kyc/KycQueueList";
import { LeaveReviewList } from "@/features/staff/leave/LeaveReviewList";
import type { StaffLeaveStatus } from "@/features/staff/leave/model";
import { useStaffRealtime } from "@/features/staff/shared/live";
import { useStaffToday } from "@/features/staff/shared/today";
import { useStaffScope } from "@/features/staff/staff-scope";
import { adminStack } from "@/lib/routes";
import { WEB_APP_ORIGIN } from "@/lib/web-app";

export type ApprovalsSegment = "kyc" | "refunds" | "leave";
const SEGMENTS: readonly ApprovalsSegment[] = ["kyc", "refunds", "leave"];

/** Web page where approved refunds are processed / paid out (Finance → P&L). */
export const ADMIN_WEB_REFUNDS_URL = `${WEB_APP_ORIGIN}/admin/finance/pnl`;

export function parseApprovalsSegment(raw: string | string[] | undefined): ApprovalsSegment {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return SEGMENTS.find((s) => s === value) ?? "kyc";
}

function param(raw: string | string[] | undefined): string | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === "string" && value.length > 0 ? value : null;
}

function Subtitle({ children }: { children: string }) {
  return (
    <Text variant="footnote" color="muted" className="px-5">
      {children}
    </Text>
  );
}

export function ApprovalsHubScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ segment?: string | string[]; id?: string | string[]; doc?: string | string[] }>();
  const segment = parseApprovalsSegment(params.segment);
  const { tenantId, propertyId } = useStaffScope();
  const { userId } = useWorkspace();
  const day = useStaffToday(propertyId);
  const counts = useApprovalCounts(tenantId, propertyId);
  // The staff realtime channel (students, attendance, …) stays live while the queues are open.
  useStaffRealtime(propertyId);

  const [visited, setVisited] = useState<ReadonlySet<ApprovalsSegment>>(() => new Set([segment]));
  if (!visited.has(segment)) setVisited(new Set([...visited, segment]));
  const [leaveStatus, setLeaveStatus] = useState<StaffLeaveStatus>("PENDING");
  const [refundView, setRefundView] = useState<RefundQueueView>("pending");

  const leaveFocusId = segment === "leave" ? param(params.id) : null;
  const kycFocusId = segment === "kyc" ? param(params.doc) : null;
  const clearFocus = useCallback(() => router.setParams({ id: undefined, doc: undefined }), [router]);

  const label = (key: string, count: number) =>
    count > 0 ? t("approvals.segmentCount", { label: t(key), count }) : t(key);
  const options: ReadonlyArray<SegmentOption<ApprovalsSegment>> = [
    { value: "kyc", label: label("approvals.segments.kyc", counts.kyc) },
    { value: "refunds", label: label("approvals.segments.refunds", counts.refunds) },
    { value: "leave", label: label("approvals.segments.leave", counts.leave) },
  ];

  if (!propertyId) return <StaffNoProperty />;

  const renderSegment = (s: ApprovalsSegment): ReactNode => {
    switch (s) {
      case "kyc":
        return (
          <KycQueueList
            tenantId={tenantId}
            propertyId={propertyId}
            canReview
            layout="list"
            header={<Subtitle>{t("approvals.kyc.subtitle")}</Subtitle>}
            focusDocumentId={kycFocusId}
            onFocusHandled={clearFocus}
          />
        );
      case "refunds":
        return (
          <RefundQueueList
            scope={{ tenantId, propertyId }}
            canDecide
            userId={userId}
            view={refundView}
            onViewChange={setRefundView}
            timeZone={day.tz}
            webRefundsUrl={ADMIN_WEB_REFUNDS_URL}
            onOpen={(id) => router.push({ pathname: adminStack.refundDetail, params: { id } })}
            header={<Subtitle>{t("approvals.refunds.subtitle")}</Subtitle>}
          />
        );
      case "leave":
        return (
          <LeaveReviewList
            tenantId={tenantId}
            propertyId={propertyId}
            canReview
            layout="list"
            status={leaveStatus}
            onStatusChange={setLeaveStatus}
            focusRequestId={leaveFocusId}
            onFocusHandled={clearFocus}
            header={<Subtitle>{t("approvals.leave.subtitle")}</Subtitle>}
          />
        );
    }
  };

  return (
    <View className="flex-1 bg-background">
      <View className="border-b border-border bg-background px-4 pb-3 pt-2">
        <SegmentedControl<ApprovalsSegment>
          options={options}
          value={segment}
          onChange={(next) => router.setParams({ segment: next, id: undefined, doc: undefined })}
          accessibilityLabel={t("approvals.segmentsLabel")}
        />
      </View>
      <View className="flex-1">
        {SEGMENTS.filter((s) => visited.has(s)).map((s) => {
          const isActive = s === segment;
          return (
            <View
              key={s}
              className="absolute inset-0"
              style={{ display: isActive ? "flex" : "none" }}
              accessibilityElementsHidden={!isActive}
              importantForAccessibility={isActive ? "auto" : "no-hide-descendants"}
            >
              {renderSegment(s)}
            </View>
          );
        })}
      </View>
    </View>
  );
}
