/**
 * Accountant Refunds tab (`/accountant/refunds?view=`, web
 * /accountant/refunds RefundHistoryPanel, read-only on the phone).
 *
 * - Pending (waiting for a Hostel Admin) · History, paged in the database
 *   (`RefundQueueList`, 20 per page, exact count) with pull to refresh.
 * - `canDecide={false}`: no swipe, no confirm sheet. Maker-checker stays with
 *   the Hostel Admin (fn_approve_refund, initiator ≠ approver); the accountant
 *   follows the request through its timeline in the refund detail.
 * - Raising a refund and processing an approved payout stay on the web
 *   (V2-PLAN §9): History carries the "Continue on web" hand-off.
 * - `?view=history` (REFUND_APPROVED / REFUND_REJECTED notifications carry
 *   only the refund number) opens the History list.
 */
import { useRouter } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import { Text } from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { useFinance } from "@/features/finance/context";
import type { RefundQueueView } from "@/features/finance/refunds/model";
import { RefundQueueList } from "@/features/finance/refunds/RefundQueueList";
import { FinanceNoProperty } from "@/features/finance/screens/FinanceNoProperty";
import { useStaffToday } from "@/features/staff/shared/today";

import { ACCOUNTANT_FINANCE_WEB, accountantRefundDetailPath } from "./AccountantFinanceProvider";
import { AccountantNoAccess } from "./AccountantFinanceRoutes";

export function parseRefundQueueView(raw: string | string[] | undefined): RefundQueueView {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "history" ? "history" : "pending";
}

export function AccountantRefundsScreen({ initialView }: { initialView: RefundQueueView }) {
  const { scope, permissions } = useFinance();
  if (!permissions.canViewRefunds) return <AccountantNoAccess />;
  if (!scope.propertyId) return <FinanceNoProperty />;
  return <RefundsQueue key={`${scope.propertyId}:${initialView}`} propertyId={scope.propertyId} initialView={initialView} />;
}

function RefundsQueue({ propertyId, initialView }: { propertyId: string; initialView: RefundQueueView }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { scope } = useFinance();
  const { userId } = useWorkspace();
  const day = useStaffToday(propertyId);
  const [view, setView] = useState<RefundQueueView>(initialView);

  return (
    <RefundQueueList
      scope={scope}
      canDecide={false}
      userId={userId}
      view={view}
      onViewChange={setView}
      timeZone={day.tz}
      webRefundsUrl={ACCOUNTANT_FINANCE_WEB.refunds}
      onOpen={(id) => router.push({ pathname: accountantRefundDetailPath("refunds"), params: { id } })}
      header={
        <Text variant="footnote" color="muted" className="px-5">
          {t("accountantPortal.refunds.subtitle")}
        </Text>
      }
    />
  );
}
