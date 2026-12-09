/**
 * Student detail action sheets (web StudentStatusActions, StaffGiveNoticeDialog,
 * ConfirmAdmissionButton). Each one:
 * - validates locally with the same rules the server applies (UX only),
 * - sends one request through the server path (RPC / Edge Function) and keeps
 *   the sheet open on failure with the message inline,
 * - shows success only after the server answered (toast with haptic).
 */
import { CircleCheck, CircleX, ExternalLink, Link2, RotateCcw, ShieldCheck, Undo2 } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Banner,
  Button,
  DateField,
  haptics,
  KeyValueRow,
  Sheet,
  SheetScrollView,
  SkeletonText,
  Text,
  TextInputField,
  useNotify,
} from "@/design";
import { isNotDeployedError } from "@/lib/db.pending";
import { useFormatters } from "@/lib/format";
import { DEFAULT_PROPERTY_TZ, propertyToday } from "@/lib/property-time";

import {
  earliestNoticeDate,
  rejectReasonSchema,
  reviewMoves,
  reviewTarget,
  staffNoticeSchema,
  studentStatusLabel,
  type ReviewMove,
} from "../model";
import { errorCode, studentActionError, useConfirmAdmission, useSetReviewStatus, useStaffGiveNotice } from "../mutations";
import { useNoticeTerms, type StudentsScope } from "../queries";

const MOVE_ICON: Readonly<Record<ReviewMove, typeof CircleCheck>> = {
  VERIFY: ShieldCheck,
  UNVERIFY: Undo2,
  REJECT: CircleX,
  RESTORE: RotateCcw,
};

// ─── Change status ──────────────────────────────────────────────────────────

export function ChangeStatusSheet({
  isOpen,
  onOpenChange,
  student,
  hasBedHolding,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  student: { id: string; fullName: string; status: string };
  /** A bed-holding stay blocks a rejection (the RPC refuses it too). */
  hasBedHolding: boolean;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const mutation = useSetReviewStatus();
  const resetMutation = mutation.reset;
  const [isRejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | null>(null);
  const [sent, setSent] = useState<ReviewMove | null>(null);
  const moves = reviewMoves(student.status);

  useEffect(() => {
    if (isOpen) {
      setRejecting(false);
      setReason("");
      setReasonError(null);
      setSent(null);
      resetMutation();
    }
  }, [isOpen, resetMutation]);

  const run = (move: ReviewMove, why: string | null) => {
    if (mutation.isPending) return;
    setSent(move);
    if (move === "REJECT") haptics.warning();
    mutation.mutate(
      { studentId: student.id, status: reviewTarget(move), reason: why },
      {
        onSuccess: () => {
          notify.success(t(`staffStudents.review.done.${move}`), student.fullName);
          onOpenChange(false);
        },
        onError: () => haptics.error(),
      },
    );
  };

  const confirmReject = () => {
    const parsed = rejectReasonSchema.safeParse(reason);
    if (!parsed.success) {
      setReasonError(t(parsed.error.issues[0]?.message ?? "staffStudents.errors.rejectReasonShort"));
      haptics.warning();
      return;
    }
    run("REJECT", parsed.data);
  };

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("staffStudents.review.title")}
      description={t("staffStudents.review.current", { status: studentStatusLabel(t, student.status) })}
      snapPoints={["75%"]}
    >
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
        {moves.length === 0 ? <Banner tone="info" description={t("staffStudents.review.none")} /> : null}
        {!isRejecting ? (
          <View className="gap-3">
            {moves.map((move) => (
              <View key={move} className="gap-1">
                <Button
                  label={t(`staffStudents.review.moves.${move}`)}
                  icon={MOVE_ICON[move]}
                  variant={move === "VERIFY" ? "primary" : move === "REJECT" ? "danger-soft" : "secondary"}
                  size="lg"
                  isFullWidth
                  isLoading={mutation.isPending && sent === move}
                  isDisabled={mutation.isPending || (move === "REJECT" && hasBedHolding)}
                  onPress={() => (move === "REJECT" ? setRejecting(true) : run(move, null))}
                />
                <Text variant="footnote" color="muted" className="px-1">
                  {move === "REJECT" && hasBedHolding
                    ? t("staffStudents.review.rejectBlocked")
                    : t(`staffStudents.review.hints.${move}`)}
                </Text>
              </View>
            ))}
          </View>
        ) : (
          <View className="gap-4">
            <Banner tone="warning" description={t("staffStudents.review.rejectNotice")} />
            <TextInputField
              label={t("staffStudents.review.reasonLabel")}
              placeholder={t("staffStudents.review.reasonPlaceholder")}
              value={reason}
              onChangeText={(v) => {
                setReason(v);
                if (reasonError) setReasonError(null);
              }}
              errorMessage={reasonError}
              minLines={3}
              maxLength={500}
              isRequired
            />
            <Button
              label={t("staffStudents.review.confirmReject")}
              icon={CircleX}
              variant="danger"
              size="lg"
              isFullWidth
              isLoading={mutation.isPending}
              isDisabled={mutation.isPending}
              onPress={confirmReject}
            />
            <Button
              label={t("common.back")}
              variant="ghost"
              isFullWidth
              isDisabled={mutation.isPending}
              onPress={() => setRejecting(false)}
            />
          </View>
        )}
        {mutation.isError ? (
          <Banner tone="danger" title={t("staffStudents.review.failed")} description={studentActionError(t, mutation.error)} />
        ) : null}
      </SheetScrollView>
    </Sheet>
  );
}

