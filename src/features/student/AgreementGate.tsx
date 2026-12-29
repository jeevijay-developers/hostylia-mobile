/**
 * Boarding-agreement gate (web `student.tsx` + `AgreementViewer`), shown in
 * place of the whole student shell while the newest agreement is not SIGNED:
 * "Accept your boarding agreement to unlock fees, gate pass, mess and
 * complaints."
 *
 * - The exact v1 text web shows (src/features/student/agreement.ts), with
 *   the template version and the document fingerprint that is recorded.
 * - Consent unlocks only after the text has been scrolled to its end (or
 *   fits on screen), then an explicit checkbox, then Accept.
 * - Signing goes ONLY through B4 `accept-agreement` (sign + allocation
 *   advance + first invoice, server-side). When B4 is not deployed the
 *   contract §5.2 fallback applies: no direct signing (no invoice would be
 *   created and the student would be stuck at PENDING_PAYMENT); the student
 *   continues on the web, then taps "I've signed — check again".
 * - VOID / DECLINED agreements cannot be signed: the gate says so up front.
 * - Sign out and the workspace switcher stay reachable (the shell is hidden).
 */
import { useMutation } from "@tanstack/react-query";
import * as Application from "expo-application";
import {
  Check,
  ExternalLink,
  FileSignature,
  LogOut,
  RefreshCw,
  ScrollText,
} from "lucide-react-native";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Pressable,
  ScrollView,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { BrandLockup } from "@/design/BrandLockup";
import {
  useInsetSurface,
  AmbientGround,
  Banner,
  Button,
  Card,
  GlassSurface,
  IconWell,
  Text,
  cx,
  haptics,
  useNotify,
} from "@/design";
import { WorkspaceSwitcher } from "@/features/auth/components/WorkspaceSwitcher";
import { useSignOut } from "@/features/auth/sign-out";
import { useHoldPushPriming } from "@/features/push/priming";
import { useOpenWebPage } from "@/hooks/use-open-web-page";
import {
  EdgeFunctionError,
  acceptAgreement,
  isNotDeployedError,
  type AcceptAgreementResult,
} from "@/lib/db.pending";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import { useCSSColor } from "@/theme/use-theme-colors";

import {
  AGREEMENT_DOCUMENT_HASH,
  AGREEMENT_TEXT,
  SIGNABLE_AGREEMENT_STATUSES,
  WEB_AGREEMENT_PATH,
} from "./agreement";

/** Within this many points of the bottom counts as "read to the end". */
const END_TOLERANCE = 32;

/** Envelope codes from accept-agreement (contract §B4 + §0.4) with localized copy. */
const KNOWN_CODES = new Set([
  "AGREEMENT_FORBIDDEN",
  "AGREEMENT_NOT_FOUND",
  "AGREEMENT_NOT_SIGNABLE",
  "RATE_LIMITED",
  "UNAUTHORIZED",
]);

export interface AgreementGateProps {
  agreementId: string;
  status: string;
  templateVersion: string | null;
  /** Re-reads the gate (after signing, or after signing on the web). */
  onRecheck: () => Promise<unknown>;
  /** Called once the server confirmed the signature. */
  onAccepted: (result: AcceptAgreementResult) => void;
}

type Failure =
  | { kind: "not_deployed" }
  | { kind: "error"; message: string; code: string | null };

