/**
 * One staff member, read-only (web StaffDetailsSheet without `manage`):
 * designation, effective status (colour + icon), app-login badge, every
 * roster field (call / email from the row), the month's attendance as a
 * calendar (Monday first, property-local today ringed, future days dashed,
 * month picker capped at this month) with Present / Absent / On leave counts
 * and the % present on working days, then current and upcoming leave.
 */
import { CalendarClock, ChevronLeft, ChevronRight, KeyRound, Mail, Phone } from "lucide-react-native";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking, View } from "react-native";

import {
  Banner,
  Button,
  Card,
  cx,
  IconButton,
  KeyValueRow,
  SheetScrollView,
  Sheet,
  Skeleton,
  Text,
  TonePill,
  useNotify,
} from "@/design";
import { telHref } from "@/features/profile/model";
import { useFormatters, type Formatters } from "@/lib/format";
import { toneSpecs } from "@/theme/status";
import { useToneColors } from "@/theme/use-theme-colors";

import {
  daysOf,
  effectiveStaffStatus,
  formatStaffPhone,
  monthEnd,
  shiftLabel,
  shiftMonth,
  STAFF_ATTENDANCE_STATUSES,
  STAFF_DAY_VISUAL,
  STAFF_STATUS_VISUAL,
  type RosterStaff,
  type StaffAttendanceStatus,
} from "../model";
import { useStaffLeaves, useStaffMemberAttendance, type RosterScope } from "../queries";

const WEEKDAY_KEYS = ["mo", "tu", "we", "th", "fr", "sa", "su"] as const;

function DayCell({ day, mark, isToday, isFuture }: { day: string; mark: StaffAttendanceStatus | undefined; isToday: boolean; isFuture: boolean }) {
  const { t } = useTranslation();
  const visual = mark ? STAFF_DAY_VISUAL[mark] : null;
  const colors = useToneColors(visual?.tone ?? "neutral");
  const Icon = visual?.icon;
  const label = mark
    ? t(`staffRoster.day.${mark}`)
    : isFuture
      ? t("staffRoster.day.upcoming")
      : t("staffRoster.day.notMarked");
  return (
    <View
      className={cx(
        "h-11 items-center justify-center rounded-lg border",
        visual ? cx(toneSpecs[visual.tone].className.bg, toneSpecs[visual.tone].className.border) : isFuture ? "border-dashed border-border" : "border-border",
        isToday && "border-2 border-primary",
      )}
      style={{ width: "13.2%" }}
      accessible
      accessibilityLabel={`${Number(day.slice(8))}, ${label}`}
    >
      <Text variant="caption1" color={visual ? "inherit" : "muted"} className={visual ? toneSpecs[visual.tone].className.text : undefined} style={{ fontVariant: ["tabular-nums"] }}>
        {Number(day.slice(8))}
      </Text>
      {Icon ? <Icon size={11} color={colors.fg} strokeWidth={2.4} /> : null}
    </View>
  );
}