// ─── Give notice ────────────────────────────────────────────────────────────

export function GiveNoticeSheet({
  isOpen,
  onOpenChange,
  scope,
  allocationId,
  studentName,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  scope: StudentsScope;
  allocationId: string;
  studentName: string;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  // Every date here is a calendar date ("YYYY-MM-DD"): format it on UTC so it never shifts a day.
  const fmt = useFormatters("UTC");
  const terms = useNoticeTerms(scope, isOpen ? allocationId : null);
  const mutation = useStaffGiveNotice();
  const resetMutation = mutation.reset;
  const [date, setDate] = useState("");
  const [reason, setReason] = useState("");
  const [remarks, setRemarks] = useState("");
  const [errors, setErrors] = useState<{ date?: string; reason?: string; remarks?: string }>({});

  // fn_staff_give_notice computes "today" in IST, so the earliest date does too.
  const todayIst = propertyToday(DEFAULT_PROPERTY_TZ);
  const earliest = terms.data
    ? earliestNoticeDate(todayIst, terms.data.notice_period_days, terms.data.lock_in_until)
    : null;

  useEffect(() => {
    if (isOpen) {
      setReason("");
      setRemarks("");
      setErrors({});
      setDate("");
      resetMutation();
    }
  }, [isOpen, resetMutation]);

  useEffect(() => {
    if (isOpen && earliest && !date) setDate(earliest);
  }, [isOpen, earliest, date]);

  const isActive = terms.data?.status === "ACTIVE";

  const submit = () => {
    if (!earliest || mutation.isPending) return;
    const parsed = staffNoticeSchema.safeParse({ date, reason, remarks });
    const next: typeof errors = {};
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (field === "date" || field === "reason" || field === "remarks") next[field] ??= t(issue.message);
      }
    }
    if (!next.date && date < earliest) {
      next.date = t("staffStudents.notice.errors.tooEarly", { date: fmt.date(earliest) });
    }
    setErrors(next);
    if (!parsed.success || Object.keys(next).length > 0) {
      haptics.warning();
      return;
    }
    haptics.impact();
    mutation.mutate(
      { allocationId, date: parsed.data.date, reason: parsed.data.reason, remarks: parsed.data.remarks },
      {
        onSuccess: () => {
          notify.success(t("staffStudents.notice.done"), studentName);
          onOpenChange(false);
        },
        onError: () => haptics.error(),
      },
    );
  };

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("staffStudents.notice.title")}
      description={t("staffStudents.notice.description", { name: studentName })}
      snapPoints={["90%"]}
    >
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
        {terms.isLoading ? (
          <View accessible accessibilityLabel={t("common.loading")} className="gap-2">
            <SkeletonText lines={3} />
          </View>
        ) : terms.isError ? (
          <Banner
            tone="danger"
            title={t("staffStudents.notice.termsFailed")}
            action={{ label: t("common.retry"), onPress: () => void terms.refetch() }}
          />
        ) : !isActive ? (
          <Banner tone="info" description={t("staffStudents.notice.notActive")} />
        ) : (
          <>
            <View className="overflow-hidden rounded-2xl border border-border bg-card px-4" style={{ borderCurve: "continuous" }}>
              <KeyValueRow
                label={t("staffStudents.notice.period")}
                value={t("staffStudents.notice.days", { count: terms.data?.notice_period_days ?? 0 })}
              />
              <KeyValueRow
                label={t("staffStudents.notice.lockIn")}
                value={terms.data?.lock_in_until ? fmt.date(terms.data.lock_in_until) : "—"}
                hasDivider
              />
              <KeyValueRow
                label={t("staffStudents.notice.earliest")}
                value={earliest ? fmt.date(earliest) : "—"}
                isStrong
                hasDivider
              />
            </View>
            <DateField
              label={t("staffStudents.notice.date")}
              value={date}
              onChange={(v) => {
                setDate(v);
                if (errors.date) setErrors((e) => ({ ...e, date: undefined }));
              }}
              minimumDate={earliest ?? undefined}
              description={t("staffStudents.notice.dateHint")}
              errorMessage={errors.date}
            />
            <TextInputField
              label={t("staffStudents.notice.reason")}
              value={reason}
              onChangeText={(v) => {
                setReason(v);
                if (errors.reason) setErrors((e) => ({ ...e, reason: undefined }));
              }}
              errorMessage={errors.reason}
              minLines={3}
              maxLength={500}
              isRequired
            />
            <TextInputField
              label={t("staffStudents.notice.remarks")}
              description={t("staffStudents.notice.remarksHint")}
              value={remarks}
              onChangeText={(v) => {
                setRemarks(v);
                if (errors.remarks) setErrors((e) => ({ ...e, remarks: undefined }));
              }}
              errorMessage={errors.remarks}
              minLines={2}
              maxLength={1000}
            />
            {mutation.isError ? (
              <Banner tone="danger" title={t("staffStudents.notice.failed")} description={studentActionError(t, mutation.error)} />
            ) : null}
            <Button
              label={t("staffStudents.notice.submit")}
              size="lg"
              isFullWidth
              isLoading={mutation.isPending}
              isDisabled={mutation.isPending || !earliest}
              onPress={submit}
            />
          </>
        )}
      </SheetScrollView>
    </Sheet>
  );
}

