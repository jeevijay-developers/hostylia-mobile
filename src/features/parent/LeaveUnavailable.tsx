/**
 * Contract §5.2 (B15 leave): until `leave_requests_parent_read` is deployed
 * there is nothing a parent may read, so the Leave screens explain instead
 * of querying (their entry points are hidden too).
 */
import { Hourglass } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { Card, EmptyState, Screen } from "@/design";

export function ParentLeaveUnavailable({ isLoading }: { isLoading: boolean }) {
  const { t } = useTranslation();
  return (
    <Screen>
      <Card>
        <EmptyState
          icon={Hourglass}
          title={isLoading ? t("common.loading") : t("parentLeave.unavailableTitle")}
          description={isLoading ? undefined : t("parentLeave.unavailableBody")}
        />
      </Card>
    </Screen>
  );
}
