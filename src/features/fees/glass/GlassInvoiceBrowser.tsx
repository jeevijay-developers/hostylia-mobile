/**
 * The glass Fees tab's lists and placeholders:
 * - `GlassInvoiceBrowser`: "Invoices" with the shared filter bar (status
 *   segments with counts, billing-year chips) and frosted invoice rows.
 * - `FeesGlassSkeleton`: hero + actions + rows placeholder (no spinner flash).
 */
import { FileText } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";
import Animated from "react-native-reanimated";

import { EmptyState, enterFromBelow, FrostCard, GlassSectionTitle, layoutTransition, Skeleton } from "@/design";

import { InvoiceFilterBar, useInvoiceFilters, type PayInvoiceFlow, type useFeeDates } from "../components";
import type { StudentInvoiceRow } from "../model";
import { GlassInvoiceRow } from "./GlassInvoiceRow";

export function GlassInvoiceBrowser({
  rows,
  today,
  dates,
  canPay,
  payFlow,
  onOpen,
  emptyBody,
}: {
  rows: readonly StudentInvoiceRow[];
  today: string;
  dates: ReturnType<typeof useFeeDates>;
  canPay: boolean;
  payFlow: PayInvoiceFlow;
  onOpen: (invoiceId: string) => void;
  emptyBody: string;
}) {
  const { t } = useTranslation();
  const filters = useInvoiceFilters(rows, today);
  const { visible, filter } = filters;

  return (
    <View style={styles.section}>
      <GlassSectionTitle>{t("fees.invoices.title")}</GlassSectionTitle>
      {rows.length === 0 ? (
        <FrostCard>
          <EmptyState icon={FileText} title={t("fees.invoices.emptyTitle")} description={emptyBody} isCompact />
        </FrostCard>
      ) : (
        <>
          <InvoiceFilterBar filters={filters} />
          {visible.length === 0 ? (
            <FrostCard>
              <EmptyState icon={FileText} title={t(`fees.invoices.emptyFilter.${filter}`)} isCompact />
            </FrostCard>
          ) : (
            <View style={styles.list}>
              {visible.map((invoice, index) => (
                <Animated.View key={invoice.id} entering={enterFromBelow(Math.min(index, 6))} layout={layoutTransition}>
                  <GlassInvoiceRow
                    invoice={invoice}
                    today={today}
                    dates={dates}
                    canPay={canPay}
                    onPay={() => payFlow.pay(invoice)}
                    onOpen={() => onOpen(invoice.id)}
                  />
                </Animated.View>
              ))}
            </View>
          )}
        </>
      )}
    </View>
  );
}

export function FeesGlassSkeleton() {
  const { t } = useTranslation();
  return (
    <View style={styles.section} accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <FrostCard radius={26} style={styles.hero}>
        <Skeleton className="h-14 w-14 rounded-2xl" />
        <View style={styles.heroText}>
          <Skeleton className="h-3 w-28" />
          <Skeleton className="h-9 w-36 rounded-lg" />
        </View>
      </FrostCard>
      <View style={styles.actions}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-[74px] flex-1 rounded-[20px]" />
        ))}
      </View>
      {[0, 1, 2].map((i) => (
        <FrostCard key={i} style={styles.row}>
          <Skeleton className="h-11 w-11 rounded-xl" />
          <View style={styles.heroText}>
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-44" />
          </View>
        </FrostCard>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  list: { gap: 10 },
  hero: { flexDirection: "row", alignItems: "center", gap: 16, padding: 20, minHeight: 110 },
  heroText: { flex: 1, gap: 8 },
  actions: { flexDirection: "row", gap: 9 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 12, minHeight: 76 },
});
