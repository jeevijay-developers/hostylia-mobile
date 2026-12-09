/**
 * The accountant's finance detail routes, shared by every finance tab Stack
 * (each `app/accountant/(tabs)/<tab>/*.tsx` file is a one-line wrapper with
 * its tab), all read-only:
 *
 * - one invoice / one payment: the role-agnostic finance screens (PDFs are
 *   rendered on the device without the resident's contact details, S3);
 * - one refund: the role-agnostic refund screen with `canDecide={false}`.
 *   No approve / reject (maker-checker stays with the Hostel Admin);
 *   approved refunds are paid out on the web Refunds page. `?number=` (a
 *   REFUND_APPROVED / _REJECTED notification carries only the refund
 *   number) is resolved to the refund at this property first;
 * - one resident's finance view (students.ts, S3: finance fields only);
 * - the deposit ledger (`?studentId=` for one resident, else the picker).
 *
 * With nothing to go back to (a notification deep link), Back falls back to
 * the tab's root.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { Lock } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { EmptyState, Screen, SkeletonCard } from "@/design";
import { useFinance } from "@/features/finance/context";
import { RefundDetailScreen } from "@/features/finance/refunds/RefundDetailScreen";
import { DepositLedgerScreen } from "@/features/finance/screens/DepositLedgerScreen";
import { FinanceNoProperty } from "@/features/finance/screens/FinanceNoProperty";
import { InvoiceDetailScreen } from "@/features/finance/screens/InvoiceDetailScreen";
import { PaymentDetailScreen } from "@/features/finance/screens/PaymentDetailScreen";

import {
  ACCOUNTANT_FINANCE_WEB,
  accountantRefundDetailPath,
  accountantStudentDetailPath,
  accountantTabRoot,
  type AccountantFinanceTab,
} from "./AccountantFinanceProvider";
import { AccountantStudentScreen } from "./AccountantStudentScreen";
import { useRefundIdByNumber } from "./queries";

function useParam(name: "id" | "number" | "studentId" | "name"): string | null {
  const params = useLocalSearchParams<{ id?: string | string[]; number?: string | string[]; studentId?: string | string[]; name?: string | string[] }>();
  const value = params[name];
  const raw = Array.isArray(value) ? value[0] : value;
  return raw && raw.length > 0 ? raw : null;
}

/** A module the accountant's permission bag turns off (UX only; RLS would return nothing anyway). */
export function AccountantNoAccess() {
  const { t } = useTranslation();
  return (
    <Screen bottomInset="tabs">
      <EmptyState icon={Lock} title={t("accountantPortal.noAccess.title")} description={t("accountantPortal.noAccess.body")} />
    </Screen>
  );
}

export function AccountantInvoiceDetailRoute({ tab }: { tab: AccountantFinanceTab }) {
  const router = useRouter();
  const id = useParam("id");
  return <InvoiceDetailScreen invoiceId={id} onBackFallback={() => router.replace(accountantTabRoot(tab))} />;
}

export function AccountantPaymentDetailRoute({ tab }: { tab: AccountantFinanceTab }) {
  const router = useRouter();
  const id = useParam("id");
  return <PaymentDetailScreen paymentId={id} onBackFallback={() => router.replace(accountantTabRoot(tab))} />;
}

export function AccountantRefundDetailRoute({ tab }: { tab: AccountantFinanceTab }) {
  const router = useRouter();
  const { t } = useTranslation();
  const { scope, permissions } = useFinance();
  const id = useParam("id");
  const refundNumber = useParam("number");
  const byNumber = useRefundIdByNumber(scope, id ? null : refundNumber);

  if (!permissions.canViewRefunds) return <AccountantNoAccess />;
  if (!scope.propertyId) return <FinanceNoProperty />;
  if (!id && refundNumber && byNumber.isPending) {
    return (
      <Screen bottomInset="safe">
        <View accessible accessibilityLabel={t("common.loading")}>
          <SkeletonCard lines={4} />
        </View>
      </Screen>
    );
  }

  return (
    <RefundDetailScreen
      scope={scope}
      refundId={id ?? byNumber.data ?? null}
      canDecide={false}
      canSeeGuardianNames={permissions.canSeeStudentContact}
      webRefundsUrl={ACCOUNTANT_FINANCE_WEB.refunds}
      onOpenStudent={({ id: studentId, name }) =>
        router.push({ pathname: accountantStudentDetailPath(tab), params: { id: studentId, name } })
      }
      onOpenRefund={(refundId) => router.push({ pathname: accountantRefundDetailPath(tab), params: { id: refundId } })}
      onBackFallback={() => router.replace(accountantTabRoot(tab))}
    />
  );
}

/** One resident's finance view (`?id=&name=`). */
export function AccountantStudentDetailRoute({ tab }: { tab: AccountantFinanceTab }) {
  const router = useRouter();
  const id = useParam("id");
  const name = useParam("name");
  return (
    <AccountantStudentScreen
      key={id ?? "none"}
      studentId={id}
      fallbackName={name}
      onBackFallback={() => router.replace(accountantTabRoot(tab))}
    />
  );
}

/** The read-only deposit ledger (`?studentId=` for one resident, else the resident picker). */
export function AccountantDepositLedgerRoute() {
  const studentId = useParam("studentId");
  return <DepositLedgerScreen studentId={studentId} />;
}
