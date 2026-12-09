/**
 * Record an offline payment (web RecordPaymentDialog) through B12
 * `record-cash-payment` only — never a client-side payment insert.
 *
 * Three steps: form → confirm (read-back of invoice, amount, mode; money
 * warning) → result (payment number, receipt status, share receipt).
 *
 * - Amounts are typed in rupees and converted to integer paise without
 *   floating point (`rupeesTextToPaise`); the server re-checks the balance.
 * - Idempotency: one UUID per payment intent. A retry of the SAME payload
 *   (e.g. after a timeout) reuses it, so the server replays instead of
 *   double-recording; any edit to the payload makes a new key. An intent
 *   whose outcome is unknown (transport failure, no server answer) outlives
 *   the sheet: reopening it for the same student and payload reuses the key.
 *   It is cleared only by a server answer (success or a coded error).
 * - No optimistic update: dues and payments refetch after the answer.
 */
import { randomUUID } from "expo-crypto";
import { CircleCheck, ExternalLink, IndianRupee, Receipt, Share2, TriangleAlert } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Banner,
  Button,
  ChoiceChip,
  DateField,
  haptics,
  IconWell,
  KeyValueRow,
  Sheet,
  SheetScrollView,
  Text,
  TextInputField,
  useNotify,
} from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { shareReceiptPdf } from "@/features/fees/documents";
import { EdgeFunctionError, isNotDeployedError, type RecordCashPaymentResult } from "@/lib/db.pending";
import { useFormatters } from "@/lib/format";
import { useThemeColors } from "@/theme/use-theme-colors";

import {
  OFFLINE_PAYMENT_MODES,
  paiseToRupeesText,
  validatePayment,
  type OfflinePaymentMode,
  type PaymentDraft,
  type PaymentField,
  type ValidPayment,
} from "../model";
import { studentActionError, useRecordCashPayment } from "../mutations";
import {
  getPaymentIntent,
  hasPaymentIntent,
  paymentIntentKey,
  setPaymentIntent,
  settlePaymentIntent,
} from "../payment-intents";

export interface PayableInvoice {
  id: string;
  invoice_number: string;
  due_date: string;
  balance_paise: number;
  isOneOff: boolean;
}

type Step = "form" | "confirm" | "result";

function fingerprint(v: ValidPayment): string {
  return JSON.stringify([v.invoiceId, v.amountPaise, v.mode, v.reference, v.chequeDate, v.notes]);
}

/** True when the server answered (so the intent is settled either way). */
function isServerAnswer(e: unknown): boolean {
  return isNotDeployedError(e) || (e instanceof EdgeFunctionError && e.code !== null);
}

