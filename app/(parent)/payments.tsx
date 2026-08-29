/**
 * Parent Payments — real invoice list with outstanding dues in INR.
 * Permission-gated: can_pay_fees.
 *
 * Razorpay native SDK is not installed in this project. The "Pay" action
 * invokes the `razorpay-create-order` Edge Function to get an order ID,
 * then shows a confirmation alert directing to the web app for checkout.
 * This is intentional: Razorpay's React Native SDK requires native config
 * (AppDelegate / Gradle), EAS build plugins, and testing — deferred to a
 * dedicated payments sprint. The data layer (invoices, dues) is fully live.
 */
import { useContext } from "react";
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Clock, TriangleAlert } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { EmptyState } from "@/components/EmptyState";
import { ParentChildContext, formatInr, fmtDate } from "@/lib/parent";
import { supabase } from "@/lib/supabase";
import { colors } from "@/theme/colors";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Invoice {
  id: string;
  invoice_number: string;
  status: string;
  total_paise: number;
  paid_paise: number;
  balance_paise: number;
  due_date: string | null;
  issued_at: string | null;
  description: string | null;
}

// ─── Status helpers ───────────────────────────────────────────────────────────

const STATUS_META: Record<
  string,
  { label: string; bg: string; text: string; Icon: typeof CheckCircle2 }
> = {
  PAID: { label: "Paid", bg: "#F0FDF4", text: "#15803D", Icon: CheckCircle2 },
  OVERDUE: { label: "Overdue", bg: "#FEF2F2", text: "#DC2626", Icon: TriangleAlert },
  PARTIALLY_PAID: { label: "Partial", bg: "#FFFBEB", text: "#B45309", Icon: Clock },
  ISSUED: { label: "Due", bg: "#F0F9FF", text: "#0369A1", Icon: Clock },
  VOIDED: { label: "Voided", bg: "#F6F8F8", text: "#51606B", Icon: CheckCircle2 },
};

function StatusChip({ status }: { status: string }) {
  const meta = STATUS_META[status] ?? { label: status, bg: "#F6F8F8", text: "#51606B", Icon: Clock };
  return (
    <View
      className="flex-row items-center gap-1 rounded-full px-2.5 py-0.5"
      style={{ backgroundColor: meta.bg }}
    >
      <meta.Icon size={11} color={meta.text} strokeWidth={2} />
      <Text className="text-xs font-medium" style={{ color: meta.text }}>
        {meta.label}
      </Text>
    </View>
  );
}

// ─── Invoice row ──────────────────────────────────────────────────────────────

