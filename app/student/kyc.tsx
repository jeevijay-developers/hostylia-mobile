/**
 * Student KYC documents (web Profile → KYC tab: KycStatusCard,
 * KycDocumentList, KycUploadSection + KycUploadForm).
 *
 * Rules kept from web:
 * - One document is enough (Aadhaar, College ID, Photo or Other). The upload
 *   form is open only while nothing is PENDING or VERIFIED; a REJECTED-only
 *   history re-opens it, and "Re-upload" on a rejected row preselects its type.
 * - Upload needs `student_profile_edit` (can_student_edit_profile); read-only
 *   students see the list and a read-only note. The screen needs
 *   `student_profile_view` (RLS `documents student self read`).
 * - Per-type formats and the 5 MB limit (rules.ts = bucket + trigger).
 *
 * Mobile differences (contract §B9 / §5.2):
 * - B9 supersedes only REJECTED documents of the SAME type (web: all), so a
 *   student with a rejected document may only pick a rejected type; another
 *   type would leave the rejected row live and keep the gate closed forever.
 * - Without B9 a rejected re-upload hands off to the web (checked BEFORE any
 *   upload, from `backend_capabilities`); a first upload uses the direct
 *   insert fallback.
 * - Images are re-encoded on device (≤ 2400 px JPEG) with byte progress.
 */
import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import {
  Camera,
  Check,
  ExternalLink,
  FileText,
  FileUp,
  FolderOpen,
  Images,
  Lock,
  RotateCcw,
  ShieldAlert,
  Upload,
  UserRoundX,
  X,
} from "lucide-react-native";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, ScrollView, View } from "react-native";

import {
  useInsetSurface,
  AmbientGround,
  Banner,
  Button,
  Card,
  EmptyState,
  IconWell,
  Screen,
  SectionHeader,
  SkeletonCard,
  StatusBadge,
  Text,
  cx,
  haptics,
  useNotify,
} from "@/design";
import { useWorkspaceState } from "@/features/auth/use-workspace";
import { useStudentPermissions } from "@/features/permissions/student";
import { KycDocumentViewer } from "@/features/staff/kyc/KycDocumentViewer";
import { KYC_OVERALL_VISUAL, KycOverallBadge } from "@/features/student/kyc/components";
import { useKycOverview, type KycDocumentRow } from "@/features/student/kyc/queries";
import {
  KYC_DOCUMENT_RULES,
  KYC_DOCUMENT_TYPES,
  formatMegabytes,
  isKycDocumentType,
  kycAllowedLabel,
  kycStoragePath,
  kycTypeLabel,
  validateKycFile,
  type KycDocumentType,
} from "@/features/student/kyc/rules";
import {
  KycUploadError,
  captureKycPhoto,
  pickKycDocument,
  pickKycImage,
  registerKyc,
  uploadKycObject,
  type PreparedKycFile,
} from "@/features/student/kyc/upload";
import { useOpenWebPage } from "@/hooks/use-open-web-page";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { PendingRpcError } from "@/lib/db.pending";
import { useFormatters } from "@/lib/format";
import { isKycQueryKey, useStudentSelf, type StudentSelf } from "@/lib/student-queries";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { useCSSColor } from "@/theme/use-theme-colors";

const WEB_KYC_URL = `${WEB_APP_ORIGIN}/student/profile?tab=kyc`;

/** Machine codes from fn_register_kyc_document (contract §B9) with localized copy. */
const KNOWN_HINTS = new Set([
  "NOT_AUTHENTICATED",
  "KYC_FORBIDDEN",
  "KYC_TYPE_INVALID",
  "KYC_FILE_INVALID",
  "KYC_PATH_INVALID",
  "KYC_FILE_NOT_UPLOADED",
  "KYC_DOCUMENT_EXISTS",
  "KYC_DOCUMENT_LIMIT",
]);

type TFn = ReturnType<typeof useTranslation>["t"];

