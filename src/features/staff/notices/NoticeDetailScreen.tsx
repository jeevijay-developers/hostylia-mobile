/**
 * One notice for staff (web NoticeViewDialog + NoticeRowMenu, as a pushed
 * screen): `?id=` from the list or a NOTICE notification.
 *
 * - Summary: category icon, title, phase / priority / category pills (colour
 *   + icon), the full message.
 * - Delivery: audience (with the stored recipient count of a custom
 *   audience), channels, when it went / goes out, expiry, author, created.
 * - Actions this caller may take (Hostel Admin: every notice; Warden: own
 *   notices): Edit (composer), Archive (a scheduled one is cancelled, an
 *   active one expires now), Restore (sheet), Delete (confirm). Archive and
 *   delete confirm with a native alert and haptics.
 * - The notice refreshes through the shell's realtime channel; pull to
 *   refresh; not found / error / skeleton states.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Archive,
  CalendarClock,
  CircleAlert,
  Hourglass,
  Lock,
  Pencil,
  RotateCcw,
  SearchX,
  Trash2,
  UserPen,
  Users,
} from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, View } from "react-native";

import {
  Banner,
  Button,
  Card,
  EmptyState,
  haptics,
  IconWell,
  KeyValueRow,
  Reveal,
  Screen,
  SkeletonCard,
  Text,
  TonePill,
  useNotify,
} from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { useNow } from "@/hooks/use-now";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { useFormatters } from "@/lib/format";
import { withInApp } from "@/schemas/notice";

import { StaffNoProperty } from "../components/StaffModuleGuard";
import { useStaffRealtime } from "../shared/live";
import { useStaffToday } from "../shared/today";
import { useStaffNavigator } from "../staff-navigator";
import type { StaffModuleProps } from "../staff-scope";
import { audienceText, noticeWhenText, NoticePhasePill, NoticePriorityPill } from "./components/NoticeBits";
import { RestoreNoticeSheet } from "./components/RestoreNoticeSheet";
import {
  canRestoreNotice,
  CATEGORY_VISUAL,
  CHANNEL_ICON,
  noticeActions,
  noticeErrorKey,
  noticePhase,
  noticeRowAccess,
  staffNoticesPermissions,
  type StaffNotice,
} from "./model";
import { useArchiveNotice, useDeleteNotice } from "./mutations";
import { readErrorKey, useNoticeAuthor, useStaffNotice } from "./queries";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function NoticeDetailScreen({ role, tenantId, propertyId, blockId, permissions }: StaffModuleProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const notify = useNotify();
  const nav = useStaffNavigator();
  const { userId } = useWorkspace();
  const params = useLocalSearchParams<{ id?: string }>();
  const noticeId = typeof params.id === "string" && UUID_RE.test(params.id) ? params.id : null;
  const scope = { tenantId, propertyId };
  const day = useStaffToday(propertyId);
  const fmt = useFormatters(day.tz);
  const now = useNow(30_000);
  const b7 = useBackendCapability("B7").status;
  useStaffRealtime(propertyId);

  const perms = staffNoticesPermissions(role, permissions.can, blockId);
  const noticeQ = useStaffNotice(scope, noticeId);
  const notice = noticeQ.data ?? null;
  const authorQ = useNoticeAuthor(scope, notice?.created_by ?? null);
  const archive = useArchiveNotice(b7);
  const remove = useDeleteNotice(b7);
  const [isRestoreOpen, setRestoreOpen] = useState(false);

  if (!propertyId) return <StaffNoProperty />;

  const confirmArchive = (n: StaffNotice) => {
    const phase = noticePhase(n, Date.now());
    haptics.warning();
    Alert.alert(
      phase === "SCHEDULED" ? t("staffNotices.archive.titleCancel") : t("staffNotices.archive.title"),
      phase === "SCHEDULED" ? t("staffNotices.archive.bodyCancel") : t("staffNotices.archive.body"),
      [
        { text: t("staffNotices.archive.keep"), style: "cancel" },
        {
          text: t("staffNotices.archive.confirm"),
          style: "destructive",
          onPress: () =>
            archive.mutate(
              { notice: n, phase },
              {
                onSuccess: (as) => {
                  notify.success(as === "CANCELLED" ? t("staffNotices.archive.doneCancelled") : t("staffNotices.archive.done"));
                },
                onError: (e) => {
                  notify.error(t(noticeErrorKey(e, "staffNotices.errors.archiveFailed")));
                },
              },
            ),
        },
      ],
    );
  };

  const confirmDelete = (n: StaffNotice) => {
    const phase = noticePhase(n, Date.now());
    haptics.warning();
    Alert.alert(
      t("staffNotices.delete.title"),
      phase === "SCHEDULED"
        ? t("staffNotices.delete.bodyScheduled", { title: n.title })
        : t("staffNotices.delete.bodySent", { title: n.title }),
      [
        { text: t("staffNotices.delete.keep"), style: "cancel" },
        {
          text: t("staffNotices.delete.confirm"),
          style: "destructive",
          onPress: () =>
            remove.mutate(
              { notice: n, phase },
              {
                onSuccess: () => {
                  notify.success(t("staffNotices.delete.done"));
                  if (router.canGoBack()) router.back();
                  else nav.toNotices();
                },
                onError: (e) => {
                  notify.error(t(noticeErrorKey(e, "staffNotices.errors.deleteFailed")));
                },
              },
            ),
        },
      ],
    );
  };

  let body;
  if (!noticeId) {
    body = <EmptyState icon={SearchX} title={t("staffNotices.detail.notFound")} description={t("staffNotices.detail.notFoundBody")} />;
  } else if (noticeQ.isLoading) {
    body = (
      <View className="gap-4" accessible accessibilityLabel={t("common.loading")}>
        <SkeletonCard />
        <SkeletonCard />
      </View>
    );
  } else if (noticeQ.isError && !notice) {
    body = (
      <EmptyState
        icon={CircleAlert}
        tone="danger"
        title={t(readErrorKey(noticeQ.error, "staffNotices.errors.loadOne"))}
        action={{ label: t("common.retry"), onPress: () => void noticeQ.refetch() }}
      />
    );
  } else if (!notice) {
    body = (
      <EmptyState
        icon={SearchX}
        title={t("staffNotices.detail.notFound")}
        description={t("staffNotices.detail.notFoundBody")}
        action={{ label: t("staffNotices.detail.backToList"), onPress: () => nav.toNotices() }}
      />
    );
  } else {
    const phase = noticePhase(notice, now);
    const category = CATEGORY_VISUAL[notice.category];
    const actions = noticeActions(notice, phase, noticeRowAccess(perms, notice, userId));
    const channels = withInApp(notice.channels);
    const isBusy = archive.isPending || remove.isPending;
    const hasActions = actions.canEdit || actions.canArchive || actions.canRestore || actions.canDelete;
    const archivedForever = phase === "ARCHIVED" && !canRestoreNotice(notice, phase);

    body = (
      <>
        <Reveal index={0}>
          <Card className="gap-4 p-5">
            <View className="flex-row items-start gap-3">
              <IconWell icon={category.icon} tone={category.tone} size={44} />
              <View className="min-w-0 flex-1 gap-2">
                <Text variant="title3" accessibilityRole="header" selectable>
                  {notice.title}
                </Text>
                <View className="flex-row flex-wrap gap-1.5">
                  <NoticePhasePill phase={phase} />
                  <NoticePriorityPill priority={notice.priority} />
                  <TonePill tone="neutral" icon={category.icon} label={t(`staffNotices.category.${notice.category}`)} />
                </View>
              </View>
            </View>
            <Text variant="body" selectable>
              {notice.body}
            </Text>
          </Card>
        </Reveal>

        {hasActions ? (
          <Reveal index={1}>
            <Card className="gap-3 p-5">
              <Text variant="headline" accessibilityRole="header">
                {t("staffNotices.detail.actionsTitle")}
              </Text>
              {actions.canEdit ? (
                <Button
                  label={t("staffNotices.detail.edit")}
                  icon={Pencil}
                  variant="secondary"
                  isFullWidth
                  haptic="selection"
                  isDisabled={isBusy}
                  onPress={() => nav.toNoticeCompose(notice.id)}
                />
              ) : null}
              {actions.canRestore ? (
                <Button
                  label={t("staffNotices.detail.restore")}
                  icon={RotateCcw}
                  isFullWidth
                  haptic="selection"
                  isDisabled={isBusy}
                  onPress={() => setRestoreOpen(true)}
                />
              ) : null}
              {actions.canArchive ? (
                <Button
                  label={phase === "SCHEDULED" ? t("staffNotices.detail.cancel") : t("staffNotices.detail.archive")}
                  icon={Archive}
                  variant="outline"
                  isFullWidth
                  isLoading={archive.isPending}
                  isDisabled={isBusy}
                  onPress={() => confirmArchive(notice)}
                />
              ) : null}
              {actions.canDelete ? (
                <Button
                  label={t("staffNotices.detail.delete")}
                  icon={Trash2}
                  variant="danger-soft"
                  isFullWidth
                  isLoading={remove.isPending}
                  isDisabled={isBusy}
                  onPress={() => confirmDelete(notice)}
                />
              ) : null}
              {archivedForever ? (
                <Banner tone="neutral" icon={Lock} description={t("staffNotices.detail.notRestorable")} />
              ) : null}
            </Card>
          </Reveal>
        ) : role === "WARDEN" ? (
          <Reveal index={1}>
            <Banner tone="info" icon={Lock} description={t("staffNotices.detail.notYours")} />
          </Reveal>
        ) : null}

        <Reveal index={2}>
          <Card padded={false}>
            <KeyValueRow icon={Users} label={t("staffNotices.detail.audience")} value={audienceText(t, notice)} />
            <KeyValueRow
              icon={CHANNEL_ICON.IN_APP}
              label={t("staffNotices.detail.channels")}
              value={channels.map((c) => t(`staffNotices.channel.${c}`)).join(", ")}
              hasDivider
            />
            <KeyValueRow
              icon={CalendarClock}
              label={t("staffNotices.detail.when")}
              value={noticeWhenText(t, notice, phase, fmt)}
              hasDivider
            />
            <KeyValueRow
              icon={Hourglass}
              label={t("staffNotices.detail.expires")}
              value={notice.expires_at ? `${fmt.date(notice.expires_at)}, ${fmt.time(notice.expires_at)}` : t("staffNotices.form.noExpiry")}
              hasDivider
            />
            <KeyValueRow
              icon={UserPen}
              label={t("staffNotices.detail.createdBy")}
              value={
                notice.created_by && notice.created_by === userId
                  ? t("staffNotices.detail.you")
                  : (authorQ.data ?? t("staffNotices.detail.staff"))
              }
              hasDivider
            />
            <KeyValueRow
              icon={CalendarClock}
              label={t("staffNotices.detail.created")}
              value={`${fmt.date(notice.created_at)}, ${fmt.time(notice.created_at)}`}
              hasDivider
            />
          </Card>
        </Reveal>
      </>
    );
  }

  return (
    <>
      <Screen
        bottomInset="safe"
        refreshing={noticeQ.isRefetching}
        onRefresh={() => {
          void noticeQ.refetch();
          if (notice?.created_by) void authorQ.refetch();
        }}
      >
        {body}
      </Screen>
      {notice && isRestoreOpen ? (
        <RestoreNoticeSheet key={notice.id} notice={notice} tz={day.tz} b7={b7} onClose={() => setRestoreOpen(false)} />
      ) : null}
    </>
  );
}
