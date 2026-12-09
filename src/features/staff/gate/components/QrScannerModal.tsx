/**
 * Full-screen gate QR scanner (web CameraQrScanner, native camera):
 *
 * - Permission priming: explains why before the system prompt; a permanently
 *   denied permission offers Settings; manual entry is always one tap away.
 * - Scanning: rear camera, QR only, a framing reticle, torch toggle and the
 *   OUT / IN direction switch over the preview. The camera pauses while a
 *   pass is being checked, while a result is shown and when the app leaves
 *   the foreground (`active`), so one QR is never read twice by accident.
 * - Feedback is haptic + visual only (no sound): a tap when a code is read,
 *   then success / warning (late) / error with the result card.
 * The scan itself (B3 or the direct fallback) is the caller's `onScan`.
 */
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from "expo-camera";
import * as Linking from "expo-linking";
import { Camera, Flashlight, FlashlightOff, Keyboard, LogIn, LogOut, X } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, AppState, Modal, Pressable, ScrollView, View, type AppStateStatus } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button, cx, EmptyState, haptics, ScreenView, Text } from "@/design";
import type { Formatters } from "@/lib/format";
import { toneSpecs } from "@/theme/status";
import { useToneColors } from "@/theme/use-theme-colors";
import { mediaOverlay } from "@/theme/tokens";

import { parseGateQr } from "../model";
import type { ScanAttempt, ScanPayload } from "../scan-runner";
import { ScanResultCard } from "./ScanResultCard";

function OverlayButton({
  icon: Icon,
  label,
  onPress,
  isSelected,
}: {
  icon: typeof X;
  label: string;
  onPress: () => void;
  isSelected?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={isSelected === undefined ? undefined : { selected: isSelected }}
      hitSlop={8}
      className="h-11 w-11 items-center justify-center rounded-full active:opacity-70"
      style={{ backgroundColor: mediaOverlay.scrim }}
    >
      <Icon size={22} color={mediaOverlay.foreground} strokeWidth={2} />
    </Pressable>
  );
}

