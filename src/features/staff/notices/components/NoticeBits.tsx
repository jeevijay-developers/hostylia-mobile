/**
 * Small notice pieces shared by the list, the detail and the composer
 * (web NoticeBadges / notice-meta): phase and priority pills (colour + icon),
 * the audience and "when" lines, and the list row.
 */
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { IconWell, ListRow, TonePill } from "@/design";
import type { Formatters } from "@/lib/format";
import type { NoticePriority } from "@/schemas/notice";

import {
  archivedReason,
  CATEGORY_VISUAL,
  isNoticeAudience,
  PHASE_VISUAL,
  PRIORITY_VISUAL,
  type NoticePhase,
  type StaffNotice,
} from "../model";

export function NoticePhasePill({ phase, size }: { phase: NoticePhase; size?: "sm" | "md" }) {
  const { t } = useTranslation();
  const v = PHASE_VISUAL[phase];
  return <TonePill tone={v.tone} icon={v.icon} label={t(`staffNotices.phase.${phase}`)} size={size} />;
}

export function NoticePriorityPill({ priority, size }: { priority: NoticePriority; size?: "sm" | "md" }) {
  const { t } = useTranslation();
  const v = PRIORITY_VISUAL[priority];
  return <TonePill tone={v.tone} icon={v.icon} label={t(`staffNotices.priority.${priority}`)} size={size} />;
}

/** "Everyone", "Residents", … or "Selected residents (12)" (web audienceText). */
export function audienceText(t: TFunction, n: { audience_type: string; recipientCount: number | null }): string {
  if (!isNoticeAudience(n.audience_type)) return n.audience_type;
  if (n.audience_type === "CUSTOM" && n.recipientCount !== null) {
    return t("staffNotices.audience.customCount", { count: n.recipientCount });
  }
  return t(`staffNotices.audience.${n.audience_type}`);
}

/** When the notice went / goes out, or why it is archived. */
export function noticeWhenText(t: TFunction, n: StaffNotice, phase: NoticePhase, fmt: Formatters): string {
  if (phase === "ACTIVE") {
    const at = n.published_at ?? n.publish_at;
    return at ? t("staffNotices.when.publishedAt", { at: fmt.dateTime(at) }) : t("staffNotices.when.published");
  }
  if (phase === "SCHEDULED") {
    if (n.status === "DRAFT" && !n.publish_at) return t("staffNotices.when.draft");
    return n.publish_at ? t("staffNotices.when.goesOutAt", { at: fmt.dateTime(n.publish_at) }) : t("staffNotices.when.draft");
  }
  const reason = archivedReason(n);
  if (reason.key === "expiredAt" && reason.at) return t("staffNotices.when.expiredAt", { at: fmt.dateTime(reason.at) });
  return t(`staffNotices.when.${reason.key}`);
}

export function NoticeRowView({
  notice,
  phase,
  fmt,
  onOpen,
}: {
  notice: StaffNotice;
  phase: NoticePhase;
  fmt: Formatters;
  onOpen: (n: StaffNotice) => void;
}) {
  const { t } = useTranslation();
  const category = CATEGORY_VISUAL[notice.category];
  const showPriority = notice.priority !== "NORMAL";
  return (
    <ListRow
      leading={<IconWell icon={category.icon} tone={category.tone} size={40} />}
      title={notice.title}
      subtitle={notice.body.replace(/\s+/g, " ").trim()}
      meta={`${audienceText(t, notice)} · ${noticeWhenText(t, notice, phase, fmt)}`}
      trailing={
        <View className="items-end gap-1">
          <NoticePhasePill phase={phase} size="sm" />
          {showPriority ? <NoticePriorityPill priority={notice.priority} size="sm" /> : null}
        </View>
      }
      trailingAccessibilityLabel={[
        t(`staffNotices.phase.${phase}`),
        showPriority ? t("staffNotices.a11y.priority", { priority: t(`staffNotices.priority.${notice.priority}`) }) : null,
      ]
        .filter(Boolean)
        .join(", ")}
      onPress={() => onOpen(notice)}
      accessibilityHint={t("staffNotices.list.rowHint")}
    />
  );
}
