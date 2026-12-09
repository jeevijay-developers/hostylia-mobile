/**
 * Gate-pass UI pieces (Phase 2 student gate pass; web
 * src/components/student/gate-pass/*):
 *
 * - `PassStatusPill`: tone + icon + label for a pass (overdue-aware). Also
 *   used by the Home card.
 * - `PassTimes`: leave / back-by pair, tabular figures.
 * - `PassAlerts`: overdue / leave-window-over / late-return banners.
 * - `PassQrCard`: the rotating QR on its own white tile (scanner contrast in
 *   both themes) with skeleton, error + retry and "new code" states.
 * - `GatePassRulesSheet`: what the system enforces, with the property curfew.
 * - `GatePassRequestSheet`: reason, destination, native date/time pickers,
 *   quick durations, inline validation (src/schemas/gate-pass.ts).
 * - `CancelPassSheet`: confirm before cancelling (web AlertDialog).
 */
import * as Clipboard from "expo-clipboard";
import {
  Ban,
  CalendarClock,
  CircleX,
  Clock,
  Copy,
  Info,
  KeyRound,
  MapPin,
  QrCode as QrIcon,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Send,
  ShieldCheck,
  TimerOff,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useWindowDimensions, View } from "react-native";

import { QrCode } from "@/components/QrCode";
import {
  Banner,
  Button,
  ChoiceChip,
  DateTimeField,
  Eyebrow,
  haptics,
  IconButton,
  IconWell,
  Sheet,
  SheetScrollView,
  Skeleton,
  Text,
  TextInputField,
  TonePill,
  useNotify,
} from "@/design";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { APP_LOCALE, type Formatters } from "@/lib/format";
import { notePushPrimingMoment, useHoldPushPriming } from "@/features/push/priming";
import { gatePassFieldErrors, gatePassRequestSchema, type GatePassField } from "@/schemas/gate-pass";
import { qrColors } from "@/theme/tokens";
import { useCSSColor, useToneColors } from "@/theme/use-theme-colors";

import {
  formatClockTime,
  isLateReturn,
  isLeaveWindowOver,
  isOverduePass,
  MY_PASSES_LIMIT,
  openPasses,
  passVisual,
  type StudentPass,
} from "./model";
import {
  GatePassWriteError,
  useCancelGatePass,
  useCreateGatePass,
  usePassQr,
  usePropertyGateSettings,
} from "./queries";

/** Translated message for a failed gate-pass write. */
export function gatePassErrorMessage(error: unknown, t: (key: string) => string): string {
  if (error instanceof GatePassWriteError) return t(`gatePass.errors.${error.code}`);
  if (error instanceof Error && error.message) return error.message;
  return t("common.errorGeneric");
}

export function PassStatusPill({ pass, size = "sm" }: { pass: StudentPass; size?: "sm" | "md" }) {
  const { t } = useTranslation();
  const visual = passVisual(pass);
  return <TonePill tone={visual.tone} icon={visual.icon} label={t(visual.labelKey)} size={size} />;
}

export function PassTimes({ pass, fmt }: { pass: StudentPass; fmt: Formatters }) {
  const { t } = useTranslation();
  const leftAt = pass.actual_out_at ?? null;
  const backAt = pass.actual_in_at ?? null;
  return (
    <View className="flex-row gap-3">
      <View className="min-w-0 flex-1 gap-0.5 rounded-2xl bg-default px-3 py-2.5" style={{ borderCurve: "continuous" }}>
        <Text variant="caption1" color="muted" className="font-medium uppercase tracking-wide">
          {leftAt ? t("gatePass.leftAt") : t("gatePass.leave")}
        </Text>
        <Text variant="subhead" className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
          {fmt.dateTime(leftAt ?? pass.out_at)}
        </Text>
      </View>
      <View className="min-w-0 flex-1 gap-0.5 rounded-2xl bg-default px-3 py-2.5" style={{ borderCurve: "continuous" }}>
        <Text variant="caption1" color="muted" className="font-medium uppercase tracking-wide">
          {backAt ? t("gatePass.returnedAt") : t("gatePass.backBy")}
        </Text>
        <Text variant="subhead" className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
          {fmt.dateTime(backAt ?? pass.expected_in_at)}
        </Text>
      </View>
    </View>
  );
}

