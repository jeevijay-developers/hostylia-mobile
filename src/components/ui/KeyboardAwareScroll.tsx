import {
  createContext,
  useContext,
  useRef,
  type ReactNode,
} from "react";
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  View,
  type ScrollViewProps,
  type StyleProp,
  type ViewStyle,
} from "react-native";

import { TextInputField, type TextInputFieldProps } from "@/design/TextInputField";
import { useKeyboardFieldScroll } from "@/hooks/use-keyboard-field-scroll";

type KbApi = ReturnType<typeof useKeyboardFieldScroll>;

const KeyboardScrollContext = createContext<KbApi | null>(null);

export function useKeyboardScroll() {
  return useContext(KeyboardScrollContext);
}

/**
 * Wrap a form field so focusing its input scrolls it above the keyboard.
 * Pass `onFocus` into the TextInput / Input.
 */
export function KeyboardAwareField({
  children,
  className,
  style,
}: {
  children: ReactNode | ((api: { onFocus: () => void }) => ReactNode);
  className?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const kb = useKeyboardScroll();
  const fieldRef = useRef<View>(null);
  const onFocus = () => kb?.onFieldFocus(fieldRef);

  return (
    <View ref={fieldRef} collapsable={false} className={className} style={style}>
      {typeof children === "function" ? children({ onFocus }) : children}
    </View>
  );
}

type KeyboardAwareScrollProps = {
  children: ReactNode;
  /** Extra space under content in addition to keyboard height. */
  bottomExtra?: number;
  contentContainerStyle?: ScrollViewProps["contentContainerStyle"];
  className?: string;
  style?: StyleProp<ViewStyle>;
} & Omit<
  ScrollViewProps,
  "children" | "contentContainerStyle" | "ref" | "onScroll" | "scrollEventThrottle"
>;

/** Scroll screen that keeps the focused input above the keyboard (iOS + Android). */
export function KeyboardAwareScroll({
  children,
  bottomExtra = 24,
  contentContainerStyle,
  className,
  style,
  ...scrollProps
}: KeyboardAwareScrollProps) {
  const kb = useKeyboardFieldScroll();

  const basePadding =
    typeof contentContainerStyle === "object" &&
    contentContainerStyle != null &&
    !Array.isArray(contentContainerStyle) &&
    typeof (contentContainerStyle as ViewStyle).paddingBottom === "number"
      ? ((contentContainerStyle as ViewStyle).paddingBottom as number)
      : 40;

  return (
    <KeyboardScrollContext.Provider value={kb}>
      <KeyboardAvoidingView
        style={[{ flex: 1 }, style]}
        className={className}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={Platform.OS === "ios" ? 8 : 0}
      >
        <ScrollView
          ref={kb.scrollRef}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets
          onScroll={(event) => kb.onScroll(event.nativeEvent.contentOffset.y)}
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
          // Native large-title / transparent headers and the iOS tab bar inset
          // the content (V2 shell); callers may override.
          contentInsetAdjustmentBehavior="automatic"
          {...scrollProps}
          contentContainerStyle={[
            contentContainerStyle,
            { paddingBottom: basePadding + kb.keyboardHeight + bottomExtra },
          ]}
        >
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </KeyboardScrollContext.Provider>
  );
}

/**
 * A `TextInputField` that scrolls itself above the keyboard inside a
 * `KeyboardAwareScroll` (iOS + Android), keeping the caller's `onFocus`.
 */
export function KeyboardAwareTextField({ onFocus, ...props }: TextInputFieldProps) {
  return (
    <KeyboardAwareField>
      {(api) => (
        <TextInputField
          {...props}
          onFocus={(event) => {
            api.onFocus();
            onFocus?.(event);
          }}
        />
      )}
    </KeyboardAwareField>
  );
}
