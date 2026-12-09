import * as SecureStore from "expo-secure-store";
import { Appearance, Platform } from "react-native";
import { Uniwind } from "uniwind";

export type AppThemePreference = "light" | "dark" | "system";

const THEME_KEY = "hostylia.theme.preference";

export async function loadThemePreference(): Promise<AppThemePreference> {
  try {
    const raw = await SecureStore.getItemAsync(THEME_KEY);
    if (raw === "light" || raw === "dark" || raw === "system") return raw;
  } catch {
    // SecureStore unavailable (web/dev) — fall through to system
  }
  return "system";
}

export async function saveThemePreference(preference: AppThemePreference): Promise<void> {
  try {
    await SecureStore.setItemAsync(THEME_KEY, preference);
  } catch {
    // ignore persistence failures
  }
}

/**
 * Applies the preference to BOTH layers:
 * - `Appearance.setColorScheme` drives everything native: NativeTabs, Stack
 *   headers, Liquid Glass / blur materials, alerts, date pickers, keyboard.
 * - `Uniwind.setTheme` drives every `className` and `useCSSVariable`.
 *
 * Order matters for "system": the native override is cleared first
 * ("unspecified" on RN 0.86), so when Uniwind then reads
 * `Appearance.getColorScheme()` it gets the real OS scheme rather than the
 * previous forced one. (Uniwind 1.11 also calls `Appearance.setColorScheme`
 * itself; the explicit calls keep the contract if that ever changes.)
 */
export function applyThemePreference(preference: AppThemePreference): void {
  const isNative = Platform.OS !== "web";
  if (preference === "system") {
    if (isNative) Appearance.setColorScheme("unspecified");
    Uniwind.setTheme("system");
    return;
  }
  Uniwind.setTheme(preference);
  if (isNative) Appearance.setColorScheme(preference);
}

export async function initThemePreference(): Promise<AppThemePreference> {
  const preference = await loadThemePreference();
  applyThemePreference(preference);
  return preference;
}

export async function setThemePreference(preference: AppThemePreference): Promise<void> {
  applyThemePreference(preference);
  await saveThemePreference(preference);
}
