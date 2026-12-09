/**
 * Leave UI pieces (web LeaveRequestsPanel, adapted):
 * - `LeaveStatusPill`: colour + icon + label.
 * - `LeaveRow`: date range, day count, reason, status; opens the detail.
 * - `LeaveRequestSheet`: native date pickers (From / To, from the
 *   property's today), reason (3–500), remarks (≤ 1000), the 90-day cap and
 *   a non-blocking overlap hint; the RPC re-checks everything.
 */
import { CircleX, Send, TriangleAlert } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import {
  Banner,
  Button,
  DateField,
  haptics,
  IconWell,
  ListRow,
  Sheet,
  SheetScrollView,
  Text,
  TextInputField,
  TonePill,
  useNotify,
} from "@/design";
import { APP_LOCALE } from "@/lib/format";
import { formatInProperty, shiftDateKey } from "@/lib/property-time";
import {
  LEAVE_MAX_DAYS,
  LEAVE_REASON_MAX,
  LEAVE_REMARKS_MAX,
  leaveDayCount,
  leaveFieldErrors,
  makeLeaveRequestSchema,
  type LeaveField,
} from "@/schemas/leave";

import { leaveVisual, overlappingLeave, type LeaveRequest } from "./model";
import { LeaveWriteError, useRequestLeave, type LeaveWriteErrorCode } from "./queries";

/** Server refusals that belong to one field (shown inline, not as a banner). */
const FIELD_BY_CODE: Partial<Record<LeaveWriteErrorCode, LeaveField>> = {
  past: "start_date",
  tooLong: "end_date",
  endBeforeStart: "end_date",
  reasonShort: "reason",
  remarksLong: "remarks",
};

/** Translated message for a failed leave request. */
export function leaveErrorMessage(error: unknown, t: (key: string) => string): string {
  if (error instanceof LeaveWriteError) return t(`leave.errors.${error.code}`);
  if (error instanceof Error && error.message) return error.message;
  return t("leave.errors.generic");
}

export function LeaveStatusPill({ status, size = "sm" }: { status: string; size?: "sm" | "md" }) {
  const { t } = useTranslation();
  const v = leaveVisual(status);
  return <TonePill tone={v.tone} icon={v.icon} label={t(v.labelKey)} size={size} />;
}

/** "8 Dec – 10 Dec 2026", or one day. Calendar keys, so no timezone shift. */
export function formatLeaveRange(start: string, end: string, locale: string): string {
  const full: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" };
  if (start === end) return formatInProperty(start, null, full, locale);
  const sameYear = start.slice(0, 4) === end.slice(0, 4);
  const from = formatInProperty(start, null, sameYear ? { day: "numeric", month: "short" } : full, locale);
  return `${from} – ${formatInProperty(end, null, full, locale)}`;
}

export function LeaveRow({ row, onPress }: { row: LeaveRequest; onPress: () => void }) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const v = leaveVisual(row.status);
  const days = leaveDayCount(row.start_date, row.end_date);
  return (
    <ListRow
      title={formatLeaveRange(row.start_date, row.end_date, locale)}
      subtitle={row.reason}
      meta={t("leave.days", { count: days })}
      leading={<IconWell icon={v.icon} tone={v.tone} size={40} shape="circle" />}
      trailing={<LeaveStatusPill status={row.status} />}
      trailingAccessibilityLabel={t(v.labelKey)}
      onPress={onPress}
    />
  );
}

