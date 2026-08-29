import { useToast, type ToastVariant } from "heroui-native";
import { useCallback } from "react";

import { LiquidGlassToast } from "@/components/ui/LiquidGlassToast";

export type AppToastOptions = {
  variant?: ToastVariant;
  label: string;
  description?: string;
  duration?: number | "persistent";
};

/**
 * App-wide toast helper: liquid-glass surface, swipe to dismiss, no close button.
 */
export function useAppToast() {
  const { toast, isToastVisible } = useToast();

  const show = useCallback(
    (options: AppToastOptions) => {
      const { variant = "default", label, description, duration } = options;
      return toast.show({
        duration,
        component: (props) => (
          <LiquidGlassToast
            {...props}
            variant={variant}
            label={label}
            description={description}
          />
        ),
      });
    },
    [toast],
  );

  return {
    show,
    hide: toast.hide,
    isToastVisible,
  };
}
