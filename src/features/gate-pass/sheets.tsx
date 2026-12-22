/**
 * Gate-pass sheets on the shared glass `Sheet` chrome:
 * - `GatePassRulesSheet`: what the system enforces, with the property curfew.
 * - `CancelPassSheet`: confirm before cancelling (web AlertDialog).
 */
import {
  Ban,
  CalendarClock,
  CircleX,
  Clock,
  QrCode as QrIcon,
  ScanLine,
  ShieldCheck,
  TimerOff,
} from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import {
  Banner,
  GlassIconWell,
  GlassLink,
  GlowButton,
  haptics,
  Sheet,
  SheetScrollView,
  useGlassInk,
  useNotify,
  type GlyphComponent,
} from "@/design";
import { APP_LOCALE } from "@/lib/format";

import { gatePassErrorMessage } from "./errors";
import { formatClockTime, MY_PASSES_LIMIT, type StudentPass } from "./model";
import { useCancelGatePass, usePropertyGateSettings } from "./queries";

// ─── Rules ──────────────────────────────────────────────────────────────────

function Rule({ icon, title, body }: { icon: GlyphComponent; title: string; body: string }) {
  const ink = useGlassInk();
  return (
    <View style={styles.rule} accessible accessibilityLabel={`${title}. ${body}`}>
      <GlassIconWell icon={icon} size={40} />
      <View style={styles.ruleText}>
        <Text style={[styles.ruleTitle, ink.title]} maxFontSizeMultiplier={1.4}>
          {title}
        </Text>
        <Text style={[styles.ruleBody, ink.muted]} maxFontSizeMultiplier={1.4}>
          {body}
        </Text>
      </View>
    </View>
  );
}

/**
 * Web GatePassRulesSheet: only what the system enforces (warden-only
 * approval, QR after approval and rotated on issue, scan out/in, late marking
 * by fn_check_gatepass_curfew, auto-expiry, student cancel).
 */
export function GatePassRulesSheet({
  isOpen,
  onOpenChange,
  propertyId,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  propertyId: string | null;
}) {
  const { t } = useTranslation();
  const settings = usePropertyGateSettings(isOpen ? propertyId : null);
  const curfewText = settings.data
    ? `${formatClockTime(settings.data.curfew, APP_LOCALE) ?? settings.data.curfew}${
        settings.data.isDefaultCurfew ? ` ${t("gatePass.rules.defaultSuffix")}` : ""
      }`
    : t("gatePass.rules.curfewFallback");

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("gatePass.rules.title")}
      description={t("gatePass.rules.description")}
      snapPoints={["85%"]}
    >
      <SheetScrollView contentContainerStyle={styles.rules}>
        <Rule icon={ShieldCheck} title={t("gatePass.rules.approvalTitle")} body={t("gatePass.rules.approvalBody")} />
        <Rule icon={QrIcon} title={t("gatePass.rules.qrTitle")} body={t("gatePass.rules.qrBody")} />
        <Rule icon={ScanLine} title={t("gatePass.rules.scanTitle")} body={t("gatePass.rules.scanBody")} />
        <Rule
          icon={Clock}
          title={t("gatePass.rules.lateTitle")}
          body={settings.isLoading ? t("common.loading") : t("gatePass.rules.lateBody", { curfew: curfewText })}
        />
        <Rule icon={TimerOff} title={t("gatePass.rules.expireTitle")} body={t("gatePass.rules.expireBody")} />
        <Rule icon={Ban} title={t("gatePass.rules.cancelTitle")} body={t("gatePass.rules.cancelBody")} />
        <Rule
          icon={CalendarClock}
          title={t("gatePass.rules.historyTitle")}
          body={t("gatePass.rules.historyBody", { count: MY_PASSES_LIMIT })}
        />
      </SheetScrollView>
    </Sheet>
  );
}

// ─── Cancel ─────────────────────────────────────────────────────────────────

export function CancelPassSheet({
  pass,
  studentId,
  isOpen,
  onOpenChange,
}: {
  pass: StudentPass;
  studentId: string;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const cancel = useCancelGatePass(studentId);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) setError(null);
  }, [isOpen]);

  const confirm = () => {
    setError(null);
    cancel.mutate(pass.id, {
      onSuccess: () => {
        haptics.success();
        notify.success(t("gatePass.cancel.done"));
        onOpenChange(false);
      },
      onError: (e) => {
        haptics.error();
        setError(gatePassErrorMessage(e, t));
      },
    });
  };

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!cancel.isPending) onOpenChange(open);
      }}
      title={t("gatePass.cancel.title")}
      description={
        pass.status === "APPROVED" ? t("gatePass.cancel.bodyApproved") : t("gatePass.cancel.bodyPending")
      }
      hasCloseButton={!cancel.isPending}
    >
      {error ? <Banner tone="danger" icon={CircleX} title={t("gatePass.cancel.failed")} description={error} /> : null}
      <View style={styles.cancelActions}>
        <GlowButton
          variant="danger-outline"
          icon={CircleX}
          label={t("gatePass.cancel.confirm")}
          isLoading={cancel.isPending}
          haptic="warning"
          onPress={confirm}
        />
        <GlassLink
          label={t("gatePass.cancel.keep")}
          role="button"
          isDisabled={cancel.isPending}
          style={styles.keep}
          onPress={() => onOpenChange(false)}
        />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  rules: { gap: 18, paddingBottom: 24 },
  rule: { flexDirection: "row", gap: 14 },
  ruleText: { flex: 1, minWidth: 0, gap: 2 },
  ruleTitle: { fontSize: 13.2, lineHeight: 17.6 },
  ruleBody: { fontSize: 12, lineHeight: 16.8 },
  cancelActions: { gap: 6, paddingTop: 4 },
  keep: { textAlign: "center", paddingVertical: 10 },
});
