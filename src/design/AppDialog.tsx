/**
 * AppDialog: the app's own confirmation dialog, in place of the native
 * `Alert`. `appAlert(title, message?, buttons?)` takes the same arguments as
 * `Alert.alert`, so any code (also outside React) can ask:
 *
 *   appAlert(t("common.signOut"), t("common.signOutConfirm"), [
 *     { text: t("common.cancel"), style: "cancel" },
 *     { text: t("common.signOut"), style: "destructive", onPress: signOut },
 *   ]);
 *
 * - `AppDialogHost` (once, in the root layout) draws it: a dimmed screen and
 *   a glass panel like the app's sheets, fading in and out.
 * - One or two short buttons sit side by side, cancel first; more (or long
 *   ones) are stacked, cancel last.
 * - Back and a tap outside mean cancel, when there is a cancel button.
 * - iOS: a FullWindowOverlay, because sheets live in one too and a Modal
 *   would open underneath them.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type AlertButton,
} from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { FullWindowOverlay } from "react-native-screens";

import { useAquaFill } from "@/design/glass/GlowButton";
import { haptics } from "@/design/haptics";
import { useCSSColor, useGlassUi } from "@/theme/use-theme-colors";

export type AppAlertButton = Pick<AlertButton, "text" | "style"> & { onPress?: () => void };

type DialogRequest = { id: number; title: string; message?: string; buttons: readonly AppAlertButton[] };

const FADE_MS = 160;
/** Longest label that still fits half the panel at the default font size. */
const SIDE_BY_SIDE_MAX = 14;

let queue: readonly DialogRequest[] = [];
let nextId = 1;
const listeners = new Set<() => void>();

function setQueue(next: readonly DialogRequest[]) {
  queue = next;
  listeners.forEach((listener) => listener());
}

/** Asks in the app's own dialog. Same arguments as `Alert.alert`; without buttons it shows "OK". */
export function appAlert(title: string, message?: string, buttons: readonly AppAlertButton[] = []) {
  setQueue([...queue, { id: nextId++, title, message, buttons }]);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function DialogButton({ button, isRow, onPress }: { button: AppAlertButton; isRow: boolean; onPress: () => void }) {
  const c = useGlassUi();
  const aqua = useAquaFill();
  const look =
    button.style === "destructive"
      ? { fill: c.dangerFill, rim: c.dangerRim, ink: c.dangerInk }
      : button.style === "cancel"
        ? { fill: c.pillFill, rim: c.pillRim, ink: c.pillInk }
        : { fill: aqua, rim: aqua, ink: c.buttonInk };
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={button.text}
      style={({ pressed }) => [
        styles.button,
        isRow && styles.flex,
        { backgroundColor: look.fill, borderColor: look.rim },
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.buttonText, { color: look.ink }]} maxFontSizeMultiplier={1.5}>
        {button.text}
      </Text>
    </Pressable>
  );
}

function DialogPanel({ request, onChoose }: { request: DialogRequest; onChoose: (button: AppAlertButton | null) => void }) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const scrim = useCSSColor("scrim");
  const { height } = useWindowDimensions();
  const buttons = request.buttons.length > 0 ? request.buttons : [{ text: t("common.ok") }];
  const cancel = buttons.find((b) => b.style === "cancel") ?? null;
  const others = buttons.filter((b) => b !== cancel);
  const isRow = buttons.length <= 2 && buttons.every((b) => (b.text ?? "").length <= SIDE_BY_SIDE_MAX);
  const ordered = cancel ? (isRow ? [cancel, ...others] : [...others, cancel]) : others;
  return (
    <Animated.View entering={FadeIn.duration(FADE_MS)} exiting={FadeOut.duration(FADE_MS)} style={styles.host}>
      {/* Two layers of the theme scrim: a dialog dims more than a sheet. */}
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: scrim }]} />
      <Pressable
        style={[StyleSheet.absoluteFill, { backgroundColor: scrim }]}
        onPress={() => (cancel ? onChoose(cancel) : undefined)}
        accessible={false}
        importantForAccessibility="no"
      />
      <View
        accessibilityViewIsModal
        accessibilityRole="alert"
        style={[styles.panel, { backgroundColor: c.sheetGroundTop, borderColor: c.cardRim, maxHeight: height * 0.8 }]}
      >
        <ScrollView style={styles.scroll} contentContainerStyle={styles.text} bounces={false}>
          <Text accessibilityRole="header" style={[styles.title, { color: c.ink }]} maxFontSizeMultiplier={1.5}>
            {request.title}
          </Text>
          {request.message ? (
            <Text style={[styles.message, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.6}>
              {request.message}
            </Text>
          ) : null}
        </ScrollView>
        <View style={isRow ? styles.row : styles.column}>
          {ordered.map((button, index) => (
            <DialogButton key={`${index}-${button.text}`} button={button} isRow={isRow} onPress={() => onChoose(button)} />
          ))}
        </View>
      </View>
    </Animated.View>
  );
}

/** Mounted once in the root layout; shows the oldest open request. */
export function AppDialogHost() {
  const current = useSyncExternalStore(subscribe, () => queue[0] ?? null);
  // Android: the Modal window stays until the fade-out has ended.
  const [isWindowOpen, setWindowOpen] = useState(false);
  if (current && !isWindowOpen) setWindowOpen(true);
  useEffect(() => {
    if (current || !isWindowOpen) return;
    const id = setTimeout(() => setWindowOpen(false), FADE_MS + 40);
    return () => clearTimeout(id);
  }, [current, isWindowOpen]);

  if (!current && !isWindowOpen) return null;

  const choose = (button: AppAlertButton | null) => {
    if (!current) return;
    setQueue(queue.filter((request) => request.id !== current.id));
    if (button?.style === "destructive") haptics.impact();
    else haptics.selection();
    button?.onPress?.();
  };
  const panel = current ? <DialogPanel key={current.id} request={current} onChoose={choose} /> : null;

  if (Platform.OS === "ios") {
    return (
      <FullWindowOverlay>
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {panel}
        </View>
      </FullWindowOverlay>
    );
  }
  return (
    <Modal
      visible
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        const cancel = current?.buttons.find((b) => b.style === "cancel");
        if (cancel) choose(cancel);
        else if (current && current.buttons.length === 0) choose(null);
      }}
    >
      {panel}
    </Modal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  host: { flex: 1, alignItems: "center", justifyContent: "center", padding: 28 },
  panel: { width: "100%", maxWidth: 400, borderRadius: 28, borderWidth: 1, borderCurve: "continuous", padding: 22, gap: 22 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  text: { gap: 8 },
  title: { fontSize: 19.2, lineHeight: 24.8, fontWeight: "700", letterSpacing: -0.2 },
  message: { fontSize: 13.6, lineHeight: 19.6 },
  row: { flexDirection: "row", gap: 12 },
  column: { gap: 10 },
  button: {
    minHeight: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderCurve: "continuous",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  buttonText: { fontSize: 14.4, fontWeight: "700", textAlign: "center" },
  pressed: { opacity: 0.85 },
});
