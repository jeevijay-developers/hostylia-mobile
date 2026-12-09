/**
 * Student Notices UI (web NoticeCard / NoticeBoardSection, native shape):
 * priority is colour + icon + text, category is an icon + label, "New" is a
 * brand pill (never colour alone), expiry turns warning-toned within 48 h.
 */
import {
  Bell,
  BookOpen,
  Building2,
  Clock,
  Hourglass,
  Megaphone,
  PartyPopper,
  Siren,
  Sparkles,
  TriangleAlert,
  UtensilsCrossed,
  Wrench,
  type LucideIcon,
} from "lucide-react-native";
import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, IconWell, Text, TonePill } from "@/design";
import { useFormatters } from "@/lib/format";
import { toneSpecs, type StatusTone } from "@/theme/status";
import { useCSSColor, useToneColors } from "@/theme/use-theme-colors";

import {
  expiryInfo,
  noticeCategory,
  noticePriority,
  noticeTime,
  toMs,
  type DayKeyOf,
  type NoticeCategory,
  type NoticePriority,
  type StudentNotice,
} from "./model";

export const NOTICE_PRIORITY_VISUAL: Readonly<Record<NoticePriority, { tone: StatusTone; icon: LucideIcon }>> = {
  URGENT: { tone: "danger", icon: TriangleAlert },
  IMPORTANT: { tone: "warning", icon: Megaphone },
  NORMAL: { tone: "info", icon: Bell },
};

export const NOTICE_CATEGORY_ICON: Readonly<Record<NoticeCategory, LucideIcon>> = {
  MESS: UtensilsCrossed,
  MAINTENANCE: Wrench,
  ACADEMIC: BookOpen,
  FACILITIES: Building2,
  EVENT: PartyPopper,
  EMERGENCY: Siren,
};

export function NoticePriorityPill({ priority, size = "sm" }: { priority: string; size?: "sm" | "md" }) {
  const { t } = useTranslation();
  const p = noticePriority(priority);
  const visual = NOTICE_PRIORITY_VISUAL[p];
  return (
    <TonePill
      tone={visual.tone}
      icon={visual.icon}
      size={size}
      label={t(`notices.priority.${p}`)}
      accessibilityLabel={t("notices.priorityA11y", { priority: t(`notices.priority.${p}`) })}
    />
  );
}

export function NoticeNewPill() {
  const { t } = useTranslation();
  return <TonePill tone="brand" icon={Sparkles} label={t("notices.new")} />;
}

/** "Published 3 days ago", "Expires tomorrow, 6:00 pm" … on the property clock. */
export function useNoticeTimeText(tz: string | null, dayKey: DayKeyOf) {
  const { t } = useTranslation();
  const fmt = useFormatters(tz);
  const relative = useCallback(
    (iso: string, now: number) => {
      const then = toMs(iso);
      if (!then) return "";
      const minutes = Math.max(0, Math.floor((now - then) / 60_000));
      if (minutes < 1) return t("notices.time.justNow");
      if (minutes < 60) return t("notices.time.minutes", { count: minutes });
      const hours = Math.floor(minutes / 60);
      if (hours < 24) return t("notices.time.hours", { count: hours });
      const days = Math.floor(hours / 24);
      if (days < 30) return t("notices.time.days", { count: days });
      return fmt.date(iso);
    },
    [fmt, t],
  );
  const published = useCallback(
    (n: StudentNotice, now: number) => t("notices.published", { when: relative(noticeTime(n), now) }),
    [relative, t],
  );
  const expiry = useCallback(
    (n: StudentNotice, now: number) => {
      const info = expiryInfo(n, now, dayKey);
      if (!info) return null;
      const time = fmt.time(info.iso);
      const text =
        info.days === 0
          ? t("notices.expires.today", { time })
          : info.days === 1
            ? t("notices.expires.tomorrow", { time })
            : t("notices.expires.on", { date: info.isSameYear ? fmt.dayMonth(info.iso) : fmt.date(info.iso), time });
      return { text, isSoon: info.isSoon };
    },
    [dayKey, fmt, t],
  );
  return { relative, published, expiry, absolute: (iso: string) => `${fmt.date(iso)}, ${fmt.time(iso)}` };
}

function MetaItem({ icon: Icon, label, tone }: { icon: LucideIcon; label: string; tone?: StatusTone }) {
  const muted = useCSSColor("mutedForeground");
  const toneColors = useToneColors(tone ?? "neutral");
  const color = tone ? toneColors.fg : muted;
  return (
    <View className="flex-row items-center gap-1">
      <Icon size={13} color={color} strokeWidth={2} />
      <Text variant="caption1" color={tone ? "inherit" : "muted"} className={tone ? `font-semibold ${toneSpecs[tone].className.text}` : undefined}>
        {label}
      </Text>
    </View>
  );
}

/** Category · published · expiry, wrapped. */
export function NoticeMeta({
  notice,
  now,
  tz,
  dayKey,
}: {
  notice: StudentNotice;
  now: number;
  tz: string | null;
  dayKey: DayKeyOf;
}) {
  const { t } = useTranslation();
  const time = useNoticeTimeText(tz, dayKey);
  const category = noticeCategory(notice.category);
  const expiry = time.expiry(notice, now);
  return (
    <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
      {category ? <MetaItem icon={NOTICE_CATEGORY_ICON[category]} label={t(`notices.category.${category}`)} /> : null}
      <MetaItem icon={Clock} label={time.published(notice, now)} />
      {expiry ? <MetaItem icon={Hourglass} label={expiry.text} tone={expiry.isSoon ? "warning" : undefined} /> : null}
    </View>
  );
}

/** One notice in the feed: priority well, title (+ New), two-line preview, meta. Opens the detail. */
export function NoticeCard({
  notice,
  isUnread,
  now,
  tz,
  dayKey,
  onPress,
}: {
  notice: StudentNotice;
  isUnread: boolean;
  now: number;
  tz: string | null;
  dayKey: DayKeyOf;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const p = noticePriority(notice.priority);
  const visual = NOTICE_PRIORITY_VISUAL[p];
  const time = useNoticeTimeText(tz, dayKey);
  const a11y = [
    isUnread ? t("notices.new") : null,
    t("notices.priorityA11y", { priority: t(`notices.priority.${p}`) }),
    notice.title,
    time.published(notice, now),
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <Card
      onPress={onPress}
      accessibilityLabel={a11y}
      accessibilityHint={t("notices.openHint")}
      className="flex-row gap-3"
    >
      <IconWell icon={visual.icon} tone={visual.tone} size={40} shape="circle" />
      <View className="min-w-0 flex-1 gap-1.5">
        <View className="flex-row items-start gap-2">
          <Text variant="headline" className={isUnread ? "min-w-0 flex-1" : "min-w-0 flex-1 font-medium"} numberOfLines={2}>
            {notice.title}
          </Text>
          {isUnread ? <NoticeNewPill /> : null}
        </View>
        {notice.body ? (
          <Text variant="subhead" color="muted" numberOfLines={2}>
            {notice.body}
          </Text>
        ) : null}
        <View className="flex-row flex-wrap items-center gap-2">
          <NoticePriorityPill priority={notice.priority} />
        </View>
        <NoticeMeta notice={notice} now={now} tz={tz} dayKey={dayKey} />
      </View>
    </Card>
  );
}