/** Overdue (out past the return time), leave window over (approved, unusable), late return. */
export function PassAlerts({ pass, fmt }: { pass: StudentPass; fmt: Formatters }) {
  const { t } = useTranslation();
  if (isOverduePass(pass)) {
    return (
      <Banner
        tone="danger"
        icon={TriangleAlert}
        title={t("gatePass.alerts.overdueTitle")}
        description={t("gatePass.alerts.overdueBody", { time: fmt.dateTime(pass.expected_in_at) })}
      />
    );
  }
  if (isLeaveWindowOver(pass)) {
    return (
      <Banner
        tone="warning"
        icon={TimerOff}
        title={t("gatePass.alerts.windowOverTitle")}
        description={t("gatePass.alerts.windowOverBody")}
      />
    );
  }
  if (pass.status === "COMPLETED" && isLateReturn(pass)) {
    return (
      <Banner
        tone="warning"
        icon={Clock}
        title={t("gatePass.alerts.lateTitle")}
        description={t("gatePass.alerts.lateBody", { time: fmt.dateTime(pass.expected_in_at) })}
      />
    );
  }
  return null;
}

/**
 * The QR card for an APPROVED / ACTIVE pass (web GatePassQrCard). Mount only
 * when the student can write: issuing a code is an update.
 */
export function PassQrCard({
  pass,
  studentId,
  fmt,
  inset = 16 + 20,
}: {
  pass: StudentPass;
  studentId: string;
  fmt: Formatters;
  /** Horizontal space taken outside the QR tile on each side (page + card padding). */
  inset?: number;
}) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const muted = useCSSColor("mutedForeground");
  const danger = useToneColors("danger").fg;
  const qr = usePassQr(studentId, pass.id, true);
  const size = Math.max(160, Math.min(width - 2 * (inset + 16), 280));
  const frame = { borderCurve: "continuous" as const, minWidth: size + 32, minHeight: size + 32 };

  return (
    <View className="items-center gap-3">
      {qr.isLoading ? (
        <View
          className="items-center justify-center rounded-3xl border border-border p-4"
          style={frame}
          accessibilityRole="progressbar"
          accessibilityLabel={t("gatePass.qr.preparing")}
        >
          <View style={{ width: size, height: size }}>
            <Skeleton className="h-full w-full rounded-xl" />
          </View>
        </View>
      ) : qr.isError ? (
        <View className="items-center justify-center gap-3 rounded-3xl border border-border p-4" style={frame}>
          <View className="flex-row items-center gap-1.5" accessibilityRole="alert">
            <TriangleAlert size={16} color={danger} strokeWidth={2} />
            <Text variant="footnote" className="shrink text-center text-tone-danger">
              {gatePassErrorMessage(qr.error, t)}
            </Text>
          </View>
          <Button
            label={t("common.retry")}
            icon={RotateCcw}
            size="sm"
            variant="outline"
            onPress={qr.refresh}
          />
        </View>
      ) : qr.data ? (
        <View
          className="items-center justify-center rounded-3xl border border-border p-4"
          style={{ ...frame, backgroundColor: qrColors.background }}
          accessible
          accessibilityRole="image"
          accessibilityLabel={t("gatePass.qrLabel", { number: pass.pass_number || "" })}
        >
          <QrCode value={qr.data.qrPayload} size={size} />
        </View>
      ) : null}
      <View className="flex-row items-center gap-1.5 px-2">
        <QrIcon size={14} color={muted} strokeWidth={2} />
        <Text variant="footnote" color="muted" className="shrink text-center">
          {t("gatePass.qr.showAtGate")}
        </Text>
      </View>
      {qr.data ? (
        <View className="items-center gap-1">
          <Text variant="caption1" color="muted" className="text-center" style={{ fontVariant: ["tabular-nums"] }}>
            {t("gatePass.qr.issuedAt", { time: fmt.time(new Date(qr.data.issuedAt)) })}
          </Text>
          <Button
            label={t("gatePass.qr.newCode")}
            icon={RefreshCw}
            size="sm"
            variant="ghost"
            isLoading={qr.isFetching}
            accessibilityHint={t("gatePass.qr.newCodeHint")}
            onPress={() => {
              haptics.selection();
              qr.refresh();
            }}
          />
        </View>
      ) : null}
      {qr.data?.manualCode && pass.pass_number ? (
        <ManualVerification passNumber={pass.pass_number} manualCode={qr.data.manualCode} />
      ) : null}
      <Text variant="caption1" color="muted" className="px-2 text-center">
        {qr.data?.manualCode ? t("gatePass.qr.rotationNoteWithCode") : t("gatePass.qr.rotationNote")}
      </Text>
    </View>
  );
}

