/**
 * Student Fees — invoices, Razorpay test checkout, receipt download/share.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  Chip,
  Spinner,
  Typography,
} from "heroui-native";
import { Download, IndianRupee } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import { RazorpayCheckoutModal } from "@/components/student/RazorpayCheckoutModal";
import { StudentScreenHeader } from "@/components/student/StudentScreenHeader";
import { StudentListScreenSkeleton } from "@/components/student/StudentSkeletons";
import { useAppToast } from "@/hooks/use-app-toast";
import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";
import {
  createStudentRazorpayOrder,
  downloadInvoiceReceipt,
  razorpayKeyId,
  type RazorpayOrder,
} from "@/lib/student-payments";
import {
  useStudentSelf,
  useStudentInvoices,
  useKycComplete,
  formatInr,
  formatDate,
  INVOICE_STATUS_LABEL,
} from "@/lib/student-queries";
import { useThemeColors } from "@/theme/use-theme-colors";

const STATUS_CHIP: Record<
  string,
  { color: "success" | "danger" | "accent" | "warning" | "default"; variant: "soft" | "secondary" }
> = {
  PAID: { color: "success", variant: "soft" },
  OVERDUE: { color: "danger", variant: "soft" },
  ISSUED: { color: "accent", variant: "soft" },
  PARTIALLY_PAID: { color: "warning", variant: "soft" },
  VOID: { color: "default", variant: "secondary" },
  DRAFT: { color: "default", variant: "secondary" },
};

function StatusBadge({ status }: { status: string }) {
  const tone = STATUS_CHIP[status] ?? { color: "default" as const, variant: "secondary" as const };
  return (
    <Chip size="sm" variant={tone.variant} color={tone.color}>
      <Chip.Label>{INVOICE_STATUS_LABEL[status] ?? status}</Chip.Label>
    </Chip>
  );
}

interface Invoice {
  id: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  status: string;
  total_paise: number;
  paid_paise?: number;
  balance_paise: number;
  currency?: string | null;
}

function InvoiceCard({
  inv,
  canPay,
  kycComplete,
  payingId,
  receiptId,
  onPay,
  onReceipt,
}: {
  inv: Invoice;
  canPay: boolean;
  kycComplete: boolean;
  payingId: string | null;
  receiptId: string | null;
  onPay: (invoice: Invoice) => void;
  onReceipt: (invoice: Invoice) => void;
}) {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const isPaid = inv.status === "PAID" || inv.balance_paise === 0;
  const canRequestPay =
    canPay &&
    kycComplete &&
    ["ISSUED", "PARTIALLY_PAID", "OVERDUE"].includes(inv.status) &&
    inv.balance_paise > 0;

  return (
    <Card className="mx-4 mb-3 overflow-hidden">
      <Card.Header className="flex-row items-center justify-between border-b border-border px-4 pb-2 pt-4">
        <View className="mr-2 flex-1">
          <Typography type="body-sm" weight="semibold">
            {inv.invoice_number}
          </Typography>
          <Typography type="body-xs" color="muted" className="mt-0.5">
            {t("student.feesDue", { date: formatDate(inv.due_date) })}
          </Typography>
        </View>
        <StatusBadge status={inv.status} />
      </Card.Header>
      <Card.Body className="flex-row gap-6 px-4 py-3">
        <View>
          <Typography type="body-xs" color="muted">
            {t("student.feesTotal")}
          </Typography>
          <Typography type="body-sm" weight="medium">
            {formatInr(inv.total_paise)}
          </Typography>
        </View>
        {!isPaid ? (
          <View>
            <Typography type="body-xs" color="muted">
              {t("student.feesBalance")}
            </Typography>
            <Typography type="body-sm" weight="semibold" className="text-danger">
              {formatInr(inv.balance_paise)}
            </Typography>
          </View>
        ) : (
          <View>
            <Typography type="body-xs" color="muted">
              {t("student.feesPaid")}
            </Typography>
            <Typography type="body-sm" weight="semibold" className="text-success">
              {formatInr(inv.paid_paise ?? inv.total_paise)}
            </Typography>
          </View>
        )}
      </Card.Body>
      <Card.Footer className="gap-2 border-t border-border px-4 py-3">
        {canRequestPay ? (
          <Button
            className="w-full"
            onPress={() => onPay(inv)}
            isDisabled={payingId === inv.id}
          >
            {payingId === inv.id ? <Spinner size="sm" /> : <IndianRupee size={16} color={colors.primaryForeground} />}
            <Button.Label>
              {payingId === inv.id ? t("student.feesPaying") : t("student.feesPayNow")}
            </Button.Label>
          </Button>
        ) : null}
        {isPaid ? (
          <Button
            variant="outline"
            className="w-full"
            onPress={() => onReceipt(inv)}
            isDisabled={receiptId === inv.id}
          >
            {receiptId === inv.id ? (
              <Spinner size="sm" />
            ) : (
              <Download size={16} color={colors.primary} strokeWidth={2} />
            )}
            <Button.Label>
              {receiptId === inv.id
                ? t("student.feesReceiptLoading")
                : t("student.feesDownloadReceipt")}
            </Button.Label>
          </Button>
        ) : null}
        {!kycComplete && canPay && inv.balance_paise > 0 ? (
          <Typography type="body-xs" color="muted">
            {t("student.feesKycGate")}
          </Typography>
        ) : null}
      </Card.Footer>
    </Card>
  );
}

export default function StudentFeesScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const { show } = useAppToast();
  const queryClient = useQueryClient();
  const tabBarInset = useStudentTabBarInset();
  const student = useStudentSelf();
  const studentId = student.data?.id ?? null;
  const invoices = useStudentInvoices(studentId);
  const { complete: kycComplete } = useKycComplete(studentId);

  const [checkoutOrder, setCheckoutOrder] = useState<RazorpayOrder | null>(null);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [payingId, setPayingId] = useState<string | null>(null);
  const [receiptId, setReceiptId] = useState<string | null>(null);

  const pay = useMutation({
    mutationFn: async (invoice: Invoice) => {
      setPayingId(invoice.id);
      return createStudentRazorpayOrder(invoice.id);
    },
    onSuccess: (order) => {
      setCheckoutOrder(order);
      setCheckoutOpen(true);
    },
    onError: (error) => {
      show({
        variant: "danger",
        label: t("student.feesPayFailed"),
        description:
          error instanceof Error ? error.message : t("common.errorGeneric"),
      });
    },
    onSettled: () => setPayingId(null),
  });

  const receipt = useMutation({
    mutationFn: async (invoice: Invoice) => {
      setReceiptId(invoice.id);
      return downloadInvoiceReceipt({
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoice_number,
        totalPaise: invoice.total_paise,
        studentName: student.data?.full_name,
      });
    },
    onSuccess: (mode) => {
      show({
        variant: "success",
        label: t("student.feesReceiptReady"),
        description:
          mode === "shared"
            ? t("student.feesReceiptShared")
            : t("student.feesReceiptOpened"),
      });
    },
    onError: (error) => {
      show({
        variant: "danger",
        label: t("student.feesReceiptFailed"),
        description:
          error instanceof Error ? error.message : t("common.errorGeneric"),
      });
    },
    onSettled: () => setReceiptId(null),
  });

  const outstanding = (invoices.data ?? []).filter(
    (i) => i.balance_paise > 0 && i.status !== "VOID",
  );
  const totalOutstanding = outstanding.reduce((sum, i) => sum + i.balance_paise, 0);

  if (student.isLoading || invoices.isLoading) {
    return <StudentListScreenSkeleton rows={3} />;
  }

  if (student.isError || invoices.isError) {
    return (
      <ScrollView className="flex-1 bg-background" contentContainerStyle={{ paddingBottom: tabBarInset }}>
        <StudentScreenHeader title={t("student.feesTitle")} subtitle={t("student.feesDesc")} />
        <Card className="mx-4">
          <Card.Body className="items-center gap-3 p-8">
            <Typography type="body-sm" color="muted">
              {t("common.errorGeneric")}
            </Typography>
            <Button
              size="sm"
              onPress={() => {
                void student.refetch();
                void invoices.refetch();
              }}
            >
              <Button.Label>{t("common.retry")}</Button.Label>
            </Button>
          </Card.Body>
        </Card>
      </ScrollView>
    );
  }

  const list = invoices.data ?? [];

  return (
    <>
      <ScrollView
        className="flex-1 bg-background"
        contentContainerStyle={{ paddingBottom: tabBarInset }}
        showsVerticalScrollIndicator={false}
      >
        <StudentScreenHeader
          title={t("student.feesTitle")}
          subtitle={t("student.feesDesc")}
        />

        {totalOutstanding > 0 ? (
          <Alert status="danger" className="mx-4 mb-4">
            <Alert.Indicator />
            <Alert.Content>
              <Alert.Description>{t("student.feesOutstanding")}</Alert.Description>
              <Alert.Title>{formatInr(totalOutstanding)}</Alert.Title>
            </Alert.Content>
          </Alert>
        ) : (
          <Card className="mx-4 mb-4 mt-5">
            <Card.Body className="p-4">
              <Typography type="body-sm" color="muted">
                {t("student.feesPaid")} — no outstanding dues.
              </Typography>
            </Card.Body>
          </Card>
        )}

        {list.length === 0 ? (
          <Card className="mx-4">
            <Card.Body className="items-center p-8">
              <Typography type="body-sm" color="muted">
                {t("student.feesEmpty")}
              </Typography>
            </Card.Body>
          </Card>
        ) : (
          list.map((inv) => (
            <InvoiceCard
              key={inv.id}
              inv={inv as Invoice}
              canPay
              kycComplete={kycComplete}
              payingId={payingId}
              receiptId={receiptId}
              onPay={(invoice) => pay.mutate(invoice)}
              onReceipt={(invoice) => receipt.mutate(invoice)}
            />
          ))
        )}

        <Typography type="body-xs" color="muted" className="mx-4 mt-4 text-center leading-4">
          {razorpayKeyId()
            ? t("student.feesPayNoteTest")
            : t("student.feesPayNote")}
        </Typography>
      </ScrollView>

      <RazorpayCheckoutModal
        visible={checkoutOpen}
        order={checkoutOrder}
        themeColor={colors.primary}
        description={t("student.feesCheckoutDesc")}
        prefill={{
          name: student.data?.full_name ?? undefined,
          email: student.data?.email ?? undefined,
          contact: student.data?.phone ?? undefined,
        }}
        onClose={() => {
          setCheckoutOpen(false);
          setCheckoutOrder(null);
        }}
        onCheckoutClosed={(result) => {
          setCheckoutOpen(false);
          setCheckoutOrder(null);
          void queryClient.invalidateQueries({ queryKey: ["student-invoices"] });
          if (result === "success") {
            show({
              variant: "success",
              label: t("student.feesPaySubmitted"),
              description: t("student.feesPaySubmittedDesc"),
            });
          } else if (result === "failed") {
            show({
              variant: "danger",
              label: t("student.feesPayFailed"),
              description: t("student.feesPayFailedDesc"),
            });
          }
        }}
      />
    </>
  );
}
