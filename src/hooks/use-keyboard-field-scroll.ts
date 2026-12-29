import { useEffect, useRef, useState, type RefObject } from "react";
import { Dimensions, Keyboard, Platform, ScrollView, View } from "react-native";

export function useKeyboardFieldScroll() {
  const scrollRef = useRef<ScrollView>(null);
  const scrollYRef = useRef(0);
  const keyboardHeightRef = useRef(0);
  const focusedFieldRef = useRef<View | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  function ensureFocusedFieldVisible() {
    const target = focusedFieldRef.current;
    if (!target) return;
    target.measureInWindow((_x, windowY, _w, height) => {
      const screenHeight = Dimensions.get("window").height;
      const kb = keyboardHeightRef.current;
      const visibleBottom = screenHeight - kb - 48;
      const fieldBottom = windowY + height + 12;
      if (fieldBottom <= visibleBottom) return;
      scrollRef.current?.scrollTo({
        y: scrollYRef.current + (fieldBottom - visibleBottom),
        animated: false,
      });
    });
  }

  useEffect(() => {
    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";

    const showSub = Keyboard.addListener(showEvent, (e) => {
      keyboardHeightRef.current = e.endCoordinates.height;
      setKeyboardHeight(e.endCoordinates.height);
      requestAnimationFrame(() => {
        setTimeout(
          ensureFocusedFieldVisible,
          Platform.OS === "android" ? 50 : 0,
        );
      });
    });
    const hideSub = Keyboard.addListener(hideEvent, () => {
      keyboardHeightRef.current = 0;
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  function onFieldFocus(fieldRef: RefObject<View | null>) {
    focusedFieldRef.current = fieldRef.current;
    if (keyboardHeightRef.current > 0) {
      setTimeout(ensureFocusedFieldVisible, 50);
    }
  }

  return {
    scrollRef,
    keyboardHeight,
    keyboardOpen: keyboardHeight > 0,
    onFieldFocus,
    onScroll: (y: number) => {
      scrollYRef.current = y;
    },
  };
}
