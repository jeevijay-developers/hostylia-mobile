/**
 * Profile & Settings (`/accountant/settings`), a native form sheet on the outer
 * Stack, opened by the header avatar. One shared, role-aware implementation.
 */
import { ProfileSettingsSheet } from "@/features/shell/ProfileSettingsSheet";

export default function SettingsSheetRoute() {
  return <ProfileSettingsSheet />;
}