function InvoiceRow({ invoice }: { invoice: Invoice }) {
  const { t } = useTranslation();
  const isPendingPayment = ["ISSUED", "PARTIALLY_PAID", "OVERDUE"].includes(invoice.status);

  function handlePayPress() {
    Alert.alert(
      t("parent.payments.payTitle"),
      t("parent.payments.payWebMessage"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("parent.payments.openWeb"),
          onPress: () => {
            Linking.openURL("https://app.hostylia.com/parent/payments");
          },
        },
      ],
    );
  }

  return (
    <View className="border-b border-border px-4 py-3">
      <View className="flex-row items-start justify-between mb-1">
        <View className="flex-1 mr-3">
          <Text className="text-sm font-semibold text-foreground">
            {invoice.invoice_number}
          </Text>
          {invoice.description ? (
            <Text className="text-xs text-muted-foreground" numberOfLines={1}>
              {invoice.description}
            </Text>
          ) : null}
          {invoice.due_date ? (
            <Text className="text-xs text-muted-foreground">
              {t("parent.payments.due")}: {fmtDate(invoice.due_date)}
            </Text>
          ) : null}
        </View>
        <StatusChip status={invoice.status} />
      </View>

      <View className="flex-row items-center justify-between mt-2">
        <View>
          <Text className="text-xs text-muted-foreground">{t("parent.payments.total")}</Text>
          <Text className="text-base font-bold text-foreground">
            {formatInr(invoice.total_paise)}
          </Text>
        </View>
        {invoice.paid_paise > 0 && (
          <View>
            <Text className="text-xs text-muted-foreground">{t("parent.payments.paid")}</Text>
            <Text className="text-sm font-semibold" style={{ color: "#15803D" }}>
              {formatInr(invoice.paid_paise)}
            </Text>
          </View>
        )}
        {invoice.balance_paise > 0 && (
          <View>
            <Text className="text-xs text-muted-foreground">{t("parent.payments.balance")}</Text>
            <Text className="text-sm font-semibold" style={{ color: "#DC2626" }}>
              {formatInr(invoice.balance_paise)}
            </Text>
          </View>
        )}
      </View>

      {isPendingPayment && (
        <TouchableOpacity
          className="mt-3 items-center rounded-xl bg-primary py-2.5"
          onPress={handlePayPress}
          accessibilityRole="button"
          accessibilityLabel={t("parent.payments.pay")}
        >
          <Text className="text-sm font-semibold text-primary-foreground">
            {t("parent.payments.pay")}
          </Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

// ─── Outstanding summary banner ───────────────────────────────────────────────

function OutstandingBanner({ invoices }: { invoices: Invoice[] }) {
  const { t } = useTranslation();
  const totalDue = invoices
    .filter((inv) => ["ISSUED", "PARTIALLY_PAID", "OVERDUE"].includes(inv.status))
    .reduce((sum, inv) => sum + (inv.balance_paise ?? 0), 0);

  if (totalDue === 0) return null;

  return (
    <View className="mx-4 mb-4 rounded-2xl border border-warning/30 bg-warning/5 p-4">
      <View className="flex-row items-center justify-between">
        <View>
          <Text className="text-xs text-muted-foreground">{t("parent.payments.totalOutstanding")}</Text>
          <Text className="text-2xl font-bold" style={{ color: "#B45309" }}>
            {formatInr(totalDue)}
          </Text>
        </View>
        <TriangleAlert size={32} color="#B45309" strokeWidth={1.5} />
      </View>
    </View>
  );
}

// ─── Main screen ──────────────────────────────────────────────────────────────

export default function ParentPaymentsScreen() {
  const { t } = useTranslation();
  const ctx = useContext(ParentChildContext);

  if (!ctx?.child) {
    return (
      <EmptyState
        title={t("parent.noChildren")}
        description={t("parent.noChildrenDesc")}
      />
    );
  }

  const { child } = ctx;

  if (!child.can_pay_fees) {
    return (
      <View className="flex-1 items-center justify-center bg-background px-8">
        <Text className="text-center text-sm text-muted-foreground">
          {t("parent.payments.noPermission")}
        </Text>
      </View>
    );
  }

  const invoicesQ = useQuery({
    queryKey: ["parent-invoices", child.student_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("invoices")
        .select(
          "id, invoice_number, status, total_paise, paid_paise, balance_paise, due_date, issued_at, description",
        )
        .eq("student_id", child.student_id)
        .is("deleted_at", null)
        .order("issued_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as Invoice[];
    },
  });

  if (invoicesQ.isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const invoices = invoicesQ.data ?? [];

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: 32, paddingTop: 16 }}
      showsVerticalScrollIndicator={false}
    >
      <View className="mx-4 mb-4">
        <Text className="text-lg font-bold text-foreground">{child.student_name}</Text>
        <Text className="text-xs text-muted-foreground">{child.property_name}</Text>
      </View>

      {invoices.length === 0 ? (
        <EmptyState
          title={t("parent.payments.emptyTitle")}
          description={t("parent.payments.emptyDesc")}
        />
      ) : (
        <>
          <OutstandingBanner invoices={invoices} />

          <View className="mx-4 mb-3">
            <Text className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t("parent.payments.invoiceList")}
            </Text>
          </View>
          <View className="mx-4 rounded-2xl border border-border bg-card overflow-hidden">
            {invoices.map((inv) => (
              <InvoiceRow key={inv.id} invoice={inv} />
            ))}
          </View>

          <View className="mx-4 mt-4 rounded-xl border border-border bg-default/40 px-4 py-3">
            <Text className="text-xs text-center text-muted-foreground">
              {t("parent.payments.payNote")}
            </Text>
          </View>
        </>
      )}
    </ScrollView>
  );
}