// ─── Confirm & link account (B5) ────────────────────────────────────────────

export function LinkAccountSheet({
  isOpen,
  onOpenChange,
  student,
  onContinueOnWeb,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  student: { id: string; fullName: string; phone: string | null; email: string | null };
  onContinueOnWeb: () => void;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const mutation = useConfirmAdmission();
  const resetMutation = mutation.reset;

  useEffect(() => {
    if (isOpen) resetMutation();
  }, [isOpen, resetMutation]);

  const confirm = () => {
    if (mutation.isPending) return;
    mutation.mutate(student.id, {
      onSuccess: (res) => {
        if (res.alreadyLinked) notify.info(t("staffStudents.link.already"), student.fullName);
        else notify.success(t("staffStudents.link.done"), student.fullName);
        onOpenChange(false);
      },
      onError: () => haptics.error(),
    });
  };

  const notDeployed = mutation.isError && isNotDeployedError(mutation.error);
  // SEC-1: several verified accounts match (pick one on web), or the matched
  // account's membership is suspended (restore it on web, then confirm again).
  const failedCode = mutation.isError ? errorCode(mutation.error) : null;
  const isAmbiguous = failedCode === "ACCOUNT_AMBIGUOUS";
  const needsWeb = isAmbiguous || failedCode === "MEMBERSHIP_BLOCKED";

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("staffStudents.link.title")}
      description={t("staffStudents.link.description")}
    >
      <View className="gap-4 pb-2">
        <View className="overflow-hidden rounded-2xl border border-border bg-card px-4" style={{ borderCurve: "continuous" }}>
          <KeyValueRow label={t("warden.studentDetail.phone")} value={student.phone ?? "—"} />
          <KeyValueRow label={t("warden.studentDetail.email")} value={student.email ?? "—"} hasDivider />
        </View>
        <Text variant="footnote" color="muted">
          {t("staffStudents.link.body")}
        </Text>
        {mutation.isError ? (
          <Banner tone="danger" title={t("staffStudents.link.failed")} description={studentActionError(t, mutation.error)} />
        ) : null}
        {needsWeb && !notDeployed ? (
          <Button label={t("shell.continueOnWeb")} icon={ExternalLink} variant="secondary" isFullWidth onPress={onContinueOnWeb} />
        ) : null}
        {notDeployed ? (
          <Button label={t("shell.continueOnWeb")} icon={ExternalLink} variant="secondary" isFullWidth onPress={onContinueOnWeb} />
        ) : isAmbiguous ? null : (
          <Button
            label={t("staffStudents.link.confirm")}
            icon={Link2}
            size="lg"
            isFullWidth
            haptic="impact"
            isLoading={mutation.isPending}
            isDisabled={mutation.isPending}
            onPress={confirm}
          />
        )}
      </View>
    </Sheet>
  );
}