export function LeaveRequestSheet({
  isOpen,
  onOpenChange,
  studentId,
  today,
  existing,
  onCreated,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  studentId: string;
  /** The property's today ("YYYY-MM-DD"). */
  today: string;
  existing: readonly LeaveRequest[];
  onCreated?: (row: LeaveRequest) => void;
}) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const notify = useNotify();
  const request = useRequestLeave(studentId);

  const [start, setStart] = useState(today);
  const [end, setEnd] = useState(today);
  const [reason, setReason] = useState("");
  const [remarks, setRemarks] = useState("");
  const [errors, setErrors] = useState<Partial<Record<LeaveField, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Fresh dates each time the sheet opens; typed text is kept until a request is sent.
  useEffect(() => {
    if (!isOpen) return;
    setStart(today);
    setEnd(today);
    setErrors({});
    setSubmitError(null);
  }, [isOpen, today]);

  const days = leaveDayCount(start, end);
  const overlap = useMemo(() => overlappingLeave(existing, start, end), [existing, start, end]);

  function clearError(field: LeaveField) {
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
    if (submitError) setSubmitError(null);
  }

  function onSubmit() {
    if (request.isPending) return;
    const parsed = makeLeaveRequestSchema(today).safeParse({ start_date: start, end_date: end, reason, remarks });
    if (!parsed.success) {
      setErrors(leaveFieldErrors(parsed.error));
      haptics.warning();
      return;
    }
    setErrors({});
    setSubmitError(null);
    request.mutate(parsed.data, {
      onSuccess: (row) => {
        haptics.success();
        notify.success(t("leave.form.sentTitle"), t("leave.form.sentBody"));
        setReason("");
        setRemarks("");
        onOpenChange(false);
        onCreated?.(row);
      },
      onError: (e) => {
        haptics.error();
        const field = e instanceof LeaveWriteError ? FIELD_BY_CODE[e.code] : undefined;
        if (field && e instanceof LeaveWriteError) {
          setErrors({ [field]: `leave.form.errors.${e.code}` });
        } else {
          setSubmitError(leaveErrorMessage(e, t));
        }
      },
    });
  }

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(next) => {
        if (!request.isPending) onOpenChange(next);
      }}
      title={t("leave.form.title")}
      description={t("leave.form.description")}
      snapPoints={["92%"]}
    >
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
        <DateField
          label={t("leave.form.from")}
          value={start}
          minimumDate={today}
          onChange={(next) => {
            // Keep the chosen length when the start moves (web: end follows a later start).
            const length = Math.max(0, leaveDayCount(start, end) - 1);
            setStart(next);
            setEnd(shiftDateKey(next, length));
            clearError("start_date");
            clearError("end_date");
          }}
          errorMessage={errors.start_date ? t(errors.start_date) : null}
        />
        <DateField
          label={t("leave.form.to")}
          value={end}
          minimumDate={start}
          maximumDate={shiftDateKey(start, LEAVE_MAX_DAYS - 1)}
          onChange={(next) => {
            setEnd(next);
            clearError("end_date");
          }}
          description={days > 0 ? t("leave.form.summary", { count: days, range: formatLeaveRange(start, end, locale) }) : undefined}
          errorMessage={errors.end_date ? t(errors.end_date, { max: LEAVE_MAX_DAYS }) : null}
        />
        {overlap ? (
          <Banner
            tone="warning"
            icon={TriangleAlert}
            title={t("leave.form.overlapTitle")}
            description={t("leave.form.overlapBody", {
              range: formatLeaveRange(overlap.start_date, overlap.end_date, locale),
              status: t(leaveVisual(overlap.status).labelKey),
            })}
          />
        ) : null}
        <TextInputField
          label={t("leave.form.reason")}
          placeholder={t("leave.form.reasonPlaceholder")}
          value={reason}
          onChangeText={(v) => {
            setReason(v);
            clearError("reason");
          }}
          errorMessage={errors.reason ? t(errors.reason, { max: LEAVE_REASON_MAX }) : null}
          isRequired
          maxLength={LEAVE_REASON_MAX}
          minLines={2}
        />
        <TextInputField
          label={t("leave.form.remarks")}
          description={t("common.optional")}
          placeholder={t("leave.form.remarksPlaceholder")}
          value={remarks}
          onChangeText={(v) => {
            setRemarks(v);
            clearError("remarks");
          }}
          errorMessage={errors.remarks ? t(errors.remarks, { max: LEAVE_REMARKS_MAX }) : null}
          maxLength={LEAVE_REMARKS_MAX}
          minLines={2}
        />
        <Text variant="footnote" color="muted">
          {t("leave.form.note")}
        </Text>
        {submitError ? (
          <Banner tone="danger" icon={CircleX} title={t("leave.form.failed")} description={submitError} />
        ) : null}
        <Button
          label={request.isPending ? t("leave.form.submitting") : t("leave.form.submit")}
          icon={Send}
          size="lg"
          isFullWidth
          isLoading={request.isPending}
          onPress={onSubmit}
        />
      </SheetScrollView>
    </Sheet>
  );
}
