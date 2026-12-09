/**
 * The answer to one scan (web CameraQrScanner result states), shown in the
 * scanner and on the Scan tab:
 * - success: Checked OUT / Checked IN (or "Returned late" when the curfew
 *   trigger flagged the entry), student, pass number, time on the property
 *   clock, and "Already recorded" for an idempotent replay;
 * - failure: invalid QR / not a Hostylia pass, expired (OUT only), already
 *   used / wrong state, another property, not allowed, or a retryable
 *   transport failure (same intent, same idempotency key).
 * Colour + icon + text; the card is announced as an alert.
 */
import { CircleCheck, LogIn, LogOut, RefreshCw, ScanLine, TriangleAlert } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, IconWell, Text, TonePill } from "@/design";
import type { Formatters } from "@/lib/format";

import { isRetryableScan, SCAN_OUTCOME_VISUAL, scanOutcomeKind } from "../model";
import type { ScanAttempt } from "../scan-runner";

export function ScanResultCard({
  attempt,
  fmt,
  onNext,
  onRetry,
  onOpenPass,
  isRetrying = false,
  nextLabel,
}: {
  attempt: ScanAttempt;
  fmt: Formatters;
  onNext?: () => void;
  onRetry?: () => void;
  onOpenPass?: (passId: string) => void;
  isRetrying?: boolean;
  nextLabel?: string;
}) {
  const { t } = useTranslation();

  if (attempt.kind === "ok") {
    const o = attempt.outcome;
    const isOut = o.direction === "OUT";
    const title = o.isLate && !isOut ? t("staffGate.scan.result.returnedLate") : isOut ? t("staffGate.scan.result.checkedOut") : t("staffGate.scan.result.checkedIn");
    const tone = o.isLate ? "warning" : "success";
    return (
      <Card accessibilityRole="alert" accessibilityLiveRegion="polite" className="gap-3">
        <View className="flex-row items-start gap-3">
          <IconWell icon={o.isLate ? TriangleAlert : CircleCheck} tone={tone} size={44} shape="circle" />
          <View className="min-w-0 flex-1 gap-0.5">
            <Text variant="headline">{title}</Text>
            <Text variant="subhead" numberOfLines={1}>
              {o.studentName ?? t("staffGate.student")}
            </Text>
            <Text variant="footnote" color="muted" numberOfLines={1}>
              {[o.passNumber, fmt.dateTime(o.eventAt)].filter(Boolean).join(" · ")}
            </Text>
          </View>
        </View>
        <View className="flex-row flex-wrap gap-2">
          <TonePill
            tone={isOut ? "info" : "success"}
            icon={isOut ? LogOut : LogIn}
            label={isOut ? t("staffGate.feed.out") : t("staffGate.feed.in")}
          />
          {o.isLate ? <TonePill tone="danger" icon={TriangleAlert} label={t("staffGate.feed.late")} /> : null}
          {o.replayed ? <TonePill tone="neutral" icon={RefreshCw} label={t("staffGate.scan.result.replayed")} /> : null}
        </View>
        <View className="flex-row gap-3">
          {onOpenPass ? (
            <View className="flex-1">
              <Button
                label={t("staffGate.scan.result.viewPass")}
                variant="secondary"
                isFullWidth
                onPress={() => onOpenPass(o.gatePassId)}
              />
            </View>
          ) : null}
          {onNext ? (
            <View className="flex-1">
              <Button label={nextLabel ?? t("staffGate.scan.result.next")} icon={ScanLine} isFullWidth onPress={onNext} />
            </View>
          ) : null}
        </View>
      </Card>
    );
  }

  const kind = scanOutcomeKind(attempt.code);
  const visual = SCAN_OUTCOME_VISUAL[kind];
  const canRetry = isRetryableScan(attempt.code) && attempt.payload !== null && onRetry !== undefined;
  return (
    <Card accessibilityRole="alert" accessibilityLiveRegion="assertive" className="gap-3">
      <View className="flex-row items-start gap-3">
        <IconWell icon={visual.icon} tone={visual.tone} size={44} shape="circle" />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="headline">{t(`staffGate.scan.codes.${attempt.code}.title`)}</Text>
          <Text variant="subhead" color="muted">
            {t(`staffGate.scan.codes.${attempt.code}.body`)}
          </Text>
        </View>
      </View>
      <View className="flex-row gap-3">
        {canRetry ? (
          <View className="flex-1">
            <Button
              label={t("common.retry")}
              icon={RefreshCw}
              variant="secondary"
              isFullWidth
              isLoading={isRetrying}
              onPress={onRetry}
            />
          </View>
        ) : null}
        {onNext ? (
          <View className="flex-1">
            <Button label={nextLabel ?? t("staffGate.scan.result.next")} icon={ScanLine} isFullWidth onPress={onNext} />
          </View>
        ) : null}
      </View>
    </Card>
  );
}
