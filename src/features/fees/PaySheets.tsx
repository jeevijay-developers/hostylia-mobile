/**
 * The pay flow's sheets (Liquid Glass, mockup 11), rendered by
 * `usePayInvoice().element`:
 * - `ReviewPaymentSheet`: before checkout. The invoice (period, number, due
 *   date), invoice amount, already paid, the amount to pay, "secure
 *   checkout" note, Continue to payment (creates the order) and Cancel.
 * - `PaymentConfirmSheet`: after checkout. Waits for the server's payment row
 *   and never claims "paid" on the checkout callback. When the payer left
 *   checkout it only says it is checking, and gives up after one answer.
 * - `SimulatedPaymentSheet`: simulation mode (test pill, D11 / REL-1).
 */
import { ArrowRight, CircleAlert, CircleCheck, FlaskConical, Hourglass, Lock, ReceiptText, RefreshCw } from "lucide-react-native";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import {
  GlassChip,
  GlassDivider,
  GlassIconWell,
  GlassLink,
  GlassMediaCard,
  GlassNote,
  GlassSummaryRow,
  GlowButton,
  haptics,
  Sheet,
  type GlyphComponent,
} from "@/design";
import { notePushPrimingMoment } from "@/features/push/priming";
import { useFormatters } from "@/lib/format";
import { formatInProperty } from "@/lib/property-time";
import { useGlassUi } from "@/theme/use-theme-colors";

import { isProductionBuild } from "./checkout";
import type { FeeDocumentOptions } from "./documents";
import { invoicePeriodLabel, type StudentInvoiceRow } from "./model";
import { usePaymentConfirmation, type AwaitedCheckout } from "./queries";
import { useShareFeeDocument } from "./use-share-fee-document";

export type PendingConfirm = AwaitedCheckout & { amountPaise: number };
export type SimulatedResult = { amountPaise: number; paymentNumber: string | null };

/**
 * The last non-null value, so a sheet keeps its content while it animates
 * closed after its trigger was cleared.
 */
function useRetained<T>(value: T | null): T | null {
  const [retained, setRetained] = useState(value);
  if (value !== null && value !== retained) setRetained(value);
  return value ?? retained;
}

/** Spinner shaped like a glyph, for the status well. */
function SpinnerGlyph({ color }: { size?: number; color: string }) {
  return <ActivityIndicator color={color} size="large" />;
}

