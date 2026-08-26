/**
 * Student Fees — real invoice list with INR formatting.
 * Amounts stored as integer paise, formatted via formatInr.
 * Razorpay: react-native-razorpay is not in deps — invoices are displayed
 * accurately but pay button shows a note to use the web portal.
 */
import { ActivityIndicator, ScrollView, Text, View } from "react-native";
import { IndianRupee } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { useStudentSelf, useStudentInvoices, formatInr, formatDate, INVOICE_STATUS_LABEL } from "@/lib/student-queries";
import { StudentScreenHeader } from "@/components/student/StudentScreenHeader";
import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";
import { useThemeColors } from "@/theme/use-theme-colors";

// ---------------------------------------------------------------------------
// Status badge
// ---------------------------------------------------------------------------

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  PAID: { bg: "bg-green-50", text: "text-green-700" },
  OVERDUE: { bg: "bg-red-50", text: "text-red-700" },
  ISSUED: { bg: "bg-blue-50", text: "text-blue-700" },
  PARTIALLY_PAID: { bg: "bg-yellow-50", text: "text-yellow-700" },
  VOID: { bg: "bg-muted", text: "text-muted-foreground" },
  DRAFT: { bg: "bg-muted", text: "text-muted-foreground" },
};

function StatusBadge({ status }: { status: string }) {
  const colors_ = STATUS_COLORS[status] ?? { bg: "bg-muted", text: "text-muted-foreground" };
  return (
    <View className={`rounded-full px-2 py-0.5 ${colors_.bg}`}>
      <Text className={`text-xs font-medium ${colors_.text}`}>
        {INVOICE_STATUS_LABEL[status] ?? status}
      </Text>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Invoice card
// ---------------------------------------------------------------------------

interface Invoice {
  id: string;
  invoice_number: string;
  issue_date: string;
  due_date: string;
  status: string;
  total_paise: number;
  balance_paise: number;
}

function InvoiceCard({ inv }: { inv: Invoice }) {
  const { t } = useTranslation();
  const isPaid = inv.status === "PAID" || inv.balance_paise === 0;
  return (
    <View className="mx-4 mb-3 rounded-2xl border border-border bg-card overflow-hidden">
      {/* Header */}
      <View className="flex-row items-center justify-between px-4 pt-4 pb-2 border-b border-border">
        <View>
          <Text className="text-sm font-semibold text-foreground">{inv.invoice_number}</Text>
          <Text className="text-xs text-muted-foreground mt-0.5">
            {t("student.feesDue", { date: formatDate(inv.due_date) })}
          </Text>
        </View>
        <StatusBadge status={inv.status} />
      </View>

      {/* Amounts */}
      <View className="px-4 py-3 flex-row gap-6">
        <View>
          <Text className="text-xs text-muted-foreground">{t("student.feesTotal")}</Text>
          <Text className="text-sm font-medium text-foreground">{formatInr(inv.total_paise)}</Text>
        </View>
        {!isPaid && (
          <View>
            <Text className="text-xs text-muted-foreground">{t("student.feesBalance")}</Text>
            <Text className="text-sm font-semibold text-destructive">{formatInr(inv.balance_paise)}</Text>
          </View>
        )}
      </View>
    </View>
  );
}

// ---------------------------------------------------------------------------
// Screen
// ---------------------------------------------------------------------------

export default function StudentFeesScreen() {
  const { t } = useTranslation();
  const colors = useThemeColors();
  const tabBarInset = useStudentTabBarInset();
  const student = useStudentSelf();
  const studentId = student.data?.id ?? null;
  const invoices = useStudentInvoices(studentId);

  const outstanding = (invoices.data ?? []).filter(
    (i) => i.balance_paise > 0 && i.status !== "VOID",
  );
  const totalOutstanding = outstanding.reduce((sum, i) => sum + i.balance_paise, 0);

  if (student.isLoading || invoices.isLoading) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator color={colors.primary} size="large" />
      </View>
    );
  }

  const list = invoices.data ?? [];

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: tabBarInset }}
      showsVerticalScrollIndicator={false}
    >
      <StudentScreenHeader
        title={t("student.feesTitle")}
        subtitle={t("student.feesDesc")}
      />
      {/* Outstanding summary */}
      {totalOutstanding > 0 ? (
        <View className="mx-4 mb-4 rounded-2xl border border-destructive/20 bg-destructive/5 p-4">
          <View className="flex-row items-center gap-2">
            <View className="h-8 w-8 items-center justify-center rounded-xl bg-destructive/10">
              <IndianRupee size={16} color={colors.destructive} strokeWidth={1.8} />
            </View>
            <View>
              <Text className="text-xs text-destructive/70">{t("student.feesOutstanding")}</Text>
              <Text className="text-lg font-bold text-destructive">{formatInr(totalOutstanding)}</Text>
            </View>
          </View>
        </View>
      ) : (
        <View className="mx-4 mt-5 mb-4 rounded-2xl border border-border bg-card p-4">
          <Text className="text-sm text-muted-foreground">{t("student.feesPaid")} — no outstanding dues.</Text>
        </View>
      )}

      {/* Invoice list */}
      {list.length === 0 ? (
        <View className="mx-4 rounded-2xl border border-border bg-card p-8 items-center">
          <Text className="text-sm text-muted-foreground">{t("student.feesEmpty")}</Text>
        </View>
      ) : (
        list.map((inv) => <InvoiceCard key={inv.id} inv={inv as Invoice} />)
      )}

      {/* Payment note */}
      <Text className="mx-4 mt-4 text-xs text-center text-muted-foreground leading-4">
        {t("student.feesPayNote")}
      </Text>
    </ScrollView>
  );
}
