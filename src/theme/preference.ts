import * as SecureStore from "expo-secure-store";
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

export function applyThemePreference(preference: AppThemePreference): void {
  Uniwind.setTheme(preference);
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
