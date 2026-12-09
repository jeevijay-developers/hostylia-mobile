/**
 * One parent notice (`/parent/home/notice-detail?id=`), pushed from the
 * parent Notices list, the Home notice board and NOTICE_BROADCAST
 * notifications (after B7 they carry `notice_id`).
 *
 * Same read rules as the list: the selected child's hostel, PUBLISHED,
 * audience ALL / PARENTS, `can_view_notices`, not expired (checked on a
 * ticking clock). Priority (colour + icon + words), category, published and
 * expiry times on the hostel clock, and the full selectable body. Notices
 * carry no attachments (web and DB), so there are none here.
 *
 * A notification link to a notice of a sibling's hostel (rows carry no
 * `student_id`; `?owner=` token) switches to that LINKED sibling once,
 * before the `can_view_notices` check (`useSwitchToNoticeOwner`).
 *
 * Opening it marks the notice read on this device and clears its
 * NOTICE_BROADCAST bell entry. Expired / archived / removed / not for
 * parents: "no longer available", never another audience's notice.
 */
import { useLocalSearchParams } from "expo-router";
import { CircleAlert, Megaphone } from "lucide-react-native";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, EmptyState, IconWell, Reveal, Screen, SkeletonCard, Text } from "@/design";
import { NOTICE_PRIORITY_VISUAL, NoticeMeta, NoticePriorityPill, useNoticeTimeText } from "@/features/notices/components";
import { isNoticeActive, noticePriority, noticeTime } from "@/features/notices/model";
import { useDismissNoticeAlerts, useNow, usePropertyDayKey } from "@/features/notices/queries";
import { useParentNoticeReads, useSwitchToNoticeOwner } from "@/features/parent/notices";
import { ParentNotSharedScreen, ParentScopeGate } from "@/features/parent/ParentScopeGate";
import { useParentNotice } from "@/features/parent/queries";
import type { ParentScope } from "@/features/parent/scope";
import type { ParentChild } from "@/lib/parent";

function NoticeDetail({ child, scope, noticeId }: { child: ParentChild; scope: ParentScope; noticeId: string | null }) {
  const { t } = useTranslation();
  const canView = child.can_view_notices;
  // No read without the flag (RLS would return nothing anyway).
  const q = useParentNotice(canView ? child : null, noticeId);
  const now = useNow();
  const { tz, dayKey } = usePropertyDayKey(child.property_id);
  const time = useNoticeTimeText(tz, dayKey);
  const reads = useParentNoticeReads(scope);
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

  // A link to a sibling's hostel notice switches to that linked child (then this screen remounts).
  const isSwitching = useSwitchToNoticeOwner({
    scope,
    child,
    noticeId,
    isMissing: !canView || (!q.isLoading && !q.isError && q.data === null),
    isSettled: !canView || !noticeId || q.isSuccess || q.isError,
  });
  const isLoading = (!!noticeId && q.isLoading && !q.data) || isSwitching;

  if (!canView && !isSwitching) return <ParentNotSharedScreen child={child} scope={scope} />;

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()} contentClassName="gap-4">
      <Text variant="subhead" color="muted" className="px-1">
        {t("parentNotices.fromHostel", { hostel: child.property_name })}
      </Text>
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
        <Reveal index={0}>
          <Card className="gap-4 p-5">
            <View className="flex-row items-start gap-3">
              <IconWell
                icon={NOTICE_PRIORITY_VISUAL[noticePriority(notice.priority)].icon}
                tone={NOTICE_PRIORITY_VISUAL[noticePriority(notice.priority)].tone}
                size={44}
                shape="circle"
              />
              <View className="min-w-0 flex-1 gap-2">
                <Text variant="title2" selectable accessibilityRole="header">
                  {notice.title}
                </Text>
                <View className="flex-row">
                  <NoticePriorityPill priority={notice.priority} size="md" />
                </View>
              </View>
            </View>
            <NoticeMeta notice={notice} now={now} tz={tz} dayKey={dayKey} />
            <Text variant="footnote" color="muted">
              {t("notices.publishedAt", { when: time.absolute(noticeTime(notice)) })}
            </Text>
            <View className="h-px bg-separator" />
            <Text variant="body" selectable className="leading-6">
              {notice.body}
            </Text>
          </Card>
        </Reveal>
      )}
    </Screen>
  );
}

export default function ParentNoticeDetailScreen() {
  const params = useLocalSearchParams<{ id?: string }>();
  const noticeId = typeof params.id === "string" && params.id ? params.id : null;
  return (
    <ParentScopeGate>
      {(child, scope) => <NoticeDetail key={child.student_id} child={child} scope={scope} noticeId={noticeId} />}
    </ParentScopeGate>
  );
}