function AgreementGateScreen({
  agreementId,
  status,
  templateVersion,
  onRecheck,
  onAccepted,
}: AgreementGateProps) {
  const inset = useInsetSurface();
  const { t } = useTranslation();
  const notify = useNotify();
  const openWebPage = useOpenWebPage();
  const insets = useSafeAreaInsets();
  const signOut = useSignOut();
  const onPrimary = useCSSColor("primaryForeground");
  // Signing the agreement comes first: no notification priming over it.
  useHoldPushPriming(true);

  const [hasReadToEnd, setHasReadToEnd] = useState(false);
  const [isChecked, setIsChecked] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [isRechecking, setIsRechecking] = useState(false);
  const viewport = useRef(0);
  const content = useRef(0);

  const isSignable = SIGNABLE_AGREEMENT_STATUSES.includes(status);

  function markReadIfFits() {
    if (viewport.current > 0 && content.current > 0 && content.current <= viewport.current + END_TOLERANCE) {
      setHasReadToEnd(true);
    }
  }

  function onScroll(e: NativeSyntheticEvent<NativeScrollEvent>) {
    if (hasReadToEnd) return;
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    if (contentOffset.y + layoutMeasurement.height >= contentSize.height - END_TOLERANCE) {
      setHasReadToEnd(true);
    }
  }

  const accept = useMutation({
    mutationFn: () =>
      acceptAgreement({
        agreementId,
        documentHash: AGREEMENT_DOCUMENT_HASH,
        appVersion: Application.nativeApplicationVersion,
      }),
    onMutate: () => setFailure(null),
    onSuccess: (result) => {
      if (result.alreadySigned) {
        notify.success(t("agreement.alreadySigned"));
      } else if (result.invoiceStatus === "failed") {
        notify.warning(t("agreement.signed"), t("agreement.invoiceLater"));
      } else if (result.invoiceStatus === "created" || result.invoiceStatus === "exists") {
        notify.success(t("agreement.signed"), t("agreement.invoiceReady"));
      } else {
        notify.success(t("agreement.signed"));
      }
      onAccepted(result);
    },
    onError: (e) => {
      if (isNotDeployedError(e)) {
        setFailure({ kind: "not_deployed" });
        haptics.warning();
        return;
      }
      const code = e instanceof EdgeFunctionError ? e.code : null;
      const message =
        code && KNOWN_CODES.has(code)
          ? t(`agreement.errors.${code}`)
          : e instanceof Error && e.message
            ? e.message
            : t("student.agreementAcceptFailed");
      setFailure({ kind: "error", message, code });
      haptics.error();
    },
  });

  async function recheck() {
    setIsRechecking(true);
    try {
      await onRecheck();
    } finally {
      setIsRechecking(false);
    }
  }

  const canAccept = isSignable && hasReadToEnd && isChecked && !accept.isPending;

  return (
    <View className="flex-1">
      <ScrollView
        className="flex-1"
        contentContainerClassName="gap-5 px-5"
        contentContainerStyle={{ paddingTop: insets.top + 20, paddingBottom: 24 }}
        onScroll={onScroll}
        scrollEventThrottle={64}
        onLayout={(e: LayoutChangeEvent) => {
          viewport.current = e.nativeEvent.layout.height;
          markReadIfFits();
        }}
        onContentSizeChange={(_w, h) => {
          content.current = h;
          markReadIfFits();
        }}
      >
        <View className="items-center">
          <BrandLockup height={28} isDecorative />
        </View>

        <View className="gap-2">
          <Text variant="title2" accessibilityRole="header">
            {t("student.agreementGateTitle")}
          </Text>
          <Text variant="subhead" color="muted">
            {t("agreement.gateDescription")}
          </Text>
        </View>

        <Card className="gap-3">
          <View className="flex-row items-center gap-3">
            <IconWell icon={ScrollText} tone="brand" />
            <View className="min-w-0 flex-1">
              <Text variant="headline">{t("student.agreementTitle")}</Text>
              {templateVersion ? (
                <Text variant="footnote" color="muted">
                  {t("agreement.template", { version: templateVersion })}
                </Text>
              ) : null}
            </View>
          </View>
          <View
            className="rounded-xl bg-default p-4"
            style={[{ borderCurve: "continuous" }, inset.box]}
            accessible
            accessibilityRole="text"
            accessibilityLanguage="en"
          >
            <Text variant="footnote" className="font-mono leading-5" selectable>
              {AGREEMENT_TEXT}
            </Text>
          </View>
          <Text variant="caption1" color="muted">
            {t("agreement.englishNote")}
          </Text>
          <Text variant="caption1" color="muted" selectable>
            {t("agreement.evidence", { hash: AGREEMENT_DOCUMENT_HASH })}
          </Text>
        </Card>

        {!isSignable ? (
          <Banner
            tone="danger"
            title={t("agreement.notSignableTitle")}
            description={t("student.agreementNotSignable")}
          />
        ) : null}

        {failure?.kind === "not_deployed" ? (
          <Card className="gap-3">
            <Banner
              tone="info"
              icon={ExternalLink}
              title={t("agreement.unavailableTitle")}
              description={t("agreement.unavailableBody")}
            />
            <Button
              label={t("agreement.continueOnWeb")}
              icon={ExternalLink}
              variant="secondary"
              isFullWidth
              onPress={() => openWebPage(`${WEB_APP_ORIGIN}${WEB_AGREEMENT_PATH}`)}
            />
            <Button
              label={t("agreement.recheck")}
              icon={RefreshCw}
              variant="ghost"
              isFullWidth
              isLoading={isRechecking}
              onPress={() => void recheck()}
            />
          </Card>
        ) : null}

        {failure?.kind === "error" ? (
          <Banner
            tone="danger"
            title={t("student.agreementAcceptFailed")}
            description={failure.message}
            action={
              failure.code === "AGREEMENT_NOT_SIGNABLE" || failure.code === "AGREEMENT_NOT_FOUND"
                ? { label: t("agreement.recheck"), onPress: () => void recheck() }
                : undefined
            }
          />
        ) : null}

        <View className="gap-4 pt-2">
          <WorkspaceSwitcher />
          <Button
            label={t("common.signOut")}
            icon={LogOut}
            variant="ghost"
            onPress={() => void signOut()}
          />
        </View>
      </ScrollView>

      {isSignable && failure?.kind !== "not_deployed" ? (
        <GlassSurface
          radius={0}
          className="gap-3 border-t border-separator px-5 pt-3"
          style={{ paddingBottom: Math.max(insets.bottom, 12) + 4 }}
        >
          {!hasReadToEnd ? (
            <Text variant="footnote" color="muted" className="text-center" accessibilityLiveRegion="polite">
              {t("agreement.scrollToEnd")}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="checkbox"
            accessibilityState={{ checked: isChecked, disabled: !hasReadToEnd || accept.isPending }}
            accessibilityHint={hasReadToEnd ? undefined : t("agreement.scrollToEnd")}
            disabled={!hasReadToEnd || accept.isPending}
            onPress={() => {
              haptics.selection();
              setIsChecked((v) => !v);
            }}
            className={cx("flex-row items-start gap-3", !hasReadToEnd && "opacity-50")}
            style={{ minHeight: 44 }}
          >
            <View
              className={cx(
                "mt-0.5 items-center justify-center rounded-md border-2",
                isChecked ? "border-primary bg-primary" : "border-border bg-card",
              )}
              style={[{ width: 24, height: 24 }, isChecked ? inset.accent : inset.mark, !isChecked && inset.box && { backgroundColor: inset.box.backgroundColor }]}
            >
              {isChecked ? <Check size={15} color={onPrimary} strokeWidth={3} /> : null}
            </View>
            <Text variant="subhead" className="flex-1">
              {t("agreement.consent")}
            </Text>
          </Pressable>
          <Button
            label={accept.isPending ? t("agreement.signing") : t("student.agreementAccept")}
            icon={FileSignature}
            size="lg"
            isFullWidth
            haptic="impact"
            isLoading={accept.isPending}
            isDisabled={!canAccept}
            onPress={() => accept.mutate()}
          />
        </GlassSurface>
      ) : null}
    </View>
  );
}

/** On the ambient ground, like every screen it leads to. */
export function AgreementGate(props: AgreementGateProps) {
  return (
    <AmbientGround>
      <AgreementGateScreen {...props} />
    </AmbientGround>
  );
}
