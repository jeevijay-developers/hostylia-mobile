/**
 * Named color values for React Native APIs that cannot consume NativeWind classes
 * (headers, ActivityIndicator, TextInput placeholderTextColor).
 * Keep in sync with global.css / web light tokens — do not invent one-offs in screens.
 */
export const colors = {
  background: "#F6F8F8",
  foreground: "#0A141E",
  card: "#FFFFFF",
  primary: "#00696F",
  primaryForeground: "#FFFFFF",
  muted: "#F0F3F3",
  mutedForeground: "#51606B",
  border: "#DCE4E7",
  destructive: "#DC2626",
  success: "#15803D",
  warning: "#B45309",
  info: "#00609C",
} as const;
