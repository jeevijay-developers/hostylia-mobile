/**
 * Student detail KYC tab (web StudentKycTab): the student's documents with
 * their review state; tap opens the viewer (signed URL, reviewer's session).
 * A PENDING document can be approved (swipe right) or rejected with a reason
 * (swipe left / review sheet) through `fn_decide_kyc_document`, one decision
 * per document at a time.
 */
import { Check, CircleAlert, CircleX, Eye, FileBadge, Hourglass, ShieldCheck, X } from "lucide-react-native";
import { Fragment, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import { LoadErrorState } from "@/components/LoadErrorState";
import {
  Button,
  Card,
  EmptyState,
  IconWell,
  ListRow,
  ListSeparator,
  SkeletonListRow,
  TonePill,
  useNotify,
  type SwipeAction,
} from "@/design";
import { DecisionSheet, type Decision } from "@/features/approvals/DecisionSheet";
import { kycTypeLabel } from "@/features/student/kyc/rules";
import { useFormatters } from "@/lib/format";
import type { StatusTone } from "@/theme/status";
import { useThemeColors } from "@/theme/use-theme-colors";

import { KycDocumentViewer } from "../../kyc/KycDocumentViewer";
import { kycDecisionMessageKey, useDecideKycDocument } from "../../kyc/queries";
import type { StudentKycDoc } from "../queries";

const DOC_VISUAL: Readonly<Record<string, { tone: StatusTone; icon: typeof Check }>> = {
  VERIFIED: { tone: "success", icon: ShieldCheck },
  PENDING: { tone: "info", icon: Hourglass },
  REJECTED: { tone: "danger", icon: CircleX },
};

export function StudentKycSection({
  student,
  docs,
  isLoading,
  error,
  onRetry,
  canReview,
}: {
  student: { id: string; fullName: string; admissionNumber: string };
  docs: readonly StudentKycDoc[];
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  canReview: boolean;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const notify = useNotify();
  const colors = useThemeColors();
  const { decide, isBusy } = useDecideKycDocument();
  const [target, setTarget] = useState<{ doc: StudentKycDoc; decision: Decision | null } | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [viewer, setViewer] = useState<StudentKycDoc | null>(null);

  const send = (doc: StudentKycDoc, decision: Decision, reason: string, fromSheet: boolean) => {
    setSheetError(null);
    void (async () => {
      try {
        const res = await decide({
          documentId: doc.id,
          ownerId: student.id,
          decision: decision === "approve" ? "VERIFIED" : "REJECTED",
          reason,
        });
        if (res === "ignored") return;
        notify.success(
          decision === "approve" ? t("approvals.kyc.approved") : t("approvals.kyc.rejected"),
          kycTypeLabel(t, doc.document_type),
        );
        if (fromSheet) setTarget(null);
      } catch (e) {
        const message = t(kycDecisionMessageKey(e));
        if (fromSheet) setSheetError(message);
        else notify.error(t("warden.kyc.approveFailed"), message);
      }
    })();
  };

  if (isLoading) {
    return (
      <Card padded={false}>
        <View accessible accessibilityLabel={t("common.loading")}>
          <SkeletonListRow />
          <ListSeparator isInset />
          <SkeletonListRow />
        </View>
      </Card>
    );
  }
  if (error) {
    return (
      <Card padded={false}>
        <LoadErrorState
          error={error}
          title={t("staffStudents.detail.sectionError")}
          onRetry={onRetry}
          where="StudentKycSection"
        />
      </Card>
    );
  }

  return (
    <>
      <Card padded={false}>
        {docs.length === 0 ? (
          <EmptyState icon={FileBadge} title={t("warden.studentDetail.noDocuments")} isCompact />
        ) : (
          docs.map((doc, i) => {
            const visual = DOC_VISUAL[doc.verification_status] ?? DOC_VISUAL.PENDING;
            const statusLabel = t(`staffStudents.kyc.status.${doc.verification_status}`, {
              defaultValue: doc.verification_status,
            });
            const busy = isBusy(doc.id);
            const reviewable = canReview && doc.verification_status === "PENDING" && !busy;
            const approve: SwipeAction = {
              key: "approve",
              label: t("approvals.approve"),
              icon: Check,
              tone: "success",
              onPress: (close) => {
                close();
                send(doc, "approve", "", false);
              },
            };
            const reject: SwipeAction = {
              key: "reject",
              label: t("approvals.reject"),
              icon: X,
              tone: "danger",
              onPress: (close) => {
                close();
                setSheetError(null);
                setTarget({ doc, decision: "reject" });
              },
            };
            return (
              <Fragment key={doc.id}>
                {i > 0 ? <ListSeparator isInset /> : null}
                <ListRow
                  title={kycTypeLabel(t, doc.document_type)}
                  subtitle={
                    doc.verification_status === "REJECTED" && doc.rejection_reason
                      ? t("warden.studentDetail.rejectionReason", { reason: doc.rejection_reason })
                      : (doc.original_filename ?? undefined)
                  }
                  meta={t("approvals.submitted", { date: fmt.dayMonth(doc.created_at) })}
                  leading={<IconWell icon={FileBadge} tone={visual.tone} size={40} shape="circle" />}
                  trailing={
                    busy ? (
                      <ActivityIndicator color={colors.mutedForeground} />
                    ) : (
                      <TonePill tone={visual.tone} icon={visual.icon} label={statusLabel} size="sm" />
                    )
                  }
                  trailingAccessibilityLabel={busy ? t("staffKyc.saving") : statusLabel}
                  onPress={() => {
                    if (canReview && doc.verification_status === "PENDING") {
                      setSheetError(null);
                      setTarget({ doc, decision: null });
                    } else {
                      setViewer(doc);
                    }
                  }}
                  accessibilityHint={reviewable ? t("approvals.swipeHint") : t("staffKyc.viewHint")}
                  leadingActions={reviewable ? [approve] : undefined}
                  trailingActions={reviewable ? [reject] : undefined}
                  isDisabled={busy}
                />
              </Fragment>
            );
          })
        )}
      </Card>

      <DecisionSheet
        isOpen={target !== null}
        onOpenChange={(open) => {
          if (!open) setTarget(null);
        }}
        title={t("approvals.kyc.sheetTitle")}
        summary={
          target
            ? [
                { label: t("approvals.fields.student"), value: student.fullName },
                { label: t("approvals.fields.admission"), value: student.admissionNumber },
                { label: t("approvals.fields.document"), value: kycTypeLabel(t, target.doc.document_type) },
              ]
            : []
        }
        extra={
          target ? (
            <Button
              label={t("staffKyc.viewDocument")}
              icon={Eye}
              variant="secondary"
              isFullWidth
              onPress={() => setViewer(target.doc)}
            />
          ) : null
        }
        decision={target?.decision ?? null}
        reasonRequired={{ approve: false, reject: true }}
        isPending={target ? isBusy(target.doc.id) : false}
        notice={t("staffKyc.studentSeesReason")}
        errorMessage={sheetError}
        onConfirm={(decision, reason) => {
          if (target) send(target.doc, decision, reason, true);
        }}
      />
      <KycDocumentViewer
        document={viewer ? { id: viewer.id, documentType: viewer.document_type, studentName: student.fullName } : null}
        onClose={() => setViewer(null)}
      />
    </>
  );
}
