import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { BrandLockup } from "@/design/BrandLockup";
import { IconWell } from "@/design/IconWell";
import { Text } from "@/design/Text";
import type { StatusTone } from "@/theme/status";
import { useCSSColor } from "@/theme/use-theme-colors";

/**
 * Full-screen status page for the auth flow (access pending, web hand-off,
 * biometric lock, role placeholders), on the Phase 1 design primitives: the
 * brand lockup, a tone icon well, title, subtitle and the actions below.
 */
export function AuthStatusScreen({
  icon,
  title,
  subtitle,
  tone = "brand",
  children,
}: {
  icon: LucideIcon;
  title: string;
  subtitle?: string;
  tone?: StatusTone;
  children?: ReactNode;
}) {
  // Uniwind class names do not reach SafeAreaView (a third-party view): with
  // `className` it had no background and dark mode showed light text on grey.
  const background = useCSSColor("background");
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: background }} edges={["top", "left", "right", "bottom"]}>
      <ScrollView
        contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: 24, paddingVertical: 32 }}
        showsVerticalScrollIndicator={false}
      >
        <View className="items-center">
          <BrandLockup height={32} isDecorative />
          <View className="mb-5 mt-10">
            <IconWell icon={icon} tone={tone} size={72} shape="circle" />
          </View>
          <Text variant="title2" className="text-center">
            {title}
          </Text>
          {subtitle ? (
            <Text variant="callout" color="muted" className="mt-2 max-w-sm text-center">
              {subtitle}
            </Text>
          ) : null}
        </View>
        <View className="mt-8 w-full max-w-sm self-center">{children}</View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Numbered step list (web access-pending style). */
export function AuthSteps({ steps }: { steps: string[] }) {
  return (
    <View className="gap-3">
      {steps.map((step, i) => (
        <View key={step} className="flex-row items-start gap-3">
          {/* The step number grows a little with Dynamic Type, then the circle grows with it (QA UX-5). */}
          <View className="min-h-7 min-w-7 items-center justify-center rounded-full bg-tone-brand-bg px-1.5">
            <Text variant="footnote" maxFontSizeMultiplier={1.6} className="font-semibold text-tone-brand">
              {String(i + 1)}
            </Text>
          </View>
          <Text variant="subhead" className="flex-1 pt-0.5">
            {step}
          </Text>
        </View>
      ))}
    </View>
  );
}
