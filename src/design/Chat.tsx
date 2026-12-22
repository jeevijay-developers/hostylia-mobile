/**
 * Chat primitives (iMessage / Google Messages feel, in Hostylia tokens):
 *
 * - `ChatDayDivider`: the centred day pill between days ("Today", "8 Dec").
 * - `ChatBubble`: one message. Mine = solid brand fill on the right; theirs
 *   = secondary surface on the left with the author label at the start of
 *   a run. Runs (same sender, close together) tighten spacing and show the
 *   time once, at the end. One accessibility element per bubble.
 * - `ChatReceipt`: "Sent" / "Seen" under the reader's newest message,
 *   colour + icon (never colour alone).
 * - `ChatComposer`: a pill field that grows to five lines plus a 44pt round
 *   send button. It does not handle the keyboard itself: the screen owns
 *   the ONE avoidance mechanism (a KeyboardAvoidingView around the thread).
 * - `ChatThreadSkeleton`: bubble-shaped placeholders.
 *
 * Bubbles are plain Views; pass `isNew` to fade a just-arrived bubble in
 * (Reanimated, Reduce Motion respected), never on the first render of a
 * long thread.
 */
import { Check, CheckCheck, SendHorizontal, type LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, TextInput, View } from "react-native";
import Animated from "react-native-reanimated";

import { cx } from "@/design/cx";
import { haptics } from "@/design/haptics";
import { enterFromBelow } from "@/design/Reveal";
import { Skeleton } from "@/design/Skeleton";
import { Text } from "@/design/Text";
import type { StatusTone } from "@/theme/status";
import { useCSSColor, useToneColors } from "@/theme/use-theme-colors";

export function ChatDayDivider({ label }: { label: string }) {
  return (
    <View className="items-center py-1" accessibilityRole="header" accessible accessibilityLabel={label}>
      <View className="rounded-full bg-surface-secondary px-3 py-1">
        <Text variant="caption1" color="muted" className="font-medium">
          {label}
        </Text>
      </View>
    </View>
  );
}

export type ChatBubbleProps = {
  body: string;
  isMine: boolean;
  /** Author label, shown above the first bubble of someone else's run. */
  author?: string;
  /** Shown under the last bubble of a run. */
  time?: string;
  isRunStart?: boolean;
  isRunEnd?: boolean;
  /** Fade + rise in (a message that arrived while the thread was open). */
  isNew?: boolean;
  /** Under the bubble (e.g. a `ChatReceipt`). */
  footer?: ReactNode;
  /** Spoken label: author, time and body in one element. */
  accessibilityLabel: string;
};

export function ChatBubble({
  body,
  isMine,
  author,
  time,
  isRunStart = true,
  isRunEnd = true,
  isNew = false,
  footer,
  accessibilityLabel,
}: ChatBubbleProps) {
  const content = (
    <View
      className={cx("max-w-[82%] gap-1", isMine ? "items-end self-end" : "items-start self-start", isRunStart ? "mt-2" : "mt-0.5")}
    >
      {!isMine && isRunStart && author ? (
        <Text variant="caption1" color="muted" className="px-3 font-medium" importantForAccessibility="no">
          {author}
        </Text>
      ) : null}
      <View
        accessible
        accessibilityLabel={accessibilityLabel}
        className={cx(
          "rounded-3xl px-4 py-2.5",
          isMine ? "bg-primary" : "border border-border bg-surface-secondary",
          // The tail corner only on the run's last bubble.
          isRunEnd ? (isMine ? "rounded-br-md" : "rounded-bl-md") : null,
        )}
        style={{ borderCurve: "continuous" }}
      >
        <Text variant="body" color={isMine ? "onPrimary" : "default"} selectable>
          {body}
        </Text>
      </View>
      {isRunEnd && (time || footer) ? (
        <View
          className={cx("flex-row items-center gap-2 px-2", isMine ? "justify-end" : "justify-start")}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          {time ? (
            <Text variant="caption2" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
              {time}
            </Text>
          ) : null}
          {footer}
        </View>
      ) : null}
    </View>
  );
  if (!isNew) return content;
  return (
    <Animated.View entering={enterFromBelow(0)} style={{ alignSelf: isMine ? "flex-end" : "flex-start", maxWidth: "100%" }}>
      {content}
    </Animated.View>
  );
}

