import { View } from "react-native";
import {
  Activity,
  BedDouble,
  CalendarCheck,
  DoorOpen,
  Megaphone,
  MessageSquareWarning,
  Receipt,
  UserCog,
  UserPlus,
  Utensils,
  Wallet,
} from "lucide-react-native";

import { useThemeColors } from "@/theme/use-theme-colors";

/** Mirrors web `ActivityIcon` — gold/primary circle with type icon. */
export function WardenActivityIcon({ type }: { type: string }) {
  const colors = useThemeColors();

  const Icon =
    type === "Gate Pass Approved"
      ? DoorOpen
      : type === "Menu Published"
        ? Utensils
        : type === "Attendance Submitted"
          ? CalendarCheck
          : type === "Student Added"
            ? UserPlus
            : type === "Staff Invited"
              ? UserCog
              : type === "Allocation Created"
                ? BedDouble
                : type === "Payment Received"
                  ? Wallet
                  : type === "Invoice Created"
                    ? Receipt
                    : type === "Notice Created"
                      ? Megaphone
                      : type.startsWith("Complaint")
                        ? MessageSquareWarning
                        : Activity;

  return (
    <View
      className="mt-0.5 h-6 w-6 items-center justify-center rounded-full"
      style={{ backgroundColor: `${colors.primary}1A` }}
    >
      <Icon size={14} color={colors.primary} strokeWidth={2} />
    </View>
  );
}
