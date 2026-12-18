/**
 * Student Profile hub (`/student/settings`), a full-screen glass page pushed
 * on the outer Stack by the header avatar (Home and every tab root). Other
 * roles keep the shared Profile & Settings sheet.
 */
import { StudentProfileHub } from "@/features/student/profile-hub/ProfileHubScreen";

export default function StudentProfileHubRoute() {
  return <StudentProfileHub />;
}
