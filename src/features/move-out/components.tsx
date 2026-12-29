/**
 * Move-out notice UI (web src/components/students/GiveNotice.tsx):
 * - `NoticeStatusCard`: the submitted notice (notice date, proposed move-out,
 *   reason, remarks) and web's "awaiting review" explanation; also the
 *   inspection stage that follows.
 * - `GiveNoticeSheet`: native date picker from the earliest allowed date
 *   (today, notice period, lock-in), reason (3–500), remarks (≤ 1000), and a
 *   final confirmation (a notice can be submitted once and cannot be
 *   withdrawn in the app).
 * - `MoveOutHomeCard`: Home summary once a notice exists.
 */
import { CalendarClock, ChevronRight, CircleX, ClipboardCheck, DoorOpen, Send } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  appAlert,
  Banner,
  Button,
  Card,
  DateField,
  haptics,
  IconWell,
  Sheet,
  SheetScrollView,
  Text,
  TextInputField,
  TonePill,
  useNotify,
} from "@/design";
import { APP_LOCALE, useFormatters } from "@/lib/format";
import { formatInProperty } from "@/lib/property-time";
import {
  giveNoticeFieldErrors,
  makeGiveNoticeSchema,
  NOTICE_REASON_MAX,
  NOTICE_REMARKS_MAX,
  type GiveNoticeField,
} from "@/schemas/move-out";
import type { StatusTone } from "@/theme/status";
import { useCSSColor } from "@/theme/use-theme-colors";

import { GiveNoticeError, useGiveNotice, type GiveNoticeErrorCode, type MoveOutNotice } from "./queries";

export function noticeErrorMessage(error: unknown, t: (key: string, o?: Record<string, unknown>) => string): string {
  if (error instanceof GiveNoticeError) return t(`moveOut.errors.${error.code}`, { date: error.earliest ?? "" });
  if (error instanceof Error && error.message) return error.message;
  return t("moveOut.errors.generic");
}

export function fullDate(key: string, locale: string): string {
  return formatInProperty(key, null, { day: "numeric", month: "long", year: "numeric" }, locale);
}

type StageVisual = { tone: StatusTone; labelKey: string; icon: typeof CalendarClock };

/** Allocation stage → colour + icon + label. */
export function stayStage(status: string): StageVisual | null {
  switch (status) {
    case "NOTICE_GIVEN":
      return { tone: "warning", labelKey: "moveOut.stage.noticeGiven", icon: CalendarClock };
    case "MOVE_OUT_INSPECTION":
      return { tone: "info", labelKey: "moveOut.stage.inspection", icon: ClipboardCheck };
    default:
      return null;
  }
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View className="min-w-0 flex-1 gap-0.5" accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="caption1" color="muted">
        {label}
      </Text>
      <Text variant="subhead" className="font-medium">
        {value}
      </Text>
    </View>
  );
}

export function NoticeStatusCard({ notice, timeZone }: { notice: MoveOutNotice; timeZone: string }) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const fmt = useFormatters(timeZone);
  const stage = stayStage(notice.status);
  if (!stage) return null;
  return (
    <Card className="gap-4">
      <View className="flex-row items-center gap-3">
        <IconWell icon={stage.icon} tone={stage.tone} size={44} />
        <View className="min-w-0 flex-1 gap-1">
          <Text variant="headline">{t("moveOut.status.title")}</Text>
          <TonePill tone={stage.tone} icon={stage.icon} label={t(stage.labelKey)} />
        </View>
      </View>
      <View className="flex-row gap-4">
        <Fact
          label={t("moveOut.status.noticeDate")}
          value={notice.notice_given_at ? fmt.date(notice.notice_given_at) : "—"}
        />
        <Fact
          label={t("moveOut.status.proposed")}
          value={notice.requested_move_out_date ? fullDate(notice.requested_move_out_date, locale) : "—"}
        />
      </View>
      <Fact label={t("moveOut.status.reason")} value={notice.notice_reason ?? "—"} />
      {notice.notice_remarks ? <Fact label={t("moveOut.status.remarks")} value={notice.notice_remarks} /> : null}
      <Text variant="footnote" color="muted">
        {notice.status === "MOVE_OUT_INSPECTION" ? t("moveOut.status.inspectionBody") : t("moveOut.status.reviewBody")}
      </Text>
      <Text variant="footnote" color="muted">
        {t("moveOut.status.changes")}
      </Text>
    </Card>
  );
}

const FIELD_BY_CODE: Partial<Record<GiveNoticeErrorCode, GiveNoticeField>> = {
  tooEarly: "requested_move_out_date",
  reasonShort: "reason",
  remarksLong: "remarks",
};