/**
 * GPM1: the pass number and the manual code issued with the QR, each
 * copyable, for the warden to type when the QR cannot be scanned (web
 * GatePassManualCode). The raw QR token is never shown.
 */
function ManualVerification({ passNumber, manualCode }: { passNumber: string; manualCode: string }) {
  const { t } = useTranslation();
  const primary = useCSSColor("primary");
  return (
    <View className="w-full gap-2 rounded-2xl border border-border bg-surface-secondary p-4" style={{ borderCurve: "continuous" }}>
      <View className="flex-row items-center gap-2">
        <KeyRound size={16} color={primary} strokeWidth={2} />
        <Text variant="subhead" className="font-semibold">
          {t("gatePass.manual.title")}
        </Text>
      </View>
      <Text variant="footnote" color="muted">
        {t("gatePass.manual.hint")}
      </Text>
      <CopyableValue
        label={t("gatePass.manual.passNumber")}
        value={passNumber}
        copyLabel={t("gatePass.manual.copyPassNumber")}
        copiedMessage={t("gatePass.manual.passNumberCopied")}
      />
      <CopyableValue
        label={t("gatePass.manual.code")}
        value={manualCode}
        copyLabel={t("gatePass.manual.copyCode")}
        copiedMessage={t("gatePass.manual.codeCopied")}
      />
    </View>
  );
}

