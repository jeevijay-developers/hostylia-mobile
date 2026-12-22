/**
 * One invoice on the glass Fees tab: receipt well | billing period (else the
 * invoice number), "INV-… · Due 22 Dec 2026" and the status chip | the amount
 * still owed (or the total once settled). When the student may pay and
 * something is owed, a "Pay now" capsule under it opens Review payment.
 */
import { FileText } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { FrostCard, FrostPill, GlassChip, GlassIconWell, glassChipTone, haptics, useGlassInk } from "@/design";
import { useGlassUi } from "@/theme/use-theme-colors";

import type { useFeeDates } from "../components";
import { invoicePeriodLabel, invoiceVisual, isOutstanding, type StudentInvoiceRow } from "../model";

export function GlassInvoiceRow({
  invoice,
  today,
  dates,
  canPay,
  onPay,
  onOpen,
}: {
  invoice: StudentInvoiceRow;
  today: string;
  dates: ReturnType<typeof useFeeDates>;
  canPay: boolean;
  onPay: () => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const ink = useGlassInk();
  const v = invoiceVisual(invoice, today);
  const outstanding = isOutstanding(invoice);
  const isPartial = outstanding && invoice.balance_paise < invoice.total_paise;
  const isVoid = invoice.status === "VOID";
  const amountText = dates.fmt.money(outstanding ? invoice.balance_paise : invoice.total_paise);
  const dueText = t("fees.invoice.dueBy", { date: dates.day(invoice.due_date) });
  const period = invoicePeriodLabel(invoice, dates.fmt.locale);
  const payA11y = t("fees.pay.a11y", { amount: dates.fmt.money(invoice.balance_paise), number: invoice.invoice_number });

  return (
    <FrostCard radius={20} style={styles.card}>
      {/* The pay capsule is a sibling of the row, not nested, so screen readers reach both. */}
      <Pressable
        onPress={() => {
          haptics.selection();
          onOpen();
        }}
        accessibilityRole="button"
        accessibilityLabel={t("fees.invoice.a11y", {
          number: invoice.invoice_number,
          status: t(v.labelKey),
          amount: amountText,
          date: dates.day(invoice.due_date),
        })}
        accessibilityHint={t("fees.invoice.openHint")}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
      >
        <GlassIconWell icon={FileText} color={v.tone === "danger" ? c.alertDot : undefined} iconSize={24} />
        <View style={[styles.divider, { backgroundColor: c.divider }]} />
        <View style={styles.text}>
          <Text style={[styles.title, ink.title]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {period ?? invoice.invoice_number}
          </Text>
          <Text style={[styles.subtitle, ink.muted]} numberOfLines={1} maxFontSizeMultiplier={1.3}>
            {period ? `${invoice.invoice_number} · ${dueText}` : dueText}
          </Text>
          <View style={styles.chip}>
            <GlassChip size="sm" tone={glassChipTone(v.tone)} icon={v.icon} label={t(v.labelKey)} />
          </View>
        </View>
        <View style={styles.end}>
          <Text
            style={[styles.amount, isVoid ? [styles.void, ink.muted] : ink.title]}
            numberOfLines={1}
            maxFontSizeMultiplier={1.2}
          >
            {amountText}
          </Text>
          {isPartial ? (
            <Text style={[styles.ofTotal, ink.muted]} numberOfLines={1} maxFontSizeMultiplier={1.2}>
              {t("fees.invoice.ofTotal", { amount: dates.fmt.money(invoice.total_paise) })}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {canPay && outstanding ? (
        <View style={styles.footer}>
          <FrostPill onPress={onPay} accessibilityLabel={payA11y} style={styles.pay}>
            <Text style={[styles.payText, { color: c.pillInk }]} maxFontSizeMultiplier={1.2}>
              {t("fees.pay.cta")}
            </Text>
          </FrostPill>
        </View>
      ) : null}
    </FrostCard>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: 12, paddingHorizontal: 12, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
  pressed: { opacity: 0.7 },
  divider: { width: 1, alignSelf: "stretch", marginVertical: 4 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  title: { fontSize: 13.6, lineHeight: 17.6 },
  subtitle: { fontSize: 11.2, lineHeight: 15.2 },
  chip: { flexDirection: "row", marginTop: 4 },
  end: { alignItems: "flex-end", gap: 2, maxWidth: "40%" },
  footer: { flexDirection: "row", justifyContent: "flex-end" },
  amount: { fontSize: 14.4, lineHeight: 19.2, fontWeight: "800", fontVariant: ["tabular-nums"] },
  void: { textDecorationLine: "line-through" },
  ofTotal: { fontSize: 10, lineHeight: 13.6, fontVariant: ["tabular-nums"] },
  pay: { minHeight: 38, paddingHorizontal: 20 },
  payText: { fontSize: 12, fontWeight: "700" },
});