export function RecordPaymentSheet({
  isOpen,
  onOpenChange,
  studentId,
  studentName,
  invoices,
  canShareReceipt,
  onContinueOnWeb,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  studentId: string;
  studentName: string;
  invoices: readonly PayableInvoice[];
  /** payments_view: the receipt can be opened after recording. */
  canShareReceipt: boolean;
  onContinueOnWeb: () => void;
}) {
  const { t } = useTranslation();
  // Dates here are calendar dates ("YYYY-MM-DD"): format on UTC so they never shift a day.
  const fmt = useFormatters("UTC");
  const notify = useNotify();
  const mutation = useRecordCashPayment();
  const resetMutation = mutation.reset;
  const [step, setStep] = useState<Step>("form");
  const [draft, setDraft] = useState<PaymentDraft>({
    invoiceId: "",
    amountText: "",
    mode: "CASH",
    reference: "",
    chequeDate: "",
    notes: "",
  });
  const [errors, setErrors] = useState<Partial<Record<PaymentField, string>>>({});
  const [valid, setValid] = useState<ValidPayment | null>(null);
  const [result, setResult] = useState<RecordCashPaymentResult | null>(null);
  const [isSharing, setSharing] = useState(false);
  /** A previous attempt for this student ended without a server answer. */
  const [hasUnresolved, setHasUnresolved] = useState(false);
  // Seed from the invoices as they are when the sheet opens, not on every refetch.
  const invoicesRef = useRef(invoices);
  invoicesRef.current = invoices;
  const colors = useThemeColors();
  const { userId, tenantId } = useWorkspace();
  const intentKey = paymentIntentKey(userId, tenantId, studentId);

  useEffect(() => {
    if (!isOpen) return;
    const first = invoicesRef.current[0];
    setStep("form");
    setDraft({
      invoiceId: first?.id ?? "",
      amountText: first ? paiseToRupeesText(first.balance_paise) : "",
      mode: "CASH",
      reference: "",
      chequeDate: "",
      notes: "",
    });
    setErrors({});
    setValid(null);
    setResult(null);
    setHasUnresolved(hasPaymentIntent(intentKey));
    resetMutation();
  }, [isOpen, resetMutation, intentKey]);

  const invoice = invoices.find((i) => i.id === draft.invoiceId) ?? null;

  const update = (patch: Partial<PaymentDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    const keys = Object.keys(patch) as PaymentField[];
    if (keys.some((k) => errors[k])) {
      setErrors((e) => {
        const next = { ...e };
        for (const k of keys) delete next[k];
        return next;
      });
    }
  };

  const review = () => {
    const res = validatePayment(draft, invoice ? invoice.balance_paise : null);
    setErrors(res.errors);
    if (!res.value) {
      haptics.warning();
      return;
    }
    setValid(res.value);
    resetMutation();
    setStep("confirm");
  };

  const record = () => {
    if (!valid || mutation.isPending) return;
    const fp = fingerprint(valid);
    const prior = getPaymentIntent(intentKey);
    const intent = prior && prior.fingerprint === fp ? prior : { fingerprint: fp, key: randomUUID() };
    setPaymentIntent(intentKey, intent);
    haptics.impact();
    mutation.mutate(
      { ...valid, idempotencyKey: intent.key },
      {
        onSuccess: (res) => {
          settlePaymentIntent(intentKey, intent.key);
          setHasUnresolved(false);
          setResult(res);
          setStep("result");
          notify.success(
            res.replayed ? t("staffStudents.pay.replayed") : t("staffStudents.pay.done"),
            `${fmt.money(res.amountPaise)} · ${studentName}`,
          );
        },
        onError: (e) => {
          if (isServerAnswer(e)) settlePaymentIntent(intentKey, intent.key);
          setHasUnresolved(hasPaymentIntent(intentKey));
          haptics.error();
        },
      },
    );
  };

  const shareReceipt = async () => {
    if (!result || isSharing) return;
    setSharing(true);
    try {
      await shareReceiptPdf(result.paymentId, studentId);
    } catch (e) {
      notify.error(t("staffStudents.pay.receiptFailed"), e instanceof Error ? e.message : undefined);
    } finally {
      setSharing(false);
    }
  };

  const modeLabel = (mode: OfflinePaymentMode) => t(`fees.modes.${mode}`);
  const needsReference = draft.mode !== "CASH";

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(open) => {
        // Never close mid-request: the answer decides what the user sees next.
        if (!open && mutation.isPending) return;
        onOpenChange(open);
      }}
      title={step === "result" ? t("staffStudents.pay.resultTitle") : t("staffStudents.pay.title")}
      description={studentName}
      snapPoints={["92%"]}
    >
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
        {step === "form" ? (
          <>
            {hasUnresolved ? (
              <Banner tone="warning" icon={TriangleAlert} description={t("staffStudents.pay.unknownOutcome")} />
            ) : null}
            {invoices.length === 0 ? (
              <Banner tone="info" description={t("staffStudents.pay.noPayable")} />
            ) : (
              <View className="gap-2">
                <Text variant="subhead" className="font-semibold">
                  {t("staffStudents.pay.invoice")}
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {invoices.map((inv) => (
                    <ChoiceChip
                      key={inv.id}
                      label={t("staffStudents.pay.invoiceChip", {
                        number: inv.invoice_number,
                        amount: fmt.money(inv.balance_paise),
                      })}
                      icon={Receipt}
                      isSelected={draft.invoiceId === inv.id}
                      onPress={() => update({ invoiceId: inv.id, amountText: paiseToRupeesText(inv.balance_paise) })}
                      accessibilityHint={t("staffStudents.pay.invoiceHint", { date: fmt.date(inv.due_date) })}
                    />
                  ))}
                </View>
                {errors.invoiceId ? (
                  <Text variant="footnote" color="destructive">
                    {t(errors.invoiceId)}
                  </Text>
                ) : invoice ? (
                  <Text variant="footnote" color="muted">
                    {t("staffStudents.pay.balance", { amount: fmt.money(invoice.balance_paise), date: fmt.date(invoice.due_date) })}
                  </Text>
                ) : null}
              </View>
            )}
            <TextInputField
              label={t("staffStudents.pay.amount")}
              description={t("staffStudents.pay.amountHint")}
              value={draft.amountText}
              onChangeText={(v) => update({ amountText: v.replace(/[^\d.]/g, "") })}
              errorMessage={errors.amountText ? t(errors.amountText) : null}
              keyboardType="decimal-pad"
              leading={<IndianRupee size={18} color={colors.mutedForeground} />}
              isRequired
            />
            <View className="gap-2">
              <Text variant="subhead" className="font-semibold">
                {t("staffStudents.pay.mode")}
              </Text>
              <View className="flex-row flex-wrap gap-2">
                {OFFLINE_PAYMENT_MODES.map((mode) => (
                  <ChoiceChip
                    key={mode}
                    label={modeLabel(mode)}
                    isSelected={draft.mode === mode}
                    onPress={() => update({ mode })}
                  />
                ))}
              </View>
            </View>
            {needsReference ? (
              <TextInputField
                label={draft.mode === "CHEQUE" ? t("staffStudents.pay.chequeNumber") : t("staffStudents.pay.reference")}
                value={draft.reference}
                onChangeText={(v) => update({ reference: v })}
                errorMessage={errors.reference ? t(errors.reference) : null}
                maxLength={120}
                autoCapitalize="characters"
                isRequired={draft.mode !== "OTHER"}
              />
            ) : null}
            {draft.mode === "CHEQUE" ? (
              <DateField
                label={t("staffStudents.pay.chequeDate")}
                value={draft.chequeDate}
                onChange={(v) => update({ chequeDate: v })}
                errorMessage={errors.chequeDate ? t(errors.chequeDate) : null}
              />
            ) : null}
            <TextInputField
              label={t("staffStudents.pay.notes")}
              value={draft.notes}
              onChangeText={(v) => update({ notes: v })}
              errorMessage={errors.notes ? t(errors.notes) : null}
              minLines={2}
              maxLength={500}
            />
            <Button
              label={t("staffStudents.pay.review")}
              size="lg"
              isFullWidth
              isDisabled={invoices.length === 0}
              onPress={review}
            />
          </>
        ) : null}

        {step === "confirm" && valid ? (
          <>
            <View className="overflow-hidden rounded-2xl border border-border bg-card px-4" style={{ borderCurve: "continuous" }}>
              <KeyValueRow label={t("approvals.fields.student")} value={studentName} />
              <KeyValueRow label={t("staffStudents.pay.invoice")} value={invoice?.invoice_number ?? "—"} hasDivider />
              <KeyValueRow label={t("staffStudents.pay.amount")} value={fmt.money(valid.amountPaise)} isStrong hasDivider />
              <KeyValueRow label={t("staffStudents.pay.mode")} value={modeLabel(valid.mode)} hasDivider />
              {valid.reference ? (
                <KeyValueRow
                  label={valid.mode === "CHEQUE" ? t("staffStudents.pay.chequeNumber") : t("staffStudents.pay.reference")}
                  value={valid.reference}
                  hasDivider
                />
              ) : null}
              {valid.chequeDate ? (
                <KeyValueRow label={t("staffStudents.pay.chequeDate")} value={fmt.date(valid.chequeDate)} hasDivider />
              ) : null}
              {invoice ? (
                <KeyValueRow
                  label={t("staffStudents.pay.balanceAfter")}
                  value={fmt.money(Math.max(0, invoice.balance_paise - valid.amountPaise))}
                  hasDivider
                />
              ) : null}
            </View>
            <Banner tone="warning" icon={TriangleAlert} title={t("staffStudents.pay.confirmTitle")} description={t("staffStudents.pay.confirmBody")} />
            {mutation.isError ? (
              <Banner tone="danger" title={t("staffStudents.pay.failed")} description={studentActionError(t, mutation.error)} />
            ) : null}
            {mutation.isError && isNotDeployedError(mutation.error) ? (
              <Button label={t("shell.continueOnWeb")} icon={ExternalLink} variant="secondary" isFullWidth onPress={onContinueOnWeb} />
            ) : (
              <Button
                label={
                  mutation.isError
                    ? t("staffStudents.pay.retry")
                    : t("staffStudents.pay.confirm", { amount: fmt.money(valid.amountPaise) })
                }
                size="lg"
                isFullWidth
                isLoading={mutation.isPending}
                isDisabled={mutation.isPending}
                onPress={record}
              />
            )}
            <Button
              label={t("staffStudents.pay.edit")}
              variant="ghost"
              isFullWidth
              isDisabled={mutation.isPending}
              onPress={() => setStep("form")}
            />
          </>
        ) : null}

        {step === "result" && result ? (
          <>
            <View className="items-center gap-3 py-2">
              <IconWell icon={CircleCheck} tone="success" size={56} shape="circle" />
              <Text variant="title3" className="text-center">
                {fmt.money(result.amountPaise)}
              </Text>
              <Text variant="subhead" color="muted" className="text-center">
                {result.replayed ? t("staffStudents.pay.replayedBody") : t("staffStudents.pay.doneBody")}
              </Text>
            </View>
            <View className="overflow-hidden rounded-2xl border border-border bg-card px-4" style={{ borderCurve: "continuous" }}>
              <KeyValueRow label={t("staffStudents.pay.paymentNumber")} value={result.paymentNumber || "—"} />
              <KeyValueRow
                label={t("staffStudents.pay.receipt")}
                value={t(`staffStudents.pay.receiptStatus.${result.receiptStatus}`)}
                hasDivider
              />
            </View>
            {result.receiptStatus === "failed" || result.receiptStatus === "missing" ? (
              <Banner tone="info" description={t("staffStudents.pay.receiptLater")} />
            ) : null}
            {canShareReceipt ? (
              <Button
                label={t("staffStudents.pay.shareReceipt")}
                icon={Share2}
                variant="secondary"
                isFullWidth
                isLoading={isSharing}
                onPress={() => void shareReceipt()}
              />
            ) : null}
            <Button label={t("common.done")} size="lg" isFullWidth onPress={() => onOpenChange(false)} />
          </>
        ) : null}
      </SheetScrollView>
    </Sheet>
  );
}
