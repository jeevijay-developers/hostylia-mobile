/**
 * Fees tab hero (Liquid Glass): receipt well | "Total outstanding", the
 * amount and the overdue / pending / all-paid chip | "Pay now". The same
 * numbers as Home's fees hero (shared `feesKeys.invoices` query).
 */
import { CalendarClock, CircleAlert, CircleCheck, ReceiptText } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import { GlassChip, GlassHeroButton, GlassHeroSurface, GlassIconWell } from "@/design";
import type { Formatters } from "@/lib/format";
import { useGlassUi } from "@/theme/use-theme-colors";

export function OutstandingHero({
  totalDuePaise,
  overdueCount,
  pendingCount,
  fmt,
  onPay,
}: {
  totalDuePaise: number;
  overdueCount: number;
  pendingCount: number;
  fmt: Formatters;
  /** "Pay now": set only when the student may pay and something is owed. */
  onPay?: () => void;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const amount = fmt.money(totalDuePaise);
  const chip =
    overdueCount > 0 ? (
      <GlassChip size="sm" tone="danger" icon={CircleAlert} label={t("fees.hero.overdue", { count: overdueCount })} />
    ) : totalDuePaise > 0 ? (
      <GlassChip size="sm" tone="warning" icon={CalendarClock} label={t("fees.hero.pending", { count: pendingCount })} />
    ) : (
      <GlassChip size="sm" tone="success" icon={CircleCheck} label={t("fees.hero.allPaid")} />
    );
  return (
    <GlassHeroSurface contentStyle={styles.body}>
      <GlassIconWell icon={ReceiptText} size={52} iconSize={28} />
      <View style={[styles.divider, { backgroundColor: c.heroRim }]} />
      <View style={styles.text}>
        <Text
          style={[styles.label, { color: c.heroInk }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.3}
        >
          {t("fees.hero.totalOutstanding")}
        </Text>
        <Text
          style={[styles.amount, { color: c.heroInk }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          maxFontSizeMultiplier={1.2}
          accessibilityLabel={t("fees.hero.a11yOutstanding", { amount })}
        >
          {amount}
        </Text>
        {chip}
      </View>
      {onPay ? (
        <GlassHeroButton
          label={t("fees.pay.cta")}
          accessibilityHint={t("fees.hero.payHint")}
          onPress={onPay}
          style={styles.pay}
        />
      ) : null}
    </GlassHeroSurface>
  );
}

const styles = StyleSheet.create({
  body: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 20, paddingLeft: 16, paddingRight: 14 },
  divider: { width: 1, alignSelf: "stretch", marginVertical: 2 },
  text: { flex: 1, minWidth: 0, gap: 2 },
  label: { fontSize: 12.4, lineHeight: 16, opacity: 0.9 },
  pay: { paddingHorizontal: 20 },
  amount: { fontSize: 27.2, lineHeight: 32.8, fontWeight: "800", letterSpacing: -0.4, fontVariant: ["tabular-nums"] },
});