/** Centered status block: large well, the amount, an optional chip and the body text. */
function SheetStatus({
  icon,
  iconColor,
  wellFill,
  amount,
  chip,
  caption,
  body,
}: {
  icon: GlyphComponent;
  iconColor?: string;
  wellFill?: string;
  amount: string;
  chip?: ReactNode;
  caption?: string | null;
  body: string;
}) {
  const c = useGlassUi();
  return (
    <View style={styles.status} accessibilityLiveRegion="polite">
      <GlassIconWell icon={icon} color={iconColor} fill={wellFill} size={76} iconSize={40} />
      {chip ? <View style={styles.chipRow}>{chip}</View> : null}
      <Text style={[styles.amount, { color: c.ink }]} numberOfLines={1} adjustsFontSizeToFit maxFontSizeMultiplier={1.3}>
        {amount}
      </Text>
      {caption ? (
        <Text style={[styles.caption, { color: c.inkTertiary }]} maxFontSizeMultiplier={1.3}>
          {caption}
        </Text>
      ) : null}
      <Text style={[styles.body, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.4}>
        {body}
      </Text>
    </View>
  );
}

/** Secondary text action under a sheet's primary button ("Cancel", "Close", "Done"). */
function SheetTextAction({ label, onPress, isDisabled }: { label: string; onPress: () => void; isDisabled?: boolean }) {
  return (
    <View style={styles.textAction}>
      <GlassLink label={label} onPress={onPress} isDisabled={isDisabled} />
    </View>
  );
}

// ─── Review ─────────────────────────────────────────────────────────────────

/** "Review payment": the invoice and the amount, then Continue to payment (creates the order). */
export function ReviewPaymentSheet({
  invoice,
  isStarting,
  hasUnansweredCheckout,
  onContinue,
  onClose,
}: {
  invoice: StudentInvoiceRow | null;
  /** The payer left a checkout for this invoice minutes ago: warn against paying twice. */
  hasUnansweredCheckout: boolean;
  /** The checkout order is being created (Continue spins, the sheet stays open). */
  isStarting: boolean;
  onContinue: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const shown = useRetained(invoice);
  const period = shown ? invoicePeriodLabel(shown, fmt.locale) : null;
  const due = shown
    ? formatInProperty(shown.due_date, null, { day: "numeric", month: "short", year: "numeric" }, fmt.locale)
    : "";
  const toPay = fmt.money(shown?.balance_paise ?? 0);
  return (
    <Sheet
      isOpen={!!invoice}
      onOpenChange={(open) => {
        if (!open && !isStarting) onClose();
      }}
      title={t("fees.review.title")}
      hasCloseButton={!isStarting}
      footer={
        <>
          <GlowButton
            label={t("fees.review.continue")}
            trailingIcon={ArrowRight}
            isLoading={isStarting}
            onPress={onContinue}
          />
          <SheetTextAction label={t("common.cancel")} onPress={onClose} isDisabled={isStarting} />
        </>
      }
    >
      {shown ? (
        <View style={styles.review}>
          <GlassMediaCard
            icon={ReceiptText}
            title={period ? t("fees.review.periodFee", { period }) : t("fees.review.hostelFee")}
            subtitle={shown.invoice_number}
            extra={due ? <GlassChip size="sm" label={t("fees.invoice.dueBy", { date: due })} /> : null}
            accessibilityLabel={[
              period ? t("fees.review.periodFee", { period }) : t("fees.review.hostelFee"),
              shown.invoice_number,
              due ? t("fees.invoice.dueBy", { date: due }) : null,
            ]
              .filter(Boolean)
              .join(", ")}
          />
          <View style={styles.summary}>
            <GlassSummaryRow label={t("fees.review.invoiceAmount")} value={fmt.money(shown.total_paise)} />
            <GlassSummaryRow label={t("fees.review.alreadyPaid")} value={fmt.money(shown.paid_paise)} />
            <GlassDivider style={styles.divider} />
            <GlassSummaryRow label={t("fees.review.amountToPay")} value={toPay} isEmphasized />
          </View>
          {hasUnansweredCheckout ? (
            <GlassNote icon={Hourglass} isFramed>
              {t("fees.review.unansweredNote")}
            </GlassNote>
          ) : null}
          <GlassNote icon={Lock} isFramed>
            {t("fees.review.secureNote")}
          </GlassNote>
        </View>
      ) : null}
    </Sheet>
  );
}

// ─── Confirmation ───────────────────────────────────────────────────────────

/** Waits for the payment row; never claims "paid" on the checkout callback. */
export function PaymentConfirmSheet({
  studentId,
  pending,
  documents,
  onClose,
}: {
  studentId: string | null | undefined;
  pending: PendingConfirm | null;
  documents?: FeeDocumentOptions;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const fmt = useFormatters();
  const docs = useShareFeeDocument(studentId, documents);
  const shown = useRetained(pending);
  const isUnsure = shown?.isUnsure ?? false;
  const { state, checkAgain } = usePaymentConfirmation(studentId, pending);
  const announced = useRef<string | null>(null);

  useEffect(() => {
    if (state.kind === "confirmed" && announced.current !== state.payment.id) {
      announced.current = state.payment.id;
      haptics.success();
      // A meaningful moment to offer receipt / reminder alerts, shown once this sheet closes.
      notePushPrimingMoment("payment");
    }
  }, [state]);

  let icon: GlyphComponent = SpinnerGlyph;
  let iconColor = c.accentInk;
  let wellFill = c.wellBlue;
  let title = isUnsure ? t("fees.confirm.checkingTitle") : t("fees.confirm.title");
  let body = isUnsure ? t("fees.confirm.checkingBody") : t("fees.confirm.body");
  let footer = <SheetTextAction label={t("fees.confirm.close")} onPress={onClose} />;
  if (state.kind === "confirmed") {
    icon = CircleCheck;
    iconColor = c.chipSuccessInk;
    wellFill = c.chipSuccessFill;
    title = t("fees.confirm.doneTitle");
    body = t("fees.confirm.doneBody", { number: state.payment.payment_number });
    footer = (
      <>
        <GlowButton
          label={t("fees.documents.shareReceipt")}
          icon={ReceiptText}
          isLoading={docs.busyId === state.payment.id}
          onPress={() => docs.shareReceipt(state.payment.id)}
        />
        <SheetTextAction label={t("common.done")} onPress={onClose} />
      </>
    );
  } else if (state.kind === "failed") {
    icon = CircleAlert;
    iconColor = c.heroDangerChipInk;
    wellFill = c.heroDangerChipFill;
    title = t("fees.confirm.failedTitle");
    body = t("fees.confirm.failedBody");
  } else if (state.kind === "timeout") {
    icon = Hourglass;
    iconColor = c.heroChipInk;
    wellFill = c.heroChipFill;
    title = isUnsure ? t("fees.confirm.unsureTitle") : t("fees.confirm.slowTitle");
    body = isUnsure ? t("fees.confirm.unsureBody") : t("fees.confirm.slowBody");
    footer = (
      <>
        <GlowButton label={t("fees.confirm.checkAgain")} icon={RefreshCw} onPress={checkAgain} />
        <SheetTextAction label={t("fees.confirm.close")} onPress={onClose} />
      </>
    );
  }

  const amount = state.kind === "confirmed" ? state.payment.amount_paise : (shown?.amountPaise ?? 0);
  return (
    <Sheet
      isOpen={!!pending}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      footer={footer}
    >
      <SheetStatus
        icon={icon}
        iconColor={iconColor}
        wellFill={wellFill}
        amount={fmt.money(amount)}
        body={body}
      />
    </Sheet>
  );
}

// ─── Simulation mode ────────────────────────────────────────────────────────

/**
 * Simulation mode (D11). Test builds: the web "SIMULATED — no real money
 * moved" dialog. Production builds: never a success, a warning that says what
 * actually happened (REL-1): the invoice was recorded as paid by a TEST
 * payment, no money moved, contact the office. Simulation mode must be off in
 * production, and `easebuzz-create-order` refuses it outright in the live
 * environment (409, mapped to "unavailable" in checkout.ts).
 */
export function SimulatedPaymentSheet({ result, onClose }: { result: SimulatedResult | null; onClose: () => void }) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const fmt = useFormatters();
  const shown = useRetained(result);
  useEffect(() => {
    if (result) haptics.warning();
  }, [result]);
  return (
    <Sheet
      isOpen={!!result}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={isProductionBuild ? t("fees.simulated.prodTitle") : t("fees.simulated.title")}
      footer={<GlowButton label={t("common.done")} haptic="selection" onPress={onClose} />}
    >
      <SheetStatus
        icon={FlaskConical}
        iconColor={c.heroChipInk}
        wellFill={c.heroChipFill}
        chip={<GlassChip tone="warning" icon={FlaskConical} label={t("fees.simulated.pill")} />}
        amount={fmt.money(shown?.amountPaise ?? 0)}
        caption={shown?.paymentNumber}
        body={isProductionBuild ? t("fees.simulated.prodBody") : t("fees.simulated.body")}
      />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  review: { gap: 18 },
  summary: { gap: 6, paddingHorizontal: 2 },
  divider: { marginVertical: 8 },
  status: { alignItems: "center", gap: 10, paddingBottom: 4 },
  chipRow: { flexDirection: "row" },
  amount: { fontSize: 27.2, lineHeight: 32.8, fontWeight: "800", letterSpacing: -0.3, fontVariant: ["tabular-nums"] },
  caption: { fontSize: 11.2, lineHeight: 15.2, fontVariant: ["tabular-nums"] },
  body: { fontSize: 12.8, lineHeight: 17.6, textAlign: "center" },
  textAction: { alignItems: "center", paddingVertical: 6 },
});
