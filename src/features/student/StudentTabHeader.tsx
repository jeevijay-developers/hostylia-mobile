/**
 * StudentTabHeader: `TabRootHeader` wired for the student tab roots (Home,
 * Fees, Gate Pass, Mess, Complaints): the student's own photo / initials
 * opening the Profile hub (`/student/settings`), and the bell (unread dot) opening
 * Notifications. The tab's Stack hides its native header for the root.
 */
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { TabRootHeader } from "@/design/glass/GlassHeaders";
import { useUnreadNotificationCount } from "@/lib/notifications";
import { sharedRoutes, studentStack } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";

export function StudentTabHeader({ title, subtitle }: { title: string; subtitle?: string | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const unread = useUnreadNotificationCount();
  const student = useStudentSelf().data;
  return (
    <TabRootHeader
      title={title}
      subtitle={subtitle}
      unread={unread}
      onBell={() => router.push(sharedRoutes.notifications)}
      bellLabel={unread > 0 ? t("shell.notificationsUnread", { count: unread }) : t("shell.notifications")}
      avatar={{
        name: student?.full_name,
        photoPath: student?.photo_path,
        onPress: () => router.push(studentStack.settings),
        accessibilityLabel: t("shell.openProfile"),
      }}
    />
  );
}
