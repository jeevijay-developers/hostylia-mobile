/**
 * ComposerBar: the pinned input bar under a chat thread (iMessage /
 * Google Messages). It is chrome, so it sits on the one translucent material
 * (`GlassSurface`: Liquid Glass on iOS 26, blur below, M3 tonal wash on
 * Android) with a hairline top edge, and never scrolls with the messages.
 *
 * Place it as the LAST child of the screen's KeyboardAvoidingView, after the
 * ScrollView (flex: 1). It pads itself by the bottom safe area — measured
 * natively, so it clears the floating native tab bar — and drops that
 * padding while the keyboard is up, so it rides right on the keyboard.
 */
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { Keyboard, Platform, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { GlassSurface } from "@/design/GlassSurface";

/** True while the software keyboard is shown (will-show on iOS, did-show on Android). */
export function useKeyboardVisible(): boolean {
  const [isVisible, setVisible] = useState(false);
  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const show = Keyboard.addListener(showEvent, () => setVisible(true));
    const hide = Keyboard.addListener(hideEvent, () => setVisible(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return isVisible;
}

const BAR_EDGE = { borderWidth: 0, borderTopWidth: StyleSheet.hairlineWidth } as const;

export function ComposerBar({ children }: { children: ReactNode }) {
  const isKeyboardVisible = useKeyboardVisible();
  return (
    <GlassSurface radius={0} className="border-separator" style={BAR_EDGE}>
      <SafeAreaView edges={isKeyboardVisible ? [] : ["bottom"]} mode="padding">
        <View className="gap-1.5 px-4 pb-2 pt-2">{children}</View>
      </SafeAreaView>
    </GlassSurface>
  );
}