export function GiveNoticeSheet({
  isOpen,
  onOpenChange,
  allocationId,
  earliest,
  noticePeriodDays,
  lockInUntil,
  onSubmitted,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  allocationId: string;
  /** Earliest allowed move-out day ("YYYY-MM-DD"). */
  earliest: string;
  noticePeriodDays: number;
  lockInUntil: string | null;
  onSubmitted?: () => void;
}) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const notify = useNotify();
  const give = useGiveNotice();

  const [date, setDate] = useState(earliest);
  const [reason, setReason] = useState("");
  const [remarks, setRemarks] = useState("");
  const [errors, setErrors] = useState<Partial<Record<GiveNoticeField, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setDate(earliest);
    setErrors({});
    setSubmitError(null);
  }, [isOpen, earliest]);

  function clearError(field: GiveNoticeField) {
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
    if (submitError) setSubmitError(null);
  }

  function send(input: { requested_move_out_date: string; reason: string; remarks: string }) {
    give.mutate(
      { ...input, allocationId },
      {
        onSuccess: () => {
          haptics.success();
          notify.success(t("moveOut.form.sentTitle"), t("moveOut.form.sentBody"));
          setReason("");
          setRemarks("");
          onOpenChange(false);
          onSubmitted?.();
        },
        onError: (e) => {
          haptics.error();
          const field = e instanceof GiveNoticeError ? FIELD_BY_CODE[e.code] : undefined;
          if (field && e instanceof GiveNoticeError) {
            if (e.code === "tooEarly" && e.earliest) setDate(e.earliest);
            setErrors({ [field]: `moveOut.form.errors.${e.code}` });
          } else {
            setSubmitError(noticeErrorMessage(e, t));
          }
        },
      },
    );
  }

  function onSubmit() {
    if (give.isPending) return;
    const parsed = makeGiveNoticeSchema(earliest).safeParse({ requested_move_out_date: date, reason, remarks });
    if (!parsed.success) {
      setErrors(giveNoticeFieldErrors(parsed.error));
      haptics.warning();
      return;
    }
    setErrors({});
    setSubmitError(null);
    haptics.warning();
    // A notice is submitted once and cannot be withdrawn in the app: confirm first.
    appAlert(
      t("moveOut.confirm.title"),
      t("moveOut.confirm.body", { date: fullDate(parsed.data.requested_move_out_date, locale) }),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("moveOut.confirm.submit"), style: "destructive", onPress: () => send(parsed.data) },
      ],
    );
  }

  const earliestHint =
    noticePeriodDays > 0
      ? t("moveOut.form.earliestWithPeriod", { date: fullDate(earliest, locale), count: noticePeriodDays })
      : t("moveOut.form.earliest", { date: fullDate(earliest, locale) });

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(next) => {
        if (!give.isPending) onOpenChange(next);
      }}
      title={t("moveOut.form.title")}
      description={t("moveOut.form.description")}
      snapPoints={["92%"]}
    >
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
        <DateField
          label={t("moveOut.form.date")}
          value={date}
          minimumDate={earliest}
          onChange={(next) => {
            setDate(next);
            clearError("requested_move_out_date");
          }}
          description={earliestHint}
          errorMessage={
            errors.requested_move_out_date
              ? t(errors.requested_move_out_date, { date: fullDate(date > earliest ? date : earliest, locale) })
              : null
          }
        />
        {lockInUntil && lockInUntil >= earliest ? (
          <Text variant="footnote" color="muted">
            {t("moveOut.form.lockIn", { date: fullDate(lockInUntil, locale) })}
          </Text>
        ) : null}
        <TextInputField
          label={t("moveOut.form.reason")}
          placeholder={t("moveOut.form.reasonPlaceholder")}
          value={reason}
          onChangeText={(v) => {
            setReason(v);
            clearError("reason");
          }}
          errorMessage={errors.reason ? t(errors.reason, { max: NOTICE_REASON_MAX }) : null}
          isRequired
          maxLength={NOTICE_REASON_MAX}
          minLines={2}
        />
        <TextInputField
          label={t("moveOut.form.remarks")}
          description={t("common.optional")}
          value={remarks}
          onChangeText={(v) => {
            setRemarks(v);
            clearError("remarks");
          }}
          errorMessage={errors.remarks ? t(errors.remarks, { max: NOTICE_REMARKS_MAX }) : null}
          maxLength={NOTICE_REMARKS_MAX}
          minLines={2}
        />
        <Text variant="footnote" color="muted">
          {t("moveOut.form.note")}
        </Text>
        {submitError ? (
          <Banner tone="danger" icon={CircleX} title={t("moveOut.form.failed")} description={submitError} />
        ) : null}
        <Button
          label={give.isPending ? t("moveOut.form.submitting") : t("moveOut.form.submit")}
          icon={Send}
          size="lg"
          isFullWidth
          isLoading={give.isPending}
          onPress={onSubmit}
        />
      </SheetScrollView>
    </Sheet>
  );
}

/** Home: shown once a notice exists (web MoveOutNoticeStatusCard, condensed). */
export function MoveOutHomeCard({ notice, onPress }: { notice: MoveOutNotice; onPress: () => void }) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const chevron = useCSSColor("mutedForeground");
  const stage = stayStage(notice.status);
  if (!stage) return null;
  const date = notice.requested_move_out_date ? fullDate(notice.requested_move_out_date, locale) : "—";
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={`${t("moveOut.status.title")}, ${t(stage.labelKey)}, ${t("moveOut.status.proposed")}: ${date}`}
      accessibilityHint={t("moveOut.home.hint")}
    >
      <View className="flex-row items-center gap-3">
        <IconWell icon={DoorOpen} tone={stage.tone} size={36} />
        <View className="min-w-0 flex-1 gap-1">
          <Text variant="headline" numberOfLines={2}>
            {t("moveOut.status.title")}
          </Text>
          <Text variant="footnote" color="muted">
            {t("moveOut.home.proposed", { date })}
          </Text>
        </View>
        <TonePill tone={stage.tone} icon={stage.icon} label={t(stage.labelKey)} />
        <ChevronRight size={18} color={chevron} strokeWidth={2} />
      </View>
    </Card>
  );
}
