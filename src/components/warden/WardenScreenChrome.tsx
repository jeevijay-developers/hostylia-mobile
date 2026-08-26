import { View } from "react-native";

/** Simple flex wrapper — safe area + header live in warden `_layout`. */
export function WardenScreenChrome({ children }: { children: React.ReactNode }) {
  return <View className="flex-1 bg-background">{children}</View>;
}