function kycErrorMessage(t: TFn, e: unknown): string {
  if (e instanceof KycUploadError) {
    // Trigger / storage messages are English and safe to show (contract §B9 step 7).
    if (e.reason === "register" || e.reason === "storage") {
      return e.message && e.message !== e.reason ? e.message : t(`studentKyc.errors.${e.reason}`);
    }
    return t(`studentKyc.errors.${e.reason}`);
  }
  if (e instanceof PendingRpcError) {
    if (e.hint && KNOWN_HINTS.has(e.hint)) return t(`studentKyc.hints.${e.hint}`);
    return e.message || t("studentKyc.errors.register");
  }
  return e instanceof Error && e.message ? e.message : t("common.errorGeneric");
}

function formatBytes(bytes: number): string {
  return bytes >= 1024 * 1024 ? `${formatMegabytes(bytes)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

type Phase =
  | { kind: "idle" }
  | { kind: "picking" }
  | { kind: "uploading"; percent: number }
  | { kind: "registering" };

// ─── Screen ─────────────────────────────────────────────────────────────────

function StudentKycScreen() {
  const { t } = useTranslation();
  const student = useStudentSelf();
  const s = student.data ?? null;
  const permissions = useStudentPermissions();
  const canView = permissions.can("profile", "view");
  const canUpload = permissions.can("profile", "edit");
  const kyc = useKycOverview(canView ? s?.id : null);
  const scrollRef = useRef<ScrollView>(null);
  const [reuploadType, setReuploadType] = useState<KycDocumentType | null>(null);

  const refresh = () => {
    void student.refetch();
    kyc.refetch();
  };

  if (student.isLoading || permissions.isLoading) {
    return (
      <Screen bottomInset="safe" accessibilityState={{ busy: true }}>
        <SkeletonCard lines={2} />
        <SkeletonCard lines={3} />
        <SkeletonCard lines={4} />
      </Screen>
    );
  }

  if (!s) {
    return (
      <Screen bottomInset="safe" refreshing={student.isRefetching} onRefresh={refresh}>
        <Card>
          <EmptyState
            icon={UserRoundX}
            title={student.isError ? t("studentKyc.loadFailed") : t("studentHome.noRecordTitle")}
            description={student.isError ? t("studentKyc.loadFailedHint") : t("student.noStudentRecord")}
            tone={student.isError ? "danger" : "neutral"}
            action={student.isError ? { label: t("common.retry"), onPress: refresh } : undefined}
            isCompact
          />
        </Card>
      </Screen>
    );
  }

  if (!canView) {
    return (
      <Screen bottomInset="safe">
        <Card>
          <EmptyState icon={Lock} title={t("studentKyc.noAccess")} description={t("studentKyc.noAccessHint")} isCompact />
        </Card>
      </Screen>
    );
  }

  const ready = !kyc.isLoading && kyc.hasDocs;

  return (
    <Screen
      ref={scrollRef}
      bottomInset="safe"
      refreshing={kyc.isRefetching}
      onRefresh={refresh}
    >
      {kyc.isLoading ? (
        <>
          <SkeletonCard lines={2} />
          <SkeletonCard lines={3} />
        </>
      ) : kyc.isError ? (
        <Card>
          <EmptyState
            icon={ShieldAlert}
            tone="danger"
            title={t("studentKyc.loadFailed")}
            description={t("studentKyc.loadFailedHint")}
            action={{ label: t("common.retry"), onPress: refresh }}
            isCompact
          />
        </Card>
      ) : (
        <KycStatusCard overall={kyc.overall} />
      )}

      {ready ? (
        <>
          <DocumentList
            docs={kyc.docs}
            canReupload={canUpload && !isSubmitted(kyc.docs)}
            onReupload={(type) => {
              setReuploadType(type);
              haptics.selection();
              requestAnimationFrame(() => scrollRef.current?.scrollToEnd({ animated: false }));
            }}
          />
          <UploadSection
            student={s}
            docs={kyc.docs}
            canUpload={canUpload}
            preferredType={reuploadType}
            onPreferredTypeChange={setReuploadType}
          />
        </>
      ) : null}
    </Screen>
  );
}

/** Web KycUploadForm `isSubmitted`: anything pending or verified locks the form. */
function isSubmitted(docs: ReadonlyArray<KycDocumentRow>): boolean {
  return docs.some((d) => d.verification_status === "PENDING" || d.verification_status === "VERIFIED");
}

// ─── Status ─────────────────────────────────────────────────────────────────

function KycStatusCard({ overall }: { overall: ReturnType<typeof useKycOverview>["overall"] }) {
  const { t } = useTranslation();
  const visual = KYC_OVERALL_VISUAL[overall];
  return (
    <Card className="gap-3">
      <View className="flex-row items-start gap-3">
        <IconWell icon={visual.icon} tone={visual.tone} size={44} />
        <View className="min-w-0 flex-1 gap-1">
          <Text variant="headline" accessibilityRole="header">
            {t("studentKyc.statusTitle")}
          </Text>
          <Text variant="subhead" color="muted">
            {t(`studentKyc.statusDescription.${overall}`)}
          </Text>
        </View>
      </View>
      <View className="flex-row flex-wrap items-center justify-between gap-2">
        <KycOverallBadge overall={overall} />
        {overall !== "verified" ? (
          <Text variant="footnote" color="muted" className="flex-1 text-right">
            {t("studentKyc.unlockNote")}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}

// ─── Submitted documents ────────────────────────────────────────────────────

function DocumentList({
  docs,
  canReupload,
  onReupload,
}: {
  docs: ReadonlyArray<KycDocumentRow>;
  canReupload: boolean;
  onReupload: (type: KycDocumentType) => void;
}) {
  const { t } = useTranslation();
  const [openDocument, setOpenDocument] = useState<{ id: string; documentType: string } | null>(null);
  const rejected = docs.filter((d) => d.verification_status === "REJECTED").length;
  const summary =
    docs.length === 0
      ? t("studentKyc.docs.none")
      : rejected > 0
        ? t("studentKyc.docs.countRejected", { count: docs.length, rejected })
        : t("studentKyc.docs.count", { count: docs.length });
  return (
    <View className="gap-2">
      <SectionHeader title={t("studentKyc.docs.title")} subtitle={summary} />
      {docs.length === 0 ? (
        <Card>
          <EmptyState icon={FileText} title={t("studentKyc.docs.none")} description={t("studentKyc.docs.noneHint")} isCompact />
        </Card>
      ) : (
        <Card padded={false}>
          {docs.map((doc, index) => (
            <DocumentRow
              key={doc.id}
              doc={doc}
              isFirst={index === 0}
              canReupload={canReupload}
              onReupload={onReupload}
              onOpen={(d) => setOpenDocument({ id: d.id, documentType: d.document_type })}
            />
          ))}
        </Card>
      )}
      <KycDocumentViewer document={openDocument} onClose={() => setOpenDocument(null)} />
    </View>
  );
}

function DocumentRow({
  doc,
  isFirst,
  canReupload,
  onReupload,
  onOpen,
}: {
  doc: KycDocumentRow;
  isFirst: boolean;
  canReupload: boolean;
  onReupload: (type: KycDocumentType) => void;
  onOpen: (doc: KycDocumentRow) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const isRejected = doc.verification_status === "REJECTED";
  const label = kycTypeLabel(t, doc.document_type);
  const statusKey = doc.verification_status.toLowerCase();
  const statusLabel = t(`design.status.${statusKey}`, { defaultValue: doc.verification_status });
  const reason = doc.rejection_reason?.trim() || t("studentKyc.docs.reasonMissing");
  const type = doc.document_type;
  const inset = useInsetSurface();
  return (
    <View className={cx("gap-3 px-4 py-3", !isFirst && "border-t border-separator")} style={inset.line}>
      <Pressable
        className="flex-row items-start gap-3 active:opacity-70"
        onPress={() => {
          haptics.selection();
          onOpen(doc);
        }}
        accessibilityRole="button"
        accessibilityHint={t("staffKyc.viewHint")}
        accessibilityLabel={[
          label,
          doc.original_filename,
          t("studentKyc.docs.statusA11y", { status: statusLabel }),
          isRejected ? t("studentKyc.docs.reason", { reason }) : null,
        ]
          .filter(Boolean)
          .join(". ")}
      >
        <IconWell icon={FileText} tone={isRejected ? "danger" : "brand"} />
        <View className="min-w-0 flex-1 gap-0.5">
          <View className="flex-row flex-wrap items-center justify-between gap-2">
            <Text variant="subhead" className="font-semibold">
              {label}
            </Text>
            <StatusBadge status={statusKey} label={statusLabel} />
          </View>
          {doc.original_filename ? (
            <Text variant="footnote" color="muted" numberOfLines={1}>
              {doc.original_filename}
            </Text>
          ) : null}
          <Text variant="caption1" color="muted">
            {t("studentKyc.docs.submittedOn", { date: fmt.date(doc.created_at) })}
          </Text>
          {isRejected ? (
            <Text variant="footnote" color="destructive" className="mt-1">
              {t("studentKyc.docs.reason", { reason })}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {isRejected && canReupload && isKycDocumentType(type) ? (
        <Button
          label={t("studentKyc.docs.reupload")}
          icon={Upload}
          variant="outline"
          size="sm"
          className="self-end"
          accessibilityLabel={t("studentKyc.docs.reuploadA11y", { type: label })}
          onPress={() => onReupload(type)}
        />
      ) : null}
    </View>
  );
}

// ─── Upload ─────────────────────────────────────────────────────────────────

function UploadSection({
  student,
  docs,
  canUpload,
  preferredType,
  onPreferredTypeChange,
}: {
  student: StudentSelf;
  docs: ReadonlyArray<KycDocumentRow>;
  canUpload: boolean;
  preferredType: KycDocumentType | null;
  onPreferredTypeChange: (type: KycDocumentType) => void;
}) {
  const { t } = useTranslation();
  const b9 = useBackendCapability("B9");

  if (!canUpload) {
    return (
      <Card className="flex-row items-center gap-3">
        <IconWell icon={Lock} tone="neutral" />
        <View className="min-w-0 flex-1 gap-0.5">
          <Text variant="subhead" className="font-semibold">
            {t("studentKyc.upload.title")}
          </Text>
          <Text variant="footnote" color="muted">
            {t("studentKyc.upload.readOnly")}
          </Text>
        </View>
      </Card>
    );
  }

  // Same rule as web: nothing to upload once a document is pending or verified.
  if (isSubmitted(docs)) return null;

  const rejectedTypes = Array.from(
    new Set(
      docs
        .filter((d) => d.verification_status === "REJECTED")
        .map((d) => d.document_type)
        .filter(isKycDocumentType),
    ),
  );
  const hasRejected = docs.some((d) => d.verification_status === "REJECTED");

  if (hasRejected && b9.status === "loading") return <SkeletonCard lines={3} />;
  if (hasRejected && b9.status !== "available") return <NeedsWebCard />;

  const allowedTypes: readonly KycDocumentType[] = rejectedTypes.length > 0 ? rejectedTypes : KYC_DOCUMENT_TYPES;
  return (
    <UploadForm
      student={student}
      docs={docs}
      allowedTypes={allowedTypes}
      isReupload={hasRejected}
      preferredType={preferredType}
      onPreferredTypeChange={onPreferredTypeChange}
    />
  );
}

function NeedsWebCard() {
  const { t } = useTranslation();
  const openWebPage = useOpenWebPage();
  return (
    <Card className="gap-3">
      <Banner tone="info" icon={ExternalLink} title={t("studentKyc.web.title")} description={t("studentKyc.web.body")} />
      <Button
        label={t("studentKyc.web.cta")}
        icon={ExternalLink}
        variant="secondary"
        isFullWidth
        onPress={() => openWebPage(WEB_KYC_URL)}
      />
    </Card>
  );
}

function UploadForm({
  student,
  docs,
  allowedTypes,
  isReupload,
  preferredType,
  onPreferredTypeChange,
}: {
  student: StudentSelf;
  docs: ReadonlyArray<KycDocumentRow>;
  allowedTypes: readonly KycDocumentType[];
  isReupload: boolean;
  preferredType: KycDocumentType | null;
  onPreferredTypeChange: (type: KycDocumentType) => void;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const qc = useQueryClient();
  const workspace = useWorkspaceState();
  const userId = workspace.status === "ready" ? workspace.userId : null;

  const fallbackType: KycDocumentType = allowedTypes.includes("AADHAAR") ? "AADHAAR" : (allowedTypes[0] ?? "OTHER");
  const type: KycDocumentType =
    preferredType && allowedTypes.includes(preferredType) ? preferredType : fallbackType;

  const [file, setFile] = useState<PreparedKycFile | null>(null);
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [needsWeb, setNeedsWeb] = useState(false);
  // One upload intent per (file, type): a retry reuses the same storage path.
  const intentRef = useRef<{ fileId: string; type: KycDocumentType; path: string; uploaded: boolean } | null>(
    null,
  );

  const busy = phase.kind !== "idle";
  const rule = KYC_DOCUMENT_RULES[type];
  const fileError = file ? validateKycFile(t, { name: file.name, mimeType: file.mimeType, size: file.size }, type) : null;

  async function pick(source: "camera" | "library" | "files") {
    if (busy) return;
    setError(null);
    setPhase({ kind: "picking" });
    try {
      const picked =
        source === "camera"
          ? await captureKycPhoto()
          : source === "library"
            ? await pickKycImage()
            : await pickKycDocument(rule.allowsPdf);
      if (picked) {
        setFile(picked);
        haptics.selection();
      }
    } catch (e) {
      setError(kycErrorMessage(t, e));
      haptics.error();
    } finally {
      setPhase({ kind: "idle" });
    }
  }

  async function submit() {
    if (!file || fileError || busy || !userId) return;
    setError(null);
    const hasRejectedOfType = docs.some(
      (d) => d.document_type === type && d.verification_status === "REJECTED",
    );
    let intent = intentRef.current;
    if (!intent || intent.fileId !== file.id || intent.type !== type) {
      intent = {
        fileId: file.id,
        type,
        path: kycStoragePath({
          tenantId: student.tenant_id,
          propertyId: student.property_id,
          studentId: student.id,
          type,
          fileName: file.name,
          epochMs: Date.now(),
        }),
        uploaded: false,
      };
      intentRef.current = intent;
    }
    const current = intent;
    try {
      if (!current.uploaded) {
        let lastPercent = -1;
        setPhase({ kind: "uploading", percent: 0 });
        await uploadKycObject(file, current.path, (fraction) => {
          const percent = Math.round(fraction * 100);
          if (percent !== lastPercent) {
            lastPercent = percent;
            setPhase({ kind: "uploading", percent });
          }
        });
        current.uploaded = true;
      }
      setPhase({ kind: "registering" });
      await registerKyc({
        userId,
        tenantId: student.tenant_id,
        propertyId: student.property_id,
        studentId: student.id,
        type,
        path: current.path,
        file,
        hasRejectedOfType,
      });
      intentRef.current = null;
      setFile(null);
      setPhase({ kind: "idle" });
      notify.success(t("studentKyc.upload.done"), t("studentKyc.upload.doneHint"));
      await qc.invalidateQueries({ predicate: (q) => isKycQueryKey(q.queryKey) });
    } catch (e) {
      setPhase({ kind: "idle" });
      if (e instanceof KycUploadError && e.reason === "needs_web") {
        setNeedsWeb(true);
        haptics.warning();
        return;
      }
      setError(kycErrorMessage(t, e));
      haptics.error();
    }
  }

  if (needsWeb) return <NeedsWebCard />;

  return (
    <View className="gap-2">
      <SectionHeader title={t("studentKyc.upload.title")} subtitle={t("studentKyc.upload.oneIsEnough")} />
      <Card className="gap-4">
        {isReupload ? (
          <Banner
            tone="danger"
            icon={ShieldAlert}
            title={t("studentKyc.upload.rejectedTitle")}
            description={t("studentKyc.upload.rejectedBody")}
          />
        ) : null}

        <View className="gap-2" accessibilityRole="radiogroup" accessibilityLabel={t("studentKyc.upload.typeLabel")}>
          <Text variant="footnote" color="muted" className="uppercase">
            {t("studentKyc.upload.typeLabel")}
          </Text>
          {allowedTypes.map((option) => (
            <TypeOption
              key={option}
              type={option}
              isSelected={option === type}
              isDisabled={busy}
              onSelect={() => {
                if (option !== type) {
                  haptics.selection();
                  onPreferredTypeChange(option);
                }
              }}
            />
          ))}
        </View>

        <Text variant="footnote" color="muted">
          {kycAllowedLabel(t, type)}
        </Text>

        {!file ? (
          <View className="gap-2">
            <Button
              label={t("studentKyc.upload.camera")}
              icon={Camera}
              variant="secondary"
              isFullWidth
              isDisabled={busy}
              isLoading={phase.kind === "picking"}
              onPress={() => void pick("camera")}
            />
            <View className="flex-row gap-2">
              <View className="flex-1">
                <Button
                  label={t("studentKyc.upload.library")}
                  icon={Images}
                  variant="outline"
                  isFullWidth
                  isDisabled={busy}
                  onPress={() => void pick("library")}
                />
              </View>
              <View className="flex-1">
                <Button
                  label={t("studentKyc.upload.files")}
                  icon={FolderOpen}
                  variant="outline"
                  isFullWidth
                  isDisabled={busy}
                  accessibilityHint={rule.allowsPdf ? t("studentKyc.upload.filesHintPdf") : undefined}
                  onPress={() => void pick("files")}
                />
              </View>
            </View>
          </View>
        ) : (
          <SelectedFile
            file={file}
            fileError={fileError}
            phase={phase}
            onRetake={file.source === "camera" ? () => void pick("camera") : undefined}
            onRemove={() => {
              intentRef.current = null;
              setFile(null);
              setError(null);
            }}
          />
        )}

        {error ? (
          <Banner
            tone="danger"
            title={t("studentKyc.upload.failed")}
            description={error}
            action={file && !fileError ? { label: t("common.retry"), onPress: () => void submit() } : undefined}
          />
        ) : null}

        {file ? (
          <Button
            label={
              phase.kind === "uploading" || phase.kind === "registering"
                ? t("studentKyc.upload.uploading")
                : t("studentKyc.upload.submit")
            }
            icon={FileUp}
            isFullWidth
            size="lg"
            haptic="impact"
            isLoading={phase.kind === "uploading" || phase.kind === "registering"}
            isDisabled={!!fileError || busy || !userId}
            onPress={() => void submit()}
          />
        ) : null}
      </Card>
    </View>
  );
}

function TypeOption({
  type,
  isSelected,
  isDisabled,
  onSelect,
}: {
  type: KycDocumentType;
  isSelected: boolean;
  isDisabled: boolean;
  onSelect: () => void;
}) {
  const { t } = useTranslation();
  const onPrimary = useCSSColor("primaryForeground");
  const inset = useInsetSurface();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityState={{ checked: isSelected, disabled: isDisabled }}
      accessibilityLabel={kycTypeLabel(t, type)}
      accessibilityHint={t(`studentKyc.formats.${type}`)}
      disabled={isDisabled}
      onPress={onSelect}
      className={cx(
        "flex-row items-center gap-3 rounded-xl border px-3 py-2.5 active:opacity-70",
        isSelected ? "border-primary bg-subtle" : "border-border bg-card",
      )}
      style={[{ minHeight: 52, borderCurve: "continuous" }, isSelected ? inset.selected : inset.box]}
    >
      <View
        className={cx(
          "items-center justify-center rounded-full border-2",
          isSelected ? "border-primary bg-primary" : "border-border",
        )}
        style={[{ width: 22, height: 22 }, isSelected ? inset.accent : inset.mark]}
      >
        {isSelected ? <Check size={13} color={onPrimary} strokeWidth={3} /> : null}
      </View>
      <View className="min-w-0 flex-1">
        <Text variant="subhead" className="font-semibold">
          {kycTypeLabel(t, type)}
        </Text>
        <Text variant="caption1" color="muted">
          {t(`studentKyc.formats.${type}`)}
        </Text>
      </View>
    </Pressable>
  );
}

function SelectedFile({
  file,
  fileError,
  phase,
  onRetake,
  onRemove,
}: {
  file: PreparedKycFile;
  fileError: string | null;
  phase: Phase;
  onRetake?: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation();
  const busy = phase.kind !== "idle";
  const inset = useInsetSurface();
  const ratio = file.width && file.height ? file.width / file.height : 4 / 3;
  return (
    <View className="gap-3">
      {file.kind === "image" ? (
        <View
          className="overflow-hidden rounded-xl border border-border bg-default"
          style={[{ borderCurve: "continuous" }, inset.box]}
        >
          <Image
            source={{ uri: file.uri }}
            style={{ width: "100%", aspectRatio: Math.max(0.6, Math.min(ratio, 1.8)) }}
            contentFit="contain"
            accessibilityLabel={t("studentKyc.upload.previewA11y")}
            accessibilityIgnoresInvertColors
          />
        </View>
      ) : (
        <View
          className="flex-row items-center gap-3 rounded-xl border border-border bg-default p-3"
          style={[{ borderCurve: "continuous" }, inset.box]}
        >
          <IconWell icon={FileText} tone={fileError ? "danger" : "info"} />
          <Text variant="subhead" className="min-w-0 flex-1" numberOfLines={2}>
            {file.name}
          </Text>
        </View>
      )}

      <Text variant="footnote" color="muted" numberOfLines={2}>
        {t("studentKyc.upload.fileMeta", { name: file.name, size: formatBytes(file.size) })}
      </Text>

      {fileError ? (
        <Text variant="footnote" color="destructive" accessibilityRole="alert">
          {fileError}
        </Text>
      ) : null}

      {phase.kind === "uploading" || phase.kind === "registering" ? (
        <UploadProgress phase={phase} />
      ) : (
        <View className="flex-row gap-2">
          {onRetake ? (
            <View className="flex-1">
              <Button
                label={t("studentKyc.upload.retake")}
                icon={RotateCcw}
                variant="outline"
                isFullWidth
                isDisabled={busy}
                onPress={onRetake}
              />
            </View>
          ) : null}
          <View className="flex-1">
            <Button
              label={t("studentKyc.upload.remove")}
              icon={X}
              variant="ghost"
              isFullWidth
              isDisabled={busy}
              onPress={onRemove}
            />
          </View>
        </View>
      )}
    </View>
  );
}

function UploadProgress({ phase }: { phase: Extract<Phase, { kind: "uploading" | "registering" }> }) {
  const { t } = useTranslation();
  const inset = useInsetSurface();
  const percent = phase.kind === "uploading" ? phase.percent : 100;
  const label =
    phase.kind === "uploading"
      ? t("studentKyc.upload.progress", { percent })
      : t("studentKyc.upload.registering");
  return (
    <View
      className="gap-1.5"
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
    >
      <View className="h-2 overflow-hidden rounded-full bg-default" style={inset.box}>
        <View className="h-full rounded-full bg-primary" style={[{ width: `${percent}%` }, inset.accent]} />
      </View>
      <Text variant="caption1" color="muted">
        {label}
      </Text>
    </View>
  );
}

export default function StudentKycRoute() {
  return (
    <AmbientGround>
      <StudentKycScreen />
    </AmbientGround>
  );
}
