/**
 * Request gate pass sheet (mockup 12; web NewGatePassSheet): destination
 * (≤ 200, optional), reason (3–200, required), departure and expected return
 * (glass date + time pickers, return after departure), quick return
 * durations, inline validation (src/schemas/gate-pass.ts) and a glow submit.
 * Web adds no duration, curfew or overlap rule, so neither does the app; an
 * open pass and a past leave time are only pointed out.
 */
import { ArrowRight, CircleX, Info, MapPin, MessageSquareText, Timer } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import {
  Banner,
  GlassChoiceChip,
  GlassDateTimeField,
  GlassNote,
  GlassTextField,
  GlowButton,
  haptics,
  Sheet,
  SheetScrollView,
  useNotify,
} from "@/design";
import { useBackendCapability } from "@/lib/backend-capabilities";
import type { Formatters } from "@/lib/format";
import { notePushPrimingMoment, useHoldPushPriming } from "@/features/push/priming";
import { gatePassFieldErrors, gatePassRequestSchema, type GatePassField } from "@/schemas/gate-pass";
import { useGlassUi } from "@/theme/use-theme-colors";

import { gatePassErrorMessage } from "./errors";
import { openPasses, type StudentPass } from "./model";
import { GatePassWriteError, useCreateGatePass } from "./queries";

const SLOT_MINUTES = 15;
const QUICK_HOURS = [2, 4, 8] as const;
const MAX_TEXT = 200;
/** A leave time this far in the past gets a (non-blocking) note; web does not block it either. */
const PAST_GRACE_MS = 5 * 60_000;

/** Next 15-minute slot at least 15 minutes from now. */
function defaultLeaveTime(now = new Date()): Date {
  const d = new Date(now.getTime() + SLOT_MINUTES * 60_000);
  d.setSeconds(0, 0);
  const rem = d.getMinutes() % SLOT_MINUTES;
  if (rem) d.setMinutes(d.getMinutes() + (SLOT_MINUTES - rem));
  return d;
}

function addHours(date: Date, hours: number): Date {
  return new Date(date.getTime() + hours * 3_600_000);
}

/** "2 hours · 4 hours · 8 hours" quick return chips (radio group). */
function QuickReturnChips({ hours, onPick }: { hours: number; onPick: (hours: number) => void }) {
  const { t } = useTranslation();
  const c = useGlassUi();
  return (
    <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t("gatePass.form.quickDuration")}>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Timer size={20} color={c.accentInk} strokeWidth={1.8} />
      </View>
      {QUICK_HOURS.map((h) => (
        <GlassChoiceChip
          key={h}
          label={t("gatePass.form.hours", { count: h })}
          accessibilityLabel={t("gatePass.form.backAfter", { count: h })}
          isSelected={hours === h}
          onPress={() => onPick(h)}
        />
      ))}
    </View>
  );
}

