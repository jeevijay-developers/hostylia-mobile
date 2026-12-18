/**
 * Appearance picker for the student Profile hub: System / Light / Dark as a
 * glass pick list in the shared `Sheet`. Picking one reports it (the hub
 * applies and stores it with `useThemePreference`) and closes the sheet.
 */
import { Moon, Sun, SunMoon } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { GlassList, GlassListItem, Sheet, type GlyphComponent } from "@/design";
import { THEME_OPTIONS } from "@/features/shell/account-actions";
import type { AppThemePreference } from "@/theme/preference";

const OPTION_VISUAL: Readonly<Record<AppThemePreference, { icon: GlyphComponent; subKey: string }>> = {
  system: { icon: SunMoon, subKey: "account.hub.theme.systemSub" },
  light: { icon: Sun, subKey: "account.hub.theme.lightSub" },
  dark: { icon: Moon, subKey: "account.hub.theme.darkSub" },
};

export function ThemeSheet({
  isOpen,
  onOpenChange,
  value,
  onChange,
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  value: AppThemePreference;
  onChange: (next: AppThemePreference) => void;
}) {
  const { t } = useTranslation();
  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("account.hub.theme.title")}
      description={t("account.hub.theme.description")}
    >
      <GlassList>
        {THEME_OPTIONS.map((option) => (
          <GlassListItem
            key={option.value}
            icon={OPTION_VISUAL[option.value].icon}
            title={t(option.labelKey)}
            subtitle={t(OPTION_VISUAL[option.value].subKey)}
            isSelected={value === option.value}
            onPress={() => {
              onChange(option.value);
              onOpenChange(false);
            }}
          />
        ))}
      </GlassList>
    </Sheet>
  );
}