export function StaffMemberSheet({
  staff,
  todayMark,
  blockName,
  scope,
  today,
  fmt,
  onClose,
}: {
  staff: RosterStaff | null;
  todayMark: StaffAttendanceStatus | undefined;
  blockName: string | null;
  scope: RosterScope;
  today: string;
  fmt: Formatters;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const warning = useToneColors("warning");
  // Calendar dates ("YYYY-MM-DD") read on UTC so they never shift a day.
  const dateFmt = useFormatters("UTC");
  const thisMonth = today.slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const from = `${month}-01`;
  const end = monthEnd(from);
  const to = end < today ? end : today;
  const attQ = useStaffMemberAttendance(scope, staff?.id ?? null, from, to);
  const leavesQ = useStaffLeaves(scope, today, staff !== null);

  const byDay = useMemo(() => new Map((attQ.data ?? []).map((r) => [r.date, r.status])), [attQ.data]);
  const counts = { PRESENT: 0, ABSENT: 0, ON_LEAVE: 0 };
  for (const v of byDay.values()) counts[v] += 1;
  const marked = counts.PRESENT + counts.ABSENT + counts.ON_LEAVE;
  const workDays = counts.PRESENT + counts.ABSENT;
  const days = daysOf(from, end);
  const firstDow = (new Date(`${from}T00:00:00Z`).getUTCDay() + 6) % 7;
  const myLeave = (leavesQ.data ?? []).filter((l) => l.staffId === staff?.id);
  const monthLabel = new Intl.DateTimeFormat(fmt.locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${from}T00:00:00Z`),
  );
  const timeFormat = (d: Date) => new Intl.DateTimeFormat(fmt.locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(d);

  const status = staff ? effectiveStaffStatus(staff, todayMark) : "ACTIVE";
  const visual = STAFF_STATUS_VISUAL[status];
  const call = staff?.phone ? telHref(staff.phone) : null;

  return (
    <Sheet
      isOpen={staff !== null}
      onOpenChange={(open) => {
        if (!open) {
          setMonth(thisMonth);
          onClose();
        }
      }}
      title={staff?.full_name}
      description={t("staffRoster.detail.subtitle")}
      snapPoints={["90%"]}
    >
      {staff ? (
        <SheetScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
          <View className="flex-row flex-wrap gap-2">
            <TonePill tone="info" label={t(`staffRoster.designations.${staff.designation}`)} size="md" />
            <TonePill tone={visual.tone} icon={visual.icon} label={t(`staffRoster.status.${status}`)} size="md" />
            {staff.user_id ? <TonePill tone="brand" icon={KeyRound} label={t("staffRoster.detail.hasLogin")} size="md" /> : null}
          </View>

          <Card padded={false}>
            <KeyValueRow label={t("staffRoster.fields.phone")} value={staff.phone ? formatStaffPhone(staff.phone) : "—"} />
            <KeyValueRow label={t("staffRoster.fields.email")} value={staff.email ?? "—"} hasDivider />
            <KeyValueRow
              label={t("staffRoster.fields.area")}
              value={staff.block_id ? (blockName ?? t("staffRoster.fields.aBlock")) : (staff.work_area ?? "—")}
              hasDivider
            />
            <KeyValueRow label={t("staffRoster.fields.shift")} value={shiftLabel(staff, timeFormat) ?? t("staffRoster.fields.noShift")} hasDivider />
            <KeyValueRow
              label={t("staffRoster.fields.joined")}
              value={staff.joined_on ? dateFmt.date(staff.joined_on) : "—"}
              hasDivider
            />
            <KeyValueRow label={t("staffRoster.fields.notes")} value={staff.notes ?? "—"} layout="stacked" hasDivider />
          </Card>

          {call || staff.email ? (
            <View className="flex-row gap-2">
              {call ? (
                <View className="flex-1">
                  <Button
                    label={t("staffRoster.detail.call")}
                    icon={Phone}
                    variant="secondary"
                    isFullWidth
                    onPress={() => void Linking.openURL(call).catch(() => notify.error(t("staffRoster.errors.callFailed")))}
                  />
                </View>
              ) : null}
              {staff.email ? (
                <View className="flex-1">
                  <Button
                    label={t("staffRoster.detail.email")}
                    icon={Mail}
                    variant="outline"
                    isFullWidth
                    onPress={() =>
                      void Linking.openURL(`mailto:${staff.email ?? ""}`).catch(() => notify.error(t("staffRoster.errors.mailFailed")))
                    }
                  />
                </View>
              ) : null}
            </View>
          ) : null}

          <Card className="gap-3 p-4">
            <View className="flex-row items-center gap-2">
              <Text variant="headline" className="flex-1" accessibilityRole="header">
                {t("staffRoster.detail.attendance")}
              </Text>
              <IconButton
                icon={ChevronLeft}
                variant="ghost"
                accessibilityLabel={t("staffRoster.detail.prevMonth")}
                onPress={() => setMonth((m) => shiftMonth(m, -1))}
              />
              <Text variant="subhead" className="font-semibold" accessibilityLiveRegion="polite">
                {monthLabel}
              </Text>
              <IconButton
                icon={ChevronRight}
                variant="ghost"
                accessibilityLabel={t("staffRoster.detail.nextMonth")}
                isDisabled={month >= thisMonth}
                onPress={() => setMonth((m) => (m >= thisMonth ? m : shiftMonth(m, 1)))}
              />
            </View>
            {attQ.isLoading ? (
              <Skeleton className="h-56 w-full rounded-xl" />
            ) : attQ.isError ? (
              <Banner
                tone="danger"
                description={t("staffRoster.errors.attendance")}
                action={{ label: t("common.retry"), onPress: () => void attQ.refetch() }}
              />
            ) : (
              <>
                <View className="flex-row gap-2">
                  {STAFF_ATTENDANCE_STATUSES.map((k) => {
                    const v = STAFF_DAY_VISUAL[k];
                    return (
                      <View
                        key={k}
                        className={cx("flex-1 gap-0.5 rounded-xl border px-3 py-2", toneSpecs[v.tone].className.bg, toneSpecs[v.tone].className.border)}
                        accessible
                        accessibilityLabel={`${t(`staffRoster.day.${k}`)}: ${fmt.count(counts[k])}`}
                      >
                        <Text variant="caption1" className={toneSpecs[v.tone].className.text} numberOfLines={1}>
                          {t(`staffRoster.day.${k}`)}
                        </Text>
                        <Text variant="title3" style={{ fontVariant: ["tabular-nums"] }}>
                          {fmt.count(counts[k])}
                        </Text>
                      </View>
                    );
                  })}
                </View>
                <Text variant="footnote" color="muted">
                  {marked === 0
                    ? t("staffRoster.detail.noneMarked")
                    : workDays > 0
                      ? t("staffRoster.detail.markedPct", { count: marked, pct: Math.round((counts.PRESENT * 100) / workDays) })
                      : t("staffRoster.detail.marked", { count: marked })}
                </Text>
                <View className="flex-row flex-wrap justify-between gap-y-1">
                  {WEEKDAY_KEYS.map((d) => (
                    <Text key={d} variant="caption2" color="muted" className="text-center" style={{ width: "13.2%" }}>
                      {t(`staffRoster.weekdays.${d}`)}
                    </Text>
                  ))}
                  {Array.from({ length: firstDow }, (_, i) => (
                    <View key={`pad-${i}`} style={{ width: "13.2%" }} />
                  ))}
                  {days.map((d) => (
                    <DayCell key={d} day={d} mark={byDay.get(d)} isToday={d === today} isFuture={d > today} />
                  ))}
                  {Array.from({ length: (7 - ((firstDow + days.length) % 7)) % 7 }, (_, i) => (
                    <View key={`tail-${i}`} style={{ width: "13.2%" }} />
                  ))}
                </View>
              </>
            )}
          </Card>

          <Card className="gap-2 p-4">
            <Text variant="headline" accessibilityRole="header">
              {t("staffRoster.detail.leave")}
            </Text>
            {leavesQ.isLoading ? (
              <Skeleton className="h-10 w-full rounded-lg" />
            ) : leavesQ.isError ? (
              <Text variant="subhead" color="muted">
                {t("staffRoster.errors.leave")}
              </Text>
            ) : myLeave.length === 0 ? (
              <Text variant="subhead" color="muted">
                {t("staffRoster.detail.noLeave")}
              </Text>
            ) : (
              myLeave.map((l) => (
                <View key={l.key} className="flex-row items-center gap-2 rounded-lg border border-border px-3 py-2">
                  <CalendarClock size={16} color={warning.fg} strokeWidth={2} />
                  <Text variant="subhead" className="flex-1">
                    {l.from === l.to
                      ? dateFmt.date(l.from)
                      : t("staffRoster.detail.range", { from: dateFmt.dayMonth(l.from), to: dateFmt.date(l.to) })}
                  </Text>
                  {l.note ? (
                    <Text variant="footnote" color="muted" numberOfLines={1} className="max-w-[45%]">
                      {l.note}
                    </Text>
                  ) : null}
                </View>
              ))
            )}
          </Card>
        </SheetScrollView>
      ) : null}
    </Sheet>
  );
}
