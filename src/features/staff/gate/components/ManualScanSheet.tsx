/**
 * Manual entry fallback for the scanner (web GateScanTab): for a damaged
 * screen, no camera permission or a camera that will not focus.
 * - GPM1 live (and B3): pass number + the 8-character manual code the student
 *   sees under "Manual verification" on their pass (gate-scan checks the code;
 *   wrong codes are rate limited server-side).
 * - Otherwise: Pass ID + token; pasting the whole QR text into the Pass ID
 *   field fills both fields.
 * The same scan runner is used, so the same rules, idempotency and result
 * card apply as for a camera scan.
 */
import { LogIn, LogOut } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, haptics, SegmentedControl, Sheet, SheetScrollView, TextInputField, type SegmentOption } from "@/design";
import { useBackendCapability } from "@/lib/backend-capabilities";
import type { Formatters } from "@/lib/format";
import { gateCodeScanSchema, gateScanSchema } from "@/schemas/gate-pass";

import { parseGateQr } from "../model";
import type { ScanAttempt, ScanPayload } from "../scan-runner";
import { ScanResultCard } from "./ScanResultCard";

type Field = "passId" | "token" | "passNumber" | "code";

export function ManualScanSheet({
  isOpen,
  onClose,
  direction,
  onDirectionChange,
  onScan,
  onOpenPass,
  fmt,
}: {
  isOpen: boolean;
  onClose: (last: ScanAttempt | null) => void;
  direction: "IN" | "OUT";
  onDirectionChange: (d: "IN" | "OUT") => void;
  onScan: (payload: ScanPayload) => Promise<ScanAttempt>;
  onOpenPass: (passId: string) => void;
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  const gpm1 = useBackendCapability("GPM1");
  const b3 = useBackendCapability("B3");
  const isCodeMode = gpm1.status === "available" && b3.status === "available";
  const [passId, setPassId] = useState("");
  const [token, setToken] = useState("");
  const [passNumber, setPassNumber] = useState("");
  const [code, setCode] = useState("");
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState<ScanAttempt | null>(null);

  useEffect(() => {
    if (isOpen) {
      setPassId("");
      setToken("");
      setPassNumber("");
      setCode("");
      setErrors({});
      setAttempt(null);
      setBusy(false);
    }
  }, [isOpen]);

  const directionOptions: SegmentOption<"OUT" | "IN">[] = [
    { value: "OUT", label: t("staffGate.actions.checkOut") },
    { value: "IN", label: t("staffGate.actions.checkIn") },
  ];

  const send = async (payload: ScanPayload) => {
    setBusy(true);
    const result = await onScan(payload);
    setBusy(false);
    setAttempt(result);
    if (result.kind === "ok") {
      if (result.outcome.isLate) haptics.warning();
      else haptics.success();
    } else {
      haptics.error();
    }
  };

  const submit = () => {
    if (busy) return;
    if (isCodeMode) {
      const byCode = gateCodeScanSchema.safeParse({ passNumber, code, direction });
      if (!byCode.success) {
        const next: Partial<Record<Field, string>> = {};
        for (const issue of byCode.error.issues) {
          const field = issue.path[0];
          if ((field === "passNumber" || field === "code") && next[field] === undefined) next[field] = issue.message;
        }
        setErrors(next);
        haptics.warning();
        return;
      }
      setErrors({});
      void send({ passNumber: byCode.data.passNumber, code: byCode.data.code, direction });
      return;
    }
    const parsed = gateScanSchema.safeParse({ passId, token, direction });
    if (!parsed.success) {
      const next: Partial<Record<Field, string>> = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if ((field === "passId" || field === "token") && next[field] === undefined) next[field] = issue.message;
      }
      setErrors(next);
      haptics.warning();
      return;
    }
    setErrors({});
    void send({ passId: parsed.data.passId, token: parsed.data.token, direction });
  };

  const onPassIdChange = (value: string) => {
    const qr = parseGateQr(value);
    if (qr) {
      setPassId(qr.passId);
      setToken(qr.token);
    } else {
      setPassId(value);
    }
    setErrors({});
    setAttempt(null);
  };

  const close = () => {
    if (!busy) onClose(attempt);
  };

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={t("staffGate.manual.title")}
      description={isCodeMode ? t("staffGate.manual.codeBody") : t("staffGate.manual.body")}
      hasCloseButton={!busy}
      snapPoints={["85%"]}
    >
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
        <SegmentedControl
          options={directionOptions}
          value={direction}
          onChange={(d) => {
            onDirectionChange(d);
            setAttempt(null);
          }}
          accessibilityLabel={t("staffGate.scan.directionLabel")}
        />
        {isCodeMode ? (
          <>
            <TextInputField
              label={t("staffGate.manual.passNumber")}
              placeholder={t("staffGate.manual.passNumberPlaceholder")}
              value={passNumber}
              onChangeText={(v) => {
                setPassNumber(v);
                setErrors({});
                setAttempt(null);
              }}
              errorMessage={errors.passNumber ? t(errors.passNumber) : null}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={40}
              isRequired
              isDisabled={busy}
            />
            <TextInputField
              label={t("staffGate.manual.code")}
              placeholder={t("staffGate.manual.codePlaceholder")}
              value={code}
              onChangeText={(v) => {
                setCode(v);
                setErrors({});
                setAttempt(null);
              }}
              errorMessage={errors.code ? t(errors.code) : null}
              autoCapitalize="characters"
              autoCorrect={false}
              maxLength={12}
              returnKeyType="go"
              onSubmitEditing={submit}
              isRequired
              isDisabled={busy}
            />
          </>
        ) : (
          <>
            <TextInputField
              label={t("staffGate.manual.passId")}
              placeholder={t("staffGate.manual.passIdPlaceholder")}
              value={passId}
              onChangeText={onPassIdChange}
              errorMessage={errors.passId ? t(errors.passId) : null}
              autoCapitalize="none"
              autoCorrect={false}
              isRequired
              isDisabled={busy}
            />
            <TextInputField
              label={t("staffGate.manual.token")}
              placeholder={t("staffGate.manual.tokenPlaceholder")}
              value={token}
              onChangeText={(v) => {
                setToken(v);
                setErrors({});
                setAttempt(null);
              }}
              errorMessage={errors.token ? t(errors.token) : null}
              autoCapitalize="none"
              autoCorrect={false}
              returnKeyType="go"
              onSubmitEditing={submit}
              isRequired
              isDisabled={busy}
            />
          </>
        )}
        <Button
          label={direction === "OUT" ? t("staffGate.actions.checkOut") : t("staffGate.actions.checkIn")}
          icon={direction === "OUT" ? LogOut : LogIn}
          isFullWidth
          isLoading={busy}
          haptic="impact"
          onPress={submit}
        />
        {attempt ? (
          <View>
            <ScanResultCard
              attempt={attempt}
              fmt={fmt}
              isRetrying={busy}
              onRetry={
                attempt.kind === "error" && attempt.payload
                  ? () => {
                      const payload = attempt.payload;
                      if (payload) void send(payload);
                    }
                  : undefined
              }
              nextLabel={t("staffGate.manual.another")}
              onNext={() => {
                setPassId("");
                setToken("");
                setPassNumber("");
                setCode("");
                setAttempt(null);
              }}
              onOpenPass={(id) => {
                onClose(attempt);
                onOpenPass(id);
              }}
            />
          </View>
        ) : null}
      </SheetScrollView>
    </Sheet>
  );
}