export function ChatReceipt({ tone, icon: Icon, label }: { tone: StatusTone; icon: LucideIcon; label: string }) {
  const colors = useToneColors(tone);
  return (
    <View className="flex-row items-center gap-1">
      <Icon size={13} color={colors.fg} strokeWidth={2.4} />
      <Text variant="caption2" style={{ color: colors.fg }} className="font-medium">
        {label}
      </Text>
    </View>
  );
}

/** Ready-made receipts: sent (muted, one tick) and seen (brand, two ticks). */
export const chatReceiptIcons = { sent: Check, seen: CheckCheck } as const;

export type ChatComposerProps = {
  value: string;
  onChangeText: (value: string) => void;
  onSend: () => void;
  isSending?: boolean;
  placeholder: string;
  /** Spoken name of the field. */
  accessibilityLabel: string;
  sendLabel: string;
  maxLength?: number;
  isDisabled?: boolean;
};

/** Pill composer: grows to ~5 lines, 44pt send button (primary when there is text). */
export function ChatComposer({
  value,
  onChangeText,
  onSend,
  isSending = false,
  placeholder,
  accessibilityLabel,
  sendLabel,
  maxLength,
  isDisabled = false,
}: ChatComposerProps) {
  const fieldBg = useCSSColor("field");
  const fieldBorder = useCSSColor("fieldBorder");
  const placeholderColor = useCSSColor("fieldPlaceholder");
  const foreground = useCSSColor("fieldForeground");
  const onPrimary = useCSSColor("primaryForeground");
  const muted = useCSSColor("mutedForeground");
  const selection = useCSSColor("primary");
  const hasText = value.trim().length > 0;
  const canSend = hasText && !isSending && !isDisabled;

  return (
    <View className="flex-row items-end gap-2">
      <View
        className="min-h-11 flex-1 justify-center rounded-3xl border px-4"
        style={{ borderCurve: "continuous", backgroundColor: fieldBg, borderColor: fieldBorder }}
      >
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={placeholderColor}
          selectionColor={selection}
          accessibilityLabel={accessibilityLabel}
          editable={!isDisabled}
          multiline
          maxLength={maxLength}
          textAlignVertical="center"
          style={{ color: foreground, fontSize: 13.6, lineHeight: 17.6, maxHeight: 22 * 5 + 20, paddingVertical: 10 }}
        />
      </View>
      <Pressable
        onPress={() => {
          if (!canSend) return;
          haptics.impact();
          onSend();
        }}
        disabled={!canSend}
        accessibilityRole="button"
        accessibilityLabel={sendLabel}
        accessibilityState={{ disabled: !canSend, busy: isSending }}
        hitSlop={4}
        className={cx(
          "h-11 w-11 items-center justify-center rounded-full active:opacity-80",
          canSend ? "bg-primary" : "bg-surface-secondary",
        )}
      >
        {isSending ? (
          <ActivityIndicator size="small" color={muted} />
        ) : (
          <SendHorizontal size={20} color={canSend ? onPrimary : muted} strokeWidth={2.2} />
        )}
      </Pressable>
    </View>
  );
}

/**
 * A tap-to-fill starter line ("Hello! How is Aarav doing?") for an empty
 * thread. A button (not a choice): it puts the text in the composer, the
 * parent still sends it. Wraps for long lines and large text.
 */
export function ChatSuggestion({
  label,
  onPress,
  accessibilityHint,
}: {
  label: string;
  onPress: () => void;
  accessibilityHint?: string;
}) {
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        onPress();
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      className="max-w-full justify-center rounded-2xl border border-tone-brand-border bg-tone-brand-bg px-4 py-2.5 active:opacity-70"
      style={{ minHeight: 44, borderCurve: "continuous" }}
    >
      <Text variant="subhead" className="font-medium text-tone-brand">
        {label}
      </Text>
    </Pressable>
  );
}

export function ChatThreadSkeleton() {
  return (
    <View className="gap-3" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Skeleton className="h-6 w-20 self-center rounded-full" />
      <Skeleton className="h-12 w-3/4 rounded-3xl" />
      <Skeleton className="h-10 w-1/2 self-end rounded-3xl" />
      <Skeleton className="h-16 w-2/3 rounded-3xl" />
      <Skeleton className="h-10 w-2/5 self-end rounded-3xl" />
    </View>
  );
}