function DirectionPill({
  direction,
  value,
  label,
  onSelect,
}: {
  direction: "IN" | "OUT";
  value: "IN" | "OUT";
  label: string;
  onSelect: (d: "IN" | "OUT") => void;
}) {
  const isSelected = direction === value;
  const spec = toneSpecs[value === "OUT" ? "info" : "success"];
  const Icon = value === "OUT" ? LogOut : LogIn;
  const colors = useToneColors(value === "OUT" ? "info" : "success");
  return (
    <Pressable
      onPress={() => {
        if (!isSelected) haptics.selection();
        onSelect(value);
      }}
      accessibilityRole="radio"
      accessibilityState={{ selected: isSelected }}
      accessibilityLabel={label}
      className={cx(
        "min-h-11 flex-row items-center gap-2 rounded-full px-5 active:opacity-80",
        isSelected && spec.className.solid,
      )}
      style={isSelected ? undefined : { backgroundColor: mediaOverlay.scrim }}
    >
      <Icon size={18} color={isSelected ? colors.onSolid : mediaOverlay.foreground} strokeWidth={2.2} />
      <Text
        variant="subhead"
        color="inherit"
        className={cx("font-semibold", isSelected && spec.className.onSolid)}
        style={isSelected ? undefined : { color: mediaOverlay.foreground }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function QrScannerModal({
  isOpen,
  onClose,
  direction,
  onDirectionChange,
  onScan,
  onManualEntry,
  onOpenPass,
  fmt,
}: {
  isOpen: boolean;
  onClose: (last: ScanAttempt | null) => void;
  direction: "IN" | "OUT";
  onDirectionChange: (d: "IN" | "OUT") => void;
  onScan: (payload: ScanPayload) => Promise<ScanAttempt>;
  onManualEntry: () => void;
  onOpenPass: (passId: string) => void;
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  // The hook reads the status once on mount, and this modal stays mounted with
  // the Scan tab: re-read it when the app returns (Settings) and on each open.
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState<ScanAttempt | null>(null);
  const [appState, setAppState] = useState<AppStateStatus>(AppState.currentState);
  const locked = useRef(false);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      setAppState(next);
      if (next === "active") void getPermission();
    });
    return () => sub.remove();
  }, [getPermission]);

  // Every opening starts fresh (no result, torch off, ready to read).
  useEffect(() => {
    if (isOpen) {
      setAttempt(null);
      setBusy(false);
      setTorch(false);
      locked.current = false;
      void getPermission();
    }
  }, [isOpen, getPermission]);

  const feedback = (result: ScanAttempt) => {
    if (result.kind === "ok") {
      if (result.outcome.isLate) haptics.warning();
      else haptics.success();
    } else {
      haptics.error();
    }
  };

  const submit = useCallback(
    async (payload: ScanPayload) => {
      setBusy(true);
      const result = await onScan(payload);
      setBusy(false);
      setAttempt(result);
      feedback(result);
    },
    [onScan],
  );

  const onBarcode = (event: BarcodeScanningResult) => {
    if (locked.current) return;
    locked.current = true;
    haptics.impact();
    const parsed = parseGateQr(event.data);
    if (!parsed) {
      const result: ScanAttempt = { kind: "error", code: "NOT_A_PASS", payload: null };
      setAttempt(result);
      feedback(result);
      return;
    }
    void submit({ ...parsed, direction });
  };

  const scanNext = () => {
    setAttempt(null);
    locked.current = false;
  };

  const close = () => {
    if (busy) return;
    setTorch(false);
    onClose(attempt);
  };

  const granted = permission?.granted === true;
  const isCameraActive = isOpen && granted && appState === "active" && !busy && attempt === null;

  let body: ReactNode;
  if (!permission) {
    body = (
      <ScreenView className="items-center justify-center">
        <ActivityIndicator />
      </ScreenView>
    );
  } else if (!granted) {
    const canAsk = permission.canAskAgain;
    body = (
      <ScreenView style={{ paddingTop: insets.top, paddingBottom: insets.bottom }}>
        {/* Scrolls at large text sizes on small phones: the explanation stays readable
            and never draws under the status bar or behind the buttons (QA UX-9). */}
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: 24, paddingVertical: 16 }}
        >
          <EmptyState
            className="flex-none"
            icon={Camera}
            tone="brand"
            title={canAsk ? t("staffGate.scanner.primeTitle") : t("staffGate.scanner.deniedTitle")}
            description={canAsk ? t("staffGate.scanner.primeBody") : t("staffGate.scanner.deniedBody")}
          />
          <View className="gap-3">
            <Button
              label={canAsk ? t("staffGate.scanner.allow") : t("staffGate.scanner.openSettings")}
              icon={Camera}
              isFullWidth
              onPress={() => {
                if (canAsk) void requestPermission();
                else void Linking.openSettings();
              }}
            />
            <Button
              label={t("staffGate.scan.manual")}
              icon={Keyboard}
              variant="secondary"
              isFullWidth
              onPress={() => {
                onClose(null);
                onManualEntry();
              }}
            />
            <Button label={t("common.close")} variant="ghost" isFullWidth onPress={() => onClose(null)} />
          </View>
        </ScrollView>
      </ScreenView>
    );
  } else {
    body = (
      <View className="flex-1" style={{ backgroundColor: mediaOverlay.backdrop }}>
        <CameraView
          style={{ flex: 1 }}
          facing="back"
          active={isCameraActive}
          enableTorch={torch && isCameraActive}
          barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
          onBarcodeScanned={isCameraActive ? onBarcode : undefined}
          accessibilityLabel={t("staffGate.scanner.previewLabel")}
        />
        {/* Top bar: close · title · torch */}
        <View
          className="absolute left-0 right-0 flex-row items-center justify-between px-4"
          style={{ top: insets.top + 8 }}
        >
          <OverlayButton icon={X} label={t("common.close")} onPress={close} />
          <View className="rounded-full px-4 py-2" style={{ backgroundColor: mediaOverlay.scrim }}>
            <Text variant="subhead" className="font-semibold" style={{ color: mediaOverlay.foreground }} accessibilityRole="header">
              {t("staffGate.scanner.title")}
            </Text>
          </View>
          <OverlayButton
            icon={torch ? FlashlightOff : Flashlight}
            label={torch ? t("staffGate.scanner.torchOff") : t("staffGate.scanner.torchOn")}
            isSelected={torch}
            onPress={() => {
              haptics.selection();
              setTorch((v) => !v);
            }}
          />
        </View>

        {/* Reticle */}
        {attempt === null ? (
          <View pointerEvents="none" className="absolute inset-0 items-center justify-center">
            <View
              className="h-64 w-64 rounded-3xl border-2"
              style={{ borderColor: mediaOverlay.foreground, borderCurve: "continuous" }}
            />
            <View className="mt-4 rounded-full px-4 py-2" style={{ backgroundColor: mediaOverlay.scrim }}>
              <Text variant="footnote" style={{ color: mediaOverlay.foreground }}>
                {busy ? t("staffGate.scanner.checking") : t("staffGate.scanner.hint")}
              </Text>
            </View>
            {busy ? <ActivityIndicator className="mt-4" color={mediaOverlay.foreground} /> : null}
          </View>
        ) : null}

        {/* Bottom: direction (while scanning) or the result */}
        <View className="absolute left-0 right-0 px-4" style={{ bottom: insets.bottom + 16 }}>
          {attempt ? (
            <View className="gap-3">
              <ScanResultCard
                attempt={attempt}
                fmt={fmt}
                onNext={scanNext}
                isRetrying={busy}
                onRetry={
                  attempt.kind === "error" && attempt.payload
                    ? () => {
                        const payload = attempt.payload;
                        if (payload) void submit(payload);
                      }
                    : undefined
                }
                onOpenPass={(passId) => {
                  onClose(attempt);
                  onOpenPass(passId);
                }}
              />
              <Button label={t("staffGate.scanner.done")} variant="secondary" isFullWidth onPress={close} />
            </View>
          ) : (
            <View
              className="flex-row justify-center gap-3"
              accessibilityRole="radiogroup"
              accessibilityLabel={t("staffGate.scan.directionLabel")}
            >
              <DirectionPill direction={direction} value="OUT" label={t("staffGate.actions.checkOut")} onSelect={onDirectionChange} />
              <DirectionPill direction={direction} value="IN" label={t("staffGate.actions.checkIn")} onSelect={onDirectionChange} />
            </View>
          )}
        </View>
      </View>
    );
  }

  return (
    <Modal
      visible={isOpen}
      animationType="slide"
      presentationStyle="fullScreen"
      statusBarTranslucent
      onRequestClose={close}
    >
      {body}
    </Modal>
  );
}
