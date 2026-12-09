/**
 * DecisionSheet: the confirm step for an approval (KYC, refund, leave).
 *
 * - Shows what is being decided (summary rows), then the reason field and
 *   the decision button(s).
 * - `decision` preset ("approve" / "reject", e.g. from a swipe) shows only
 *   that button; `null` (a row tap) shows both.
 * - `reasonRequired` per decision: refunds need a reason for both (maker-
 *   checker audit), KYC and leave only to reject. Validated with
 *   `rejectionReasonSchema` (3–500 chars) before anything is sent.
 * - `isMoney` adds a warning banner: the action moves money and is final.
 * - Confirming calls `onConfirm(decision, reason)`; the caller runs the RPC
 *   and closes the sheet only after the server answers (no optimistic
 *   money). Errors are shown inline and the sheet stays open.
 */
import { Check, X } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Banner, Button, haptics, Sheet, SheetScrollView, Text, TextInputField } from "@/design";

import { rejectionReasonSchema } from "./queries";

export type Decision = "approve" | "reject";

export type DecisionSummaryRow = { label: string; value: string };

export type DecisionSheetProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  summary: readonly DecisionSummaryRow[];
  decision: Decision | null;
  reasonRequired: Readonly<Record<Decision, boolean>>;
  isMoney?: boolean;
  isPending: boolean;
  errorMessage?: string | null;
  /** Shown above the buttons, e.g. "You raised this refund". */
  notice?: string;
  /** Disable approve (e.g. self-approval) while still allowing reject. */
  isApproveDisabled?: boolean;
  /** Extra content under the summary (e.g. a "View document" button). */
  extra?: ReactNode;
  onConfirm: (decision: Decision, reason: string) => void;
};

export function DecisionSheet({
  isOpen,
  onOpenChange,
  title,
  description,
  summary,
  decision,
  reasonRequired,
  isMoney = false,
  isPending,
  errorMessage,
  notice,
  isApproveDisabled = false,
  extra,
  onConfirm,
}: DecisionSheetProps) {
  const { t } = useTranslation();
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [sent, setSent] = useState<Decision | null>(null);

  useEffect(() => {
    if (isOpen) {
      setReason("");
      setReasonError(null);
    }
  }, [isOpen]);

  const needsReasonField = reasonRequired.approve || reasonRequired.reject;
  const showApprove = decision === null || decision === "approve";
  const showReject = decision === null || decision === "reject";

  function confirm(next: Decision) {
    if (reasonRequired[next]) {
      const parsed = rejectionReasonSchema.safeParse(reason);
      if (!parsed.success) {
        setReasonError(t(parsed.error.issues[0]?.message ?? "approvals.errors.reasonShort"));
        haptics.warning();
        return;
      }
    }
    setReasonError(null);
    setSent(next);
    if (next === "reject" || isMoney) haptics.warning();
    onConfirm(next, reason.trim());
  }

  const reasonLabel =
    reasonRequired.approve && reasonRequired.reject
      ? t("approvals.reason.both")
      : reasonRequired.reject
        ? t("approvals.reason.reject")
        : t("approvals.reason.approve");

  return (
    <Sheet isOpen={isOpen} onOpenChange={onOpenChange} title={title} description={description} snapPoints={["85%"]}>
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
        <View className="overflow-hidden rounded-2xl border border-border bg-card" style={{ borderCurve: "continuous" }}>
          {summary.map((row, i) => (
            <View
              key={row.label}
              className={i > 0 ? "flex-row gap-3 border-t border-border px-4 py-3" : "flex-row gap-3 px-4 py-3"}
              accessible
              accessibilityLabel={`${row.label}: ${row.value}`}
            >
              <Text variant="subhead" color="muted" style={{ flexBasis: "38%" }}>
                {row.label}
              </Text>
              <Text variant="subhead" className="min-w-0 flex-1 text-right font-medium">
                {row.value}
              </Text>
            </View>
          ))}
        </View>

        {extra}

        {isMoney ? (
          <Banner tone="warning" title={t("approvals.money.title")} description={t("approvals.money.body")} />
        ) : null}
        {notice ? <Banner tone="info" description={notice} /> : null}

        {needsReasonField ? (
          <TextInputField
            label={reasonLabel}
            placeholder={t("approvals.reason.placeholder")}
            value={reason}
            onChangeText={(v) => {
              setReason(v);
              if (reasonError) setReasonError(null);
            }}
            errorMessage={reasonError}
            minLines={3}
            maxLength={500}
            isRequired={decision ? reasonRequired[decision] : reasonRequired.approve && reasonRequired.reject}
          />
        ) : null}

        {errorMessage ? <Banner tone="danger" title={t("approvals.failed")} description={errorMessage} /> : null}

        <View className="gap-3">
          {showApprove ? (
            <Button
              label={t("approvals.approve")}
              icon={Check}
              size="lg"
              isFullWidth
              isLoading={isPending && sent === "approve"}
              isDisabled={isApproveDisabled || isPending}
              onPress={() => confirm("approve")}
            />
          ) : null}
          {showReject ? (
            <Button
              label={t("approvals.reject")}
              icon={X}
              variant={decision === "reject" ? "danger" : "danger-soft"}
              size="lg"
              isFullWidth
              isLoading={isPending && sent === "reject"}
              isDisabled={isPending}
              onPress={() => confirm("reject")}
            />
          ) : null}
        </View>
      </SheetScrollView>
    </Sheet>
  );
}