function CopyableValue({
  label,
  value,
  copyLabel,
  copiedMessage,
}: {
  label: string;
  value: string;
  copyLabel: string;
  copiedMessage: string;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const copy = async () => {
    try {
      await Clipboard.setStringAsync(value);
      notify.success(copiedMessage);
    } catch {
      notify.error(t("gatePass.manual.copyFailed"));
    }
  };
  return (
    <View className="flex-row items-center gap-2 rounded-xl border border-border bg-card px-3 py-2" style={{ borderCurve: "continuous" }}>
      <View className="min-w-0 flex-1">
        <Eyebrow>{label}</Eyebrow>
        <Text variant="title3" numberOfLines={1} selectable style={{ fontVariant: ["tabular-nums"], letterSpacing: 1 }}>
          {value}
        </Text>
      </View>
      <IconButton icon={Copy} accessibilityLabel={copyLabel} haptic="selection" onPress={() => void copy()} />
    </View>
  );
}

// ─── Rules sheet ────────────────────────────────────────────────────────────

function Rule({ icon, title, body }: { icon: LucideIcon; title: string; body: string }) {
  return (
    <View className="flex-row gap-3" accessible accessibilityLabel={`${title}. ${body}`}>
      <IconWell icon={icon} tone="brand" size={36} />
      <View className="min-w-0 flex-1 gap-0.5">
        <Text variant="subhead" className="font-semibold">
          {title}
        </Text>
        <Text variant="subhead" color="muted">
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
      <SheetScrollView contentContainerStyle={{ gap: 18, paddingBottom: 24 }}>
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
      <View className="gap-2">
        <Button
          label={t("gatePass.cancel.confirm")}
          icon={CircleX}
          variant="danger"
          size="lg"
          isFullWidth
          isLoading={cancel.isPending}
          onPress={() => {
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
          }}
        />
        <Button
          label={t("gatePass.cancel.keep")}
          variant="ghost"
          size="lg"
          isFullWidth
          isDisabled={cancel.isPending}
          onPress={() => onOpenChange(false)}
        />
      </View>
    </Sheet>
  );
}

// ─── Request sheet ──────────────────────────────────────────────────────────

const SLOT_MINUTES = 15;
const QUICK_HOURS = [2, 4, 8] as const;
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

/**
 * Web NewGatePassSheet: reason (3–200, required), destination (≤ 200,
 * optional), going out and expected back (both required, back after out).
 * Web adds no duration, curfew or overlap rule, so neither does the app;
 * an open pass and a past leave time are only pointed out.
 */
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
  const muted = useCSSColor("mutedForeground");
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
  const durationHours = durationMs / 3_600_000;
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
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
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
        <TextInputField
          label={t("student.gatePassReason")}
          placeholder={t("gatePass.form.reasonPlaceholder")}
          value={reason}
          onChangeText={(v) => {
            setReason(v);
            clearError("reason");
          }}
          errorMessage={errors.reason ? t(errors.reason) : null}
          isRequired
          maxLength={200}
          minLines={2}
        />
        <TextInputField
          label={t("gatePass.form.destination")}
          description={t("common.optional")}
          placeholder={t("gatePass.form.destinationPlaceholder")}
          value={destination}
          onChangeText={(v) => {
            setDestination(v);
            clearError("destination");
          }}
          errorMessage={errors.destination ? t(errors.destination) : null}
          maxLength={200}
          leading={<MapPin size={18} color={muted} strokeWidth={2} />}
        />
        <DateTimeField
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
        <View className="gap-2">
          <DateTimeField
            label={t("gatePass.form.returnBy")}
            value={inAt}
            minimumDate={outAt}
            onChange={(next) => {
              setInAt(next);
              clearError("inAt");
            }}
            errorMessage={errors.inAt ? t(errors.inAt) : null}
          />
          <View
            className="flex-row flex-wrap items-center gap-2"
            accessibilityRole="radiogroup"
            accessibilityLabel={t("gatePass.form.quickDuration")}
          >
            <CalendarClock size={16} color={muted} strokeWidth={2} />
            {QUICK_HOURS.map((h) => (
              <ChoiceChip
                key={h}
                label={t("gatePass.form.hours", { count: h })}
                accessibilityLabel={t("gatePass.form.backAfter", { count: h })}
                isSelected={durationHours === h}
                onPress={() => {
                  setInAt(addHours(outAt, h));
                  clearError("inAt");
                }}
              />
            ))}
          </View>
          {durationMs > 0 ? (
            <Text variant="footnote" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
              {t("gatePass.form.summary", { from: fmt.dateTime(outAt), to: fmt.dateTime(inAt) })}
            </Text>
          ) : null}
        </View>
        <Text variant="footnote" color="muted">
          {alerts.status === "available" ? t("gatePass.form.wardenNote") : t("gatePass.form.wardenNoteNoAlerts")}
        </Text>
        {submitError ? (
          <Banner tone="danger" icon={CircleX} title={t("gatePass.form.failed")} description={submitError} />
        ) : null}
        <Button
          label={create.isPending ? t("student.gatePassRequesting") : t("gatePass.form.submit")}
          icon={Send}
          size="lg"
          isFullWidth
          isLoading={create.isPending}
          onPress={onSubmit}
        />
      </SheetScrollView>
    </Sheet>
  );
}
