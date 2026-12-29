/**
 * Toasts: transient feedback on a glass surface (HeroUI toast host, swipe
 * to dismiss, no close button), always tone icon + text.
 *
 * `const notify = useNotify();`
 * - `notify.success(t("…saved"))`, `notify.error(title, description)`,
 *   `notify.warning(…)`, `notify.info(…)`.
 * - success / warning / error also fire the matching haptic, so a confirmed
 *   server action needs only one call.
 * - Errors are not auto-dismissed quickly (6 s) so they can be read.
 */
import { Toast, useToast, type ToastComponentProps, type ToastVariant } from "heroui-native";
import { useCallback, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { FadeIn, FadeOut } from "react-native-reanimated";

import { GlassSurface } from "@/design/GlassSurface";
import { haptics } from "@/design/haptics";
import { toneSpecs, type StatusTone } from "@/theme/status";
import { radius } from "@/theme/tokens";
import { useToneColors } from "@/theme/use-theme-colors";

/** HeroUI toast variant → status tone (icon + colour). */
const VARIANT_TONE: Record<ToastVariant, StatusTone> = {
  default: "info",
  accent: "brand",
  success: "success",
  warning: "warning",
  danger: "danger",
};

/** A short fade in place of the library's springy slide. */
const TOAST_FADE = {
  entering: { top: FadeIn.duration(180), bottom: FadeIn.duration(180) },
  exiting: { top: FadeOut.duration(160), bottom: FadeOut.duration(160) },
};

export type GlassToastProps = ToastComponentProps & {
  variant?: ToastVariant;
  label?: string;
  description?: string;
};

/** The toast body: glass background, tone icon, title and description. */
export function GlassToast({ variant = "default", label, description, ...toastProps }: GlassToastProps) {
  const tone = VARIANT_TONE[variant];
  const colors = useToneColors(tone);
  const Icon = toneSpecs[tone].icon;
  return (
    <Toast
      {...toastProps}
      variant={variant}
      isSwipeable
      animation={TOAST_FADE}
      className="flex-row items-start gap-3 overflow-hidden border-0 bg-transparent"
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      background={
        <Toast.Background>
          <GlassSurface radius={radius.xl + 4} style={StyleSheet.absoluteFill} />
        </Toast.Background>
      }
    >
      <View className="mt-0.5">
        <Icon size={20} color={colors.fg} strokeWidth={2.2} />
      </View>
      <View className="min-w-0 flex-1 pr-1">
        {label ? <Toast.Title>{label}</Toast.Title> : null}
        {description ? <Toast.Description>{description}</Toast.Description> : null}
      </View>
    </Toast>
  );
}

export type NotifyOptions = {
  variant?: ToastVariant;
  label: string;
  description?: string;
  /** ms, or "persistent". Defaults: 4 s, errors 6 s. */
  duration?: number | "persistent";
  /** Fire the matching haptic (default true for success/warning/danger). */
  hasHaptic?: boolean;
};

export function useNotify() {
  const { toast, isToastVisible } = useToast();

  const show = useCallback(
    ({ variant = "default", label, description, duration, hasHaptic = true }: NotifyOptions) => {
      if (hasHaptic) {
        if (variant === "success") haptics.success();
        else if (variant === "warning") haptics.warning();
        else if (variant === "danger") haptics.error();
      }
      return toast.show({
        duration: duration ?? (variant === "danger" ? 6000 : 4000),
        component: (props) => (
          <GlassToast {...props} variant={variant} label={label} description={description} />
        ),
      });
    },
    [toast],
  );

  return useMemo(
    () => ({
      show,
      success: (label: string, description?: string) => show({ variant: "success", label, description }),
      error: (label: string, description?: string) => show({ variant: "danger", label, description }),
      warning: (label: string, description?: string) => show({ variant: "warning", label, description }),
      info: (label: string, description?: string) => show({ variant: "default", label, description }),
      hide: toast.hide,
      isToastVisible,
    }),
    [show, toast.hide, isToastVisible],
  );
}
