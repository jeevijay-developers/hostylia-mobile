import { BlurView } from "expo-blur";
import { useBottomSheet, useDialog } from "heroui-native";
import { Pressable, StyleSheet, View } from "react-native";
import { useUniwind } from "uniwind";

type ModalBlurBackdropProps = {
  onPress?: () => void;
};

/**
 * Frosted backdrop for modals/sheets. iOS uses native BlurView blur; Android
 * uses BlurView's default semi-transparent layer plus a dim overlay (true blur
 * on Android requires BlurTargetView wrapping the screen content).
 */
export function ModalBlurBackdrop({ onPress }: ModalBlurBackdropProps) {
  const { theme } = useUniwind();
  const isDark = theme.includes("dark");

  return (
    <Pressable
      style={StyleSheet.absoluteFill}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Close"
    >
      <BlurView
        intensity={isDark ? 60 : 50}
        tint={isDark ? "dark" : "light"}
        style={StyleSheet.absoluteFill}
      />
      <View
        pointerEvents="none"
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: isDark
              ? "rgba(0, 0, 0, 0.38)"
              : "rgba(0, 0, 0, 0.24)",
          },
        ]}
      />
    </Pressable>
  );
}

/** Use inside Dialog.Portal instead of Dialog.Overlay. */
export function BlurredDialogOverlay() {
  const { isOpen, onOpenChange } = useDialog();
  if (!isOpen) return null;
  return <ModalBlurBackdrop onPress={() => onOpenChange(false)} />;
}

/** Use inside BottomSheet.Portal instead of BottomSheet.Overlay. */
export function BlurredBottomSheetOverlay() {
  const { isOpen, onOpenChange } = useBottomSheet();
  if (!isOpen) return null;
  return <ModalBlurBackdrop onPress={() => onOpenChange(false)} />;
}
