/**
 * Header property-switcher pill for the Hostel Admin tab roots (V2-PLAN §4).
 * Shows the active property; opens the switcher form sheet
 * (`/admin/switch-property`) when the admin can read more than one.
 *
 * iOS 26 already wraps header bar items in a Liquid Glass capsule, so the
 * pill draws no fill of its own there; elsewhere it is a tonal pill on the
 * opaque header. 44pt touch target, labelled for screen readers.
 */
import { useRouter } from "expo-router";
import { Building2, ChevronsUpDown } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import { cx } from "@/design/cx";
import { hasLiquidGlass } from "@/design/GlassSurface";
import { haptics } from "@/design/haptics";
import { Text } from "@/design/Text";
import { adminStack } from "@/lib/routes";
import { MIN_TOUCH_TARGET } from "@/theme/tokens";
import { useCSSColor } from "@/theme/use-theme-colors";

import { useAdminProperty } from "./admin-property";

const PILL_MAX_WIDTH = 150;

export function AdminPropertyPill() {
  const { t } = useTranslation();
  const router = useRouter();
  const { active, properties } = useAdminProperty();
  const primary = useCSSColor("primary");
  const muted = useCSSColor("mutedForeground");

  const name = active?.name ?? t("shell.property.none");
  const canSwitch = properties.length > 1;

  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        router.push(adminStack.switchProperty);
      }}
      disabled={!canSwitch}
      accessibilityRole="button"
      accessibilityLabel={t("shell.property.pillLabel", { name })}
      accessibilityHint={canSwitch ? t("shell.property.pillHint") : undefined}
      accessibilityState={{ disabled: !canSwitch }}
      hitSlop={4}
      className="justify-center"
      style={{ minHeight: MIN_TOUCH_TARGET }}
    >
      <View
        className={cx(
          "flex-row items-center gap-1.5 rounded-full",
          hasLiquidGlass ? "px-1" : "border border-border bg-default px-3 py-1.5",
        )}
        style={{ maxWidth: PILL_MAX_WIDTH }}
      >
        <Building2 size={15} color={primary} strokeWidth={2} />
        <Text
          variant="footnote"
          className="shrink font-semibold"
          numberOfLines={1}
          maxFontSizeMultiplier={1.3}
        >
          {name}
        </Text>
        {canSwitch ? <ChevronsUpDown size={13} color={muted} strokeWidth={2} /> : null}
      </View>
    </Pressable>
  );
}
