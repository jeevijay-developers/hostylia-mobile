/**
 * Full-screen KYC document viewer (web KycDocumentViewButton dialog), for
 * reviewers and for a student opening their own document.
 *
 * - Signs a fresh 60 s URL with the reviewer's own session each time it opens
 *   (documents RLS + kyc-documents storage policies); Retry signs again.
 * - Images: shown inline (pinch to zoom on iOS), memory cache only, never the
 *   disk cache (identity documents are private).
 * - PDFs / other files: "Open document" (open-file.ts: in-app browser on iOS,
 *   private copy + "Open with" on Android).
 * - Black media ground with light chrome (`mediaOverlay`), like every viewer.
 */
import { Image } from "expo-image";
import { CircleAlert, ExternalLink, FileText, X } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, Modal, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, haptics, Text } from "@/design";
import { kycTypeLabel } from "@/features/student/kyc/rules";
import { mediaOverlay } from "@/theme/tokens";

import { openKycFile } from "./open-file";
import { KycDecisionError, signKycDocument, type SignedKycDocument } from "./queries";

function errorKey(e: unknown, fallback: string): string {
  return e instanceof KycDecisionError ? e.key : fallback;
}

function OverlayButton({
  icon: Icon,
  label,
  onPress,
  isBusy,
}: {
  icon: typeof X;
  label: string;
  onPress: () => void;
  isBusy?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={isBusy}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: !!isBusy }}
      hitSlop={6}
      className="items-center justify-center rounded-full active:opacity-70"
      style={{ width: 44, height: 44, backgroundColor: mediaOverlay.scrim }}
    >
      {isBusy ? (
        <ActivityIndicator color={mediaOverlay.foreground} />
      ) : (
        <Icon size={22} color={mediaOverlay.foreground} strokeWidth={2.2} />
      )}
    </Pressable>
  );
}

export function KycDocumentViewer({
  document,
  onClose,
}: {
  /** The document to show; null = closed. */
  document: { id: string; documentType: string; studentName?: string | null } | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [attempt, setAttempt] = useState(0);
  const [signed, setSigned] = useState<SignedKycDocument | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [isOpening, setOpening] = useState(false);
  const openingRef = useRef(false);
  const documentId = document?.id ?? null;

  useEffect(() => {
    if (!documentId) return;
    let cancelled = false;
    setSigned(null);
    setErrorText(null);
    signKycDocument(documentId)
      .then((res) => {
        if (!cancelled) setSigned(res);
      })
      .catch((e: unknown) => {
        if (!cancelled) setErrorText(errorKey(e, "staffKyc.viewer.loadFailed"));
      });
    return () => {
      cancelled = true;
    };
  }, [documentId, attempt]);

  const title = document ? kycTypeLabel(t, document.documentType) : "";

  const openExternally = async () => {
    if (!signed || openingRef.current) return;
    openingRef.current = true;
    setOpening(true);
    haptics.selection();
    try {
      // The URL lives 60 s: sign again right before handing it off.
      const fresh = documentId ? await signKycDocument(documentId) : signed;
      await openKycFile(fresh, title);
    } catch (e) {
      haptics.error();
      setErrorText(errorKey(e, "staffKyc.viewer.openFailed"));
    } finally {
      openingRef.current = false;
      setOpening(false);
    }
  };

  const isLoading = !!document && !signed && !errorText;

  return (
    <Modal
      visible={!!document}
      animationType="none"
      presentationStyle="fullScreen"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
      supportedOrientations={["portrait", "landscape"]}
    >
      <View style={{ flex: 1, backgroundColor: mediaOverlay.backdrop }}>
        {signed?.kind === "image" ? (
          <ScrollView
            maximumZoomScale={4}
            minimumZoomScale={1}
            centerContent
            showsHorizontalScrollIndicator={false}
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
          >
            <Image
              source={{ uri: signed.url }}
              cachePolicy="memory"
              contentFit="contain"
              style={{ width, height: height - insets.top - insets.bottom - 120 }}
              accessibilityLabel={t("staffKyc.viewer.imageLabel", { type: title, name: document?.studentName ?? "" })}
              onError={() => setErrorText("staffKyc.viewer.loadFailed")}
            />
          </ScrollView>
        ) : (
          <View className="flex-1 items-center justify-center gap-4 px-8">
            {isLoading ? (
              <>
                <ActivityIndicator color={mediaOverlay.foreground} size="large" />
                <Text variant="subhead" style={{ color: mediaOverlay.foreground }}>
                  {t("staffKyc.viewer.loading")}
                </Text>
              </>
            ) : errorText ? (
              <View className="items-center gap-3" accessibilityRole="alert">
                <CircleAlert size={32} color={mediaOverlay.foreground} strokeWidth={1.8} />
                <Text variant="headline" className="text-center" style={{ color: mediaOverlay.foreground }}>
                  {t(errorText)}
                </Text>
                <Button
                  label={t("common.retry")}
                  variant="secondary"
                  onPress={() => {
                    setErrorText(null);
                    setAttempt((n) => n + 1);
                  }}
                />
              </View>
            ) : signed ? (
              <View className="items-center gap-3">
                <FileText size={48} color={mediaOverlay.foreground} strokeWidth={1.4} />
                <Text variant="headline" className="text-center" style={{ color: mediaOverlay.foreground }}>
                  {signed.kind === "pdf" ? t("staffKyc.viewer.pdf") : t("staffKyc.viewer.noPreview")}
                </Text>
                {signed.fileName ? (
                  <Text variant="footnote" className="text-center" style={{ color: mediaOverlay.foreground }}>
                    {signed.fileName}
                  </Text>
                ) : null}
                <Button
                  label={t("staffKyc.viewer.open")}
                  icon={ExternalLink}
                  isLoading={isOpening}
                  onPress={() => void openExternally()}
                />
              </View>
            ) : null}
          </View>
        )}

        {signed?.kind === "image" && errorText ? (
          <View pointerEvents="none" className="absolute left-0 right-0 items-center px-6" style={{ top: insets.top + 64 }}>
            <View
              className="flex-row items-center gap-2 rounded-2xl px-4 py-2.5"
              style={{ backgroundColor: mediaOverlay.scrim }}
              accessible
              accessibilityRole="alert"
            >
              <CircleAlert size={18} color={mediaOverlay.foreground} strokeWidth={2} />
              <Text variant="subhead" className="shrink" style={{ color: mediaOverlay.foreground }}>
                {t(errorText)}
              </Text>
            </View>
          </View>
        ) : null}

        <View
          pointerEvents="box-none"
          className="absolute left-0 right-0 flex-row items-center gap-3 px-4"
          style={{ top: insets.top + 8 }}
        >
          <OverlayButton icon={X} label={t("common.close")} onPress={onClose} />
          <View className="min-w-0 flex-1 rounded-full px-3 py-1.5" style={{ backgroundColor: mediaOverlay.scrim }}>
            <Text
              variant="subhead"
              className="font-semibold"
              numberOfLines={1}
              style={{ color: mediaOverlay.foreground }}
              accessibilityRole="header"
            >
              {document?.studentName ? `${title} · ${document.studentName}` : title}
            </Text>
          </View>
          {signed?.kind === "image" ? (
            <OverlayButton
              icon={ExternalLink}
              label={t("staffKyc.viewer.open")}
              onPress={() => void openExternally()}
              isBusy={isOpening}
            />
          ) : null}
        </View>
      </View>
    </Modal>
  );
}
