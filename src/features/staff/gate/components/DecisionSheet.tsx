/**
 * Approve / reject one gate pass (web GateApprovalsTab buttons, as a sheet):
 * - Approve: a confirmation with the pass window; the student's QR then works
 *   at the gate.
 * - Reject: the reason is required (B2, 1–300 characters, shown to the
 *   student).
 * The sheet stays open on failure with the error inline; success closes it
 * with the success haptic and a toast. Nothing is optimistic.
 */
import { Check, X } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Banner, Button, haptics, KeyValueRow, Sheet, Text, TextInputField, useNotify } from "@/design";
import type { Formatters } from "@/lib/format";
import { GATE_DECISION_REASON_MAX, gatePassDecisionSchema } from "@/schemas/gate-pass";

import type { StaffRole } from "../../staff-scope";
import { gateActionErrorKey, useDecideGatePass } from "../mutations";

export interface DecisionRequest {
  passId: string;
  passNumber: string;
  studentName: string | null;
  reason: string;
  outAt: string;
  expectedInAt: string;
  decision: "APPROVED" | "REJECTED";
}

export function DecisionSheet({
  request,
  role,
  fmt,
  onClose,
  onDone,
}: {
  request: DecisionRequest | null;
  role: StaffRole;
  fmt: Formatters;
  onClose: () => void;
  onDone?: (decision: "APPROVED" | "REJECTED") => void;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const decide = useDecideGatePass(role);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (request) {
      setReason("");
      setError(null);
    }
  }, [request]);

  const isBusy = decide.isPending;
  const isReject = request?.decision === "REJECTED";
  const close = () => {
    if (!isBusy) onClose();
  };

  const run = () => {
    if (!request || isBusy) return;
    setError(null);
    const parsed = gatePassDecisionSchema.safeParse({ decision: request.decision, reason });
    if (!parsed.success) {
      haptics.warning();
      setError(t(parsed.error.issues[0]?.message ?? "staffGate.errors.reasonRequired"));
      return;
    }
    const decision = request.decision;
    decide.mutate(
      { passId: request.passId, decision, reason },
      {
        onSuccess: () => {
          // notify.success fires the success haptic.
          notify.success(t(decision === "APPROVED" ? "staffGate.done.approved" : "staffGate.done.rejected"));
          onDone?.(decision);
          onClose();
        },
        onError: (e) => {
          haptics.error();
          setError(t(gateActionErrorKey(e, "staffGate.errors.decideFailed")));
        },
      },
    );
  };

  return (
    <Sheet
      isOpen={request !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={isReject ? t("staffGate.decide.rejectTitle") : t("staffGate.decide.approveTitle")}
      description={request ? `${request.studentName ?? t("staffGate.student")} · ${request.passNumber}` : undefined}
      hasCloseButton={!isBusy}
      footer={
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button label={t("common.cancel")} variant="secondary" isFullWidth isDisabled={isBusy} onPress={close} />
          </View>
          <View className="flex-1">
            <Button
              label={isReject ? t("staffGate.actions.reject") : t("staffGate.actions.approve")}
              icon={isReject ? X : Check}
              variant={isReject ? "danger" : "primary"}
              isFullWidth
              isLoading={isBusy}
              haptic="impact"
              onPress={run}
            />
          </View>
        </View>
      }
    >
      {request ? (
        <View className="gap-3 pb-2">
          <View>
            <KeyValueRow label={t("staffGate.detail.reason")} value={request.reason} density="compact" />
            <KeyValueRow label={t("staffGate.detail.out")} value={fmt.dateTime(request.outAt)} density="compact" hasDivider />
            <KeyValueRow
              label={t("staffGate.detail.backBy")}
              value={fmt.dateTime(request.expectedInAt)}
              density="compact"
              hasDivider
            />
          </View>
          {isReject ? (
            <TextInputField
              label={t("staffGate.decide.reasonLabel")}
              description={t("staffGate.decide.reasonHelp")}
              placeholder={t("staffGate.decide.reasonPlaceholder")}
              value={reason}
              onChangeText={(v) => {
                setReason(v);
                if (error) setError(null);
              }}
              maxLength={GATE_DECISION_REASON_MAX}
              minLines={3}
              multiline
              isRequired
              isDisabled={isBusy}
            />
          ) : (
            <Text variant="subhead" color="muted">
              {t("staffGate.decide.approveBody")}
            </Text>
          )}
          {error ? <Banner tone="danger" description={error} /> : null}
        </View>
      ) : null}
    </Sheet>
  );
}