export function GatePassRequestSheet({
  isOpen,
  onOpenChange,
  student,
  existing,
  fmt,
  onCreated,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  student: { id: string; tenant_id: string; property_id: string };
  /** The loaded passes, to point out one that is still open. */
  existing: readonly StudentPass[];
  fmt: Formatters;
  onCreated?: (pass: StudentPass) => void;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const c = useGlassUi();
  const create = useCreateGatePass(student);
  // Decision alerts exist only once the B1 triggers are live (contract §5.2 B1).
  const alerts = useBackendCapability("B1");
  // The notification priming sheet never slides up over this form.
  useHoldPushPriming(isOpen);

  const [reason, setReason] = useState("");
  const [destination, setDestination] = useState("");
  const [outAt, setOutAt] = useState(() => defaultLeaveTime());
  const [inAt, setInAt] = useState(() => addHours(defaultLeaveTime(), 4));
  const [errors, setErrors] = useState<Partial<Record<GatePassField, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Fresh times every time the sheet opens; typed text is kept until a request is sent.
  useEffect(() => {
    if (!isOpen) return;
    const leave = defaultLeaveTime();
    setOutAt(leave);
    setInAt(addHours(leave, 4));
    setErrors({});
    setSubmitError(null);
  }, [isOpen]);

  const durationMs = inAt.getTime() - outAt.getTime();
  const open = useMemo(() => openPasses(existing), [existing]);
  const isPastLeave = outAt.getTime() < Date.now() - PAST_GRACE_MS;

  function clearError(field: GatePassField) {
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
    if (submitError) setSubmitError(null);
  }

  function onSubmit() {
    if (create.isPending) return;
    const parsed = gatePassRequestSchema.safeParse({ reason, destination, outAt, inAt });
    if (!parsed.success) {
      setErrors(gatePassFieldErrors(parsed.error));
      haptics.warning();
      return;
    }
    setErrors({});
    setSubmitError(null);
    create.mutate(parsed.data, {
      onSuccess: (pass) => {
        haptics.success();
        notify.success(t("gatePass.form.sentTitle"), t("gatePass.form.sentBody"));
        setReason("");
        setDestination("");
        onOpenChange(false);
        onCreated?.(pass);
        // A meaningful moment to offer decision alerts (once; priming.ts policy).
        notePushPrimingMoment("gatePass");
      },
      onError: (e) => {
        if (e instanceof GatePassWriteError && e.code === "returnBeforeLeave") {
          setErrors({ inAt: "gatePass.form.errors.returnBeforeLeave" });
        } else {
          setSubmitError(gatePassErrorMessage(e, t));
        }
        haptics.error();
      },
    });
  }

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(next) => {
        if (!create.isPending) onOpenChange(next);
      }}
      title={t("gatePass.form.title")}
      description={t("gatePass.form.description")}
      snapPoints={["92%"]}
    >
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
        {open.length > 0 ? (
          <Banner
            tone="info"
            icon={Info}
            title={t("gatePass.form.openPassTitle")}
            description={t("gatePass.form.openPassBody", {
              number: open[0]?.pass_number || t("gatePass.passFallback"),
              count: open.length,
            })}
          />
        ) : null}
        <GlassTextField
          label={t("gatePass.form.destination")}
          labelIcon={MapPin}
          isOptional
          placeholder={t("gatePass.form.destinationPlaceholder")}
          value={destination}
          onChangeText={(v) => {
            setDestination(v);
            clearError("destination");
          }}
          errorMessage={errors.destination ? t(errors.destination) : null}
          maxLength={MAX_TEXT}
        />
        <GlassTextField
          label={t("student.gatePassReason")}
          labelIcon={MessageSquareText}
          isRequired
          placeholder={t("gatePass.form.reasonPlaceholder")}
          value={reason}
          onChangeText={(v) => {
            setReason(v);
            clearError("reason");
          }}
          errorMessage={errors.reason ? t(errors.reason) : null}
          maxLength={MAX_TEXT}
          minLines={3}
          showCount
        />
        <GlassDateTimeField
          label={t("gatePass.form.leaveAt")}
          value={outAt}
          description={isPastLeave ? t("gatePass.form.pastLeave") : undefined}
          onChange={(next) => {
            const keep = inAt.getTime() - outAt.getTime();
            setOutAt(next);
            // Keep the chosen duration when the leave time moves.
            if (keep > 0) setInAt(new Date(next.getTime() + keep));
            clearError("outAt");
            clearError("inAt");
          }}
          errorMessage={errors.outAt ? t(errors.outAt) : null}
        />
        <View style={styles.returnGroup}>
          <GlassDateTimeField
            label={t("gatePass.form.returnBy")}
            value={inAt}
            minimumDate={outAt}
            onChange={(next) => {
              setInAt(next);
              clearError("inAt");
            }}
            errorMessage={errors.inAt ? t(errors.inAt) : null}
          />
          <QuickReturnChips
            hours={durationMs / 3_600_000}
            onPick={(h) => {
              setInAt(addHours(outAt, h));
              clearError("inAt");
            }}
          />
          {durationMs > 0 ? (
            <Text style={[styles.summary, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.4}>
              {t("gatePass.form.summary", { from: fmt.dateTime(outAt), to: fmt.dateTime(inAt) })}
            </Text>
          ) : null}
        </View>
        <GlassNote icon={Info}>
          {alerts.status === "available" ? t("gatePass.form.wardenNote") : t("gatePass.form.wardenNoteNoAlerts")}
        </GlassNote>
        {submitError ? (
          <Banner tone="danger" icon={CircleX} title={t("gatePass.form.failed")} description={submitError} />
        ) : null}
        <GlowButton
          label={create.isPending ? t("student.gatePassRequesting") : t("gatePass.form.submit")}
          trailingIcon={ArrowRight}
          isLoading={create.isPending}
          onPress={onSubmit}
        />
      </SheetScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  form: { gap: 18, paddingBottom: 24 },
  returnGroup: { gap: 12 },
  chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
  summary: { fontSize: 11.2, lineHeight: 15.2, paddingHorizontal: 4, fontVariant: ["tabular-nums"] },
});
