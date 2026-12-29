/**
 * One notice (`/student/home/notice-detail?id=`), pushed from the Notices
 * list and the Home notice board. Web shows the full body inline in the card
 * ("Read more"); mobile gives it its own screen: priority (colour + icon +
 * text), category, published and expiry times on the property clock, and the
 * full, selectable body. Notices carry no attachments on web or in the
 * database, so there are none here.
 *
 * Opening it marks the notice read on this device and clears its
 * NOTICE_BROADCAST bell entry. An expired, archived or removed notice shows
 * "no longer available" (same audience and status rules as the list).
 */
import { useLocalSearchParams } from "expo-router";
import { CircleAlert, EyeOff, Megaphone } from "lucide-react-native";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { ListSeparator, AmbientGround, Card, EmptyState, IconWell, Screen, SkeletonCard, Text } from "@/design";
import { NOTICE_PRIORITY_VISUAL, NoticeMeta, NoticePriorityPill, useNoticeTimeText } from "@/features/notices/components";
import { isNoticeActive, noticePriority, noticeTime } from "@/features/notices/model";
import {
  useDismissNoticeAlerts,
  useNow,
  usePropertyDayKey,
  useStudentNotice,
  useStudentNoticeReads,
} from "@/features/notices/queries";
import { useShellWorkspace } from "@/features/shell/shell-workspace";
import { StudentKycGate } from "@/features/student/kyc/components";
import { useStudentSelf } from "@/lib/student-queries";

function StudentNoticeDetailScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ id?: string }>();
  const noticeId = typeof params.id === "string" && params.id ? params.id : null;
  const canView = useShellWorkspace().permissions.can("notices_view");
  const student = useStudentSelf();
  const propertyId = canView ? (student.data?.property_id ?? null) : null;
  const q = useStudentNotice(propertyId, noticeId);
  const now = useNow();
  const { tz, dayKey } = usePropertyDayKey(propertyId);
  const time = useNoticeTimeText(tz, dayKey);
  const reads = useStudentNoticeReads();
  const dismissAlerts = useDismissNoticeAlerts();

  const notice = q.data && isNoticeActive(q.data, now) ? q.data : null;
  const { markRead } = reads;
  const loadedId = notice?.id ?? null;
  const loadedTitle = notice?.title ?? null;
  const loadedBody = notice?.body ?? null;
  const loadedPublishedAt = notice?.published_at ?? null;
  const loadedCreatedAt = notice?.created_at ?? null;
  useEffect(() => {
    if (!loadedId || loadedTitle === null || loadedBody === null || !loadedCreatedAt) return;
    markRead(loadedId);
    dismissAlerts({
      id: loadedId,
      title: loadedTitle,
      body: loadedBody,
      published_at: loadedPublishedAt,
      created_at: loadedCreatedAt,
    });
  }, [dismissAlerts, loadedBody, loadedCreatedAt, loadedId, loadedPublishedAt, loadedTitle, markRead]);

  if (!canView) {
    return (
      <Screen>
        <Card>
          <EmptyState icon={EyeOff} title={t("notices.noAccessTitle")} description={t("notices.noAccessBody")} isCompact />
        </Card>
      </Screen>
    );
  }

  const isLoading = student.isLoading || (q.isLoading && !q.data);

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()} bottomInset="tabs">
      {isLoading ? (
        <View accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
          <SkeletonCard lines={5} />
        </View>
      ) : q.isError && !q.data ? (
        <Card>
          <EmptyState
            icon={CircleAlert}
            tone="danger"
            title={t("notices.loadError")}
            action={{ label: t("common.retry"), onPress: () => void q.refetch() }}
            isCompact
          />
        </Card>
      ) : !notice ? (
        <Card>
          <EmptyState icon={Megaphone} title={t("notices.missingTitle")} description={t("notices.missingBody")} isCompact />
        </Card>
      ) : (
        <Card className="gap-4 p-5">
          <View className="flex-row items-start gap-3">
            <IconWell
              icon={NOTICE_PRIORITY_VISUAL[noticePriority(notice.priority)].icon}
              tone={NOTICE_PRIORITY_VISUAL[noticePriority(notice.priority)].tone}
              size={44}
              shape="circle"
            />
            <View className="min-w-0 flex-1 gap-2">
              <Text variant="title2" selectable>
                {notice.title}
              </Text>
              <NoticePriorityPill priority={notice.priority} size="md" />
            </View>
          </View>
          <NoticeMeta notice={notice} now={now} tz={tz} dayKey={dayKey} />
          <Text variant="footnote" color="muted">
            {t("notices.publishedAt", { when: time.absolute(noticeTime(notice)) })}
          </Text>
          <ListSeparator />
          <Text variant="body" selectable className="leading-6">
            {notice.body}
          </Text>
        </Card>
      )}
    </Screen>
  );
}

/** Web gates notices until KYC is verified (src/lib/kyc.ts): the screen never mounts. */
export default function StudentNoticeDetailRoute() {
  return (
    <AmbientGround>
      <StudentKycGate>
        <StudentNoticeDetailScreen />
      </StudentKycGate>
    </AmbientGround>
  );
}
