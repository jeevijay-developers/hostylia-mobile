/**
 * One status change (web ComplaintStatusDialog, as a bottom sheet):
 * - Start working (IN_PROGRESS): a confirmation ("moves from Open to In progress").
 * - Resolve (RESOLVED): the resolution summary is required (3–2000
 *   characters, the DB trigger checks again); the student sees it.
 * - Reopen override (Hostel Admin, RESOLVED / CLOSED): a reason of 10–1000
 *   characters, then a second confirmation, because it is an exceptional,
 *   audited action outside the student's 48-hour window.
 * The sheet stays open on failure with the error inline; success closes it
 * with the success haptic. Nothing is optimistic. Assign lives in its own
 * sheet (ComplaintAssignSheet: Hostel Admin, B22, warden picker).
 */
import { CheckCheck, CircleAlert, Play, RotateCcw } from "lucide-react-native";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Banner, Button, haptics, Sheet, Text, TextInputField, useNotify } from "@/design";
import {
  REOPEN_OVERRIDE_REASON_MAX,
  RESOLUTION_SUMMARY_MAX,
  reopenOverrideReasonSchema,
  resolutionSummarySchema,
} from "@/schemas/complaint";

import type { StaffRole } from "../../staff-scope";
import { staffComplaintErrorKey, staffStatusVisual, type StaffComplaint } from "../model";
import { useReopenOverride, useSetComplaintStatus } from "../mutations";

export type StatusSheetTarget = "IN_PROGRESS" | "RESOLVED" | "REOPENED";

export interface StatusSheetRequest {
  complaint: Pick<StaffComplaint, "id" | "complaint_number" | "title" | "status">;
  target: StatusSheetTarget;
}

export function ComplaintStatusSheet({
  request,
  role,
  onClose,
}: {
  request: StatusSheetRequest | null;
  role: StaffRole;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const setStatus = useSetComplaintStatus(role);
  const reopen = useReopenOverride();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isConfirmingReopen, setConfirmingReopen] = useState(false);

  useEffect(() => {
    if (request) {
      setText("");
      setError(null);
      setConfirmingReopen(false);
    }
  }, [request]);

  const isBusy = setStatus.isPending || reopen.isPending;
  const target = request?.target ?? null;
  const close = () => {
    if (!isBusy) onClose();
  };

  const fail = (e: unknown) => {
    haptics.error();
    setConfirmingReopen(false);
    setError(t(staffComplaintErrorKey(e, "staffComplaints.errors.generic")));
  };

  const run = () => {
    if (!request || isBusy) return;
    setError(null);
    const { complaint } = request;
    if (request.target === "REOPENED") {
      const parsed = reopenOverrideReasonSchema.safeParse(text);
      if (!parsed.success) {
        haptics.warning();
        setError(t(parsed.error.issues[0]?.message ?? "staffComplaints.errors.reasonRequired"));
        return;
      }
      if (!isConfirmingReopen) {
        setConfirmingReopen(true);
        return;
      }
      reopen.mutate(
        { complaintId: complaint.id, reason: parsed.data },
        {
          onSuccess: () => {
            haptics.success();
            notify.success(t("staffComplaints.done.reopened"));
            onClose();
          },
          onError: fail,
        },
      );
      return;
    }
    if (request.target === "RESOLVED") {
      const parsed = resolutionSummarySchema.safeParse(text);
      if (!parsed.success) {
        haptics.warning();
        setError(t(parsed.error.issues[0]?.message ?? "staffComplaints.errors.summaryRequired"));
        return;
      }
    }
    const move = request.target;
    setStatus.mutate(
      { complaint, target: move, summary: move === "RESOLVED" ? text : undefined },
      {
        onSuccess: () => {
          haptics.success();
          notify.success(t(move === "RESOLVED" ? "staffComplaints.done.resolved" : "staffComplaints.done.started"));
          onClose();
        },
        onError: fail,
      },
    );
  };

  const fromLabel = request ? t(staffStatusVisual(request.complaint.status).labelKey) : "";
  const title =
    target === "IN_PROGRESS"
      ? t("staffComplaints.sheet.startTitle")
      : target === "RESOLVED"
        ? t("staffComplaints.sheet.resolveTitle")
        : isConfirmingReopen
          ? t("staffComplaints.sheet.reopenConfirmTitle", { number: request?.complaint.complaint_number ?? "" })
          : t("staffComplaints.sheet.reopenTitle");
  const confirmLabel =
    target === "IN_PROGRESS"
      ? t("staffComplaints.actions.start")
      : target === "RESOLVED"
        ? t("staffComplaints.actions.markResolved")
        : isConfirmingReopen
          ? t("staffComplaints.actions.confirmReopen")
          : t("staffComplaints.actions.continue");
  const confirmIcon = target === "IN_PROGRESS" ? Play : target === "RESOLVED" ? CheckCheck : RotateCcw;

  return (
    <Sheet
      isOpen={request !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={title}
      description={request ? `${request.complaint.complaint_number} · ${request.complaint.title}` : undefined}
      hasCloseButton={!isBusy}
      footer={
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button
              label={isConfirmingReopen ? t("staffComplaints.actions.back") : t("common.cancel")}
              variant="secondary"
              isFullWidth
              isDisabled={isBusy}
              onPress={() => (isConfirmingReopen ? setConfirmingReopen(false) : close())}
            />
          </View>
          <View className="flex-1">
            <Button
              label={confirmLabel}
              icon={confirmIcon}
              variant={target === "REOPENED" && isConfirmingReopen ? "danger" : "primary"}
              isFullWidth
              isLoading={isBusy}
              haptic="impact"
              onPress={run}
            />
          </View>
        </View>
      }
    >
      <View className="gap-3 pb-2">
        {target === "IN_PROGRESS" ? (
          <Text variant="body" color="muted">
            {t("staffComplaints.sheet.startBody", { from: fromLabel })}
          </Text>
        ) : null}
        {target === "RESOLVED" ? (
          <>
            <Text variant="subhead" color="muted">
              {t("staffComplaints.sheet.resolveBody")}
            </Text>
            <TextInputField
              label={t("staffComplaints.sheet.summaryLabel")}
              placeholder={t("staffComplaints.sheet.summaryPlaceholder")}
              value={text}
              onChangeText={(v) => {
                setText(v);
                if (error) setError(null);
              }}
              maxLength={RESOLUTION_SUMMARY_MAX}
              minLines={4}
              multiline
              isRequired
              isDisabled={isBusy}
              errorMessage={error}
            />
          </>
        ) : null}
        {target === "REOPENED" ? (
          isConfirmingReopen ? (
            <Banner
              tone="warning"
              icon={RotateCcw}
              description={t("staffComplaints.sheet.reopenConfirmBody", {
                number: request?.complaint.complaint_number ?? "",
              })}
            />
          ) : (
            <>
              <Text variant="subhead" color="muted">
                {t("staffComplaints.sheet.reopenBody")}
              </Text>
              <TextInputField
                label={t("staffComplaints.sheet.reasonLabel")}
                placeholder={t("staffComplaints.sheet.reasonPlaceholder")}
                value={text}
                onChangeText={(v) => {
                  setText(v);
                  if (error) setError(null);
                }}
                maxLength={REOPEN_OVERRIDE_REASON_MAX}
                minLines={4}
                multiline
                isRequired
                isDisabled={isBusy}
                errorMessage={error}
              />
            </>
          )
        ) : null}
        {error && (target === "IN_PROGRESS" || isConfirmingReopen) ? (
          <Banner tone="danger" icon={CircleAlert} description={error} />
        ) : null}
      </View>
    </Sheet>
  );
}
