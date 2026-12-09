/**
 * Staff on duty today (web property Staff tab "On duty today"): the roster
 * rows with a PRESENT mark for today's property date, read through RLS
 * (`property_staff` live rows + `property_staff_attendance`, is_hostel_admin)
 * with the roster summary query, so the card and the Staff roster share one
 * cache entry. Read-only: marking staff attendance stays on web.
 */
import { CalendarCheck, CalendarClock, ChevronRight, Phone, UserCog } from "lucide-react-native";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { Linking, View } from "react-native";

import { Avatar, Button, IconButton, IconWell, ListRow, ListSeparator, Text, TonePill, useNotify } from "@/design";
import { telHref } from "@/features/profile/model";
import type { Formatters } from "@/lib/format";

import { shiftLabel, staffKpis, type RosterStaff, type StaffSummary } from "@/features/staff/roster/model";

import { StateCard } from "./PropertyCharts";

/** Rows shown before "See full roster" (a property has tens of staff). */
const ON_DUTY_PREVIEW = 6;

export function StaffOnDutyCard({
  summary,
  isLoading,
  error,
  onRetry,
  onOpenWeb,
  onOpenRoster,
  fmt,
}: {
  summary: StaffSummary | undefined;
  isLoading: boolean;
  error: unknown;
  onRetry: () => void;
  onOpenWeb: () => void;
  onOpenRoster: () => void;
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const timeFormat = (d: Date) => new Intl.DateTimeFormat(fmt.locale, { hour: "numeric", minute: "2-digit", timeZone: "UTC" }).format(d);

  const onDuty: RosterStaff[] = summary ? summary.staff.filter((s) => summary.today.get(s.id) === "PRESENT") : [];
  const kpis = summary ? staffKpis(summary) : null;
  const shown = onDuty.slice(0, ON_DUTY_PREVIEW);
  const more = onDuty.length - shown.length;

  const call = (href: string) => {
    void Linking.openURL(href).catch(() => notify.error(t("staffRoster.errors.callFailed")));
  };

  return (
    <StateCard
      icon={CalendarCheck}
      title={t("propertyOverview.staff.title")}
      subtitle={
        kpis
          ? t("propertyOverview.staff.subtitle", { count: kpis.total, onDuty: fmt.count(kpis.onDutyToday), total: fmt.count(kpis.total) })
          : t("propertyOverview.staff.subtitleLoading")
      }
      isLoading={isLoading}
      error={error}
      onRetry={onRetry}
      onOpenWeb={onOpenWeb}
      isEmpty={false}
      emptyTitle=""
    >
      {onDuty.length === 0 ? (
        <View className="items-center gap-1 px-4 py-4">
          <IconWell icon={UserCog} tone="neutral" size={40} />
          <Text variant="callout" className="text-center">
            {kpis && kpis.total > 0 ? t("propertyOverview.staff.noneMarked") : t("propertyOverview.staff.noStaff")}
          </Text>
          <Text variant="footnote" color="muted" className="text-center">
            {kpis && kpis.total > 0 ? t("propertyOverview.staff.noneMarkedBody") : t("propertyOverview.staff.noStaffBody")}
          </Text>
        </View>
      ) : (
        shown.map((s, i) => {
          const shift = shiftLabel(s, timeFormat);
          const phone = telHref(s.phone);
          const designation = t(`staffRoster.designations.${s.designation}`);
          return (
            <Fragment key={s.id}>
              {i > 0 ? <ListSeparator isInset /> : null}
              <ListRow
                title={s.full_name}
                subtitle={[designation, shift].filter(Boolean).join(" · ")}
                leading={<Avatar name={s.full_name} size="md" isDecorative />}
                trailing={
                  phone ? (
                    <IconButton
                      icon={Phone}
                      variant="ghost"
                      haptic="impact"
                      accessibilityLabel={t("propertyOverview.staff.callA11y", { name: s.full_name })}
                      onPress={() => call(phone)}
                    />
                  ) : (
                    <TonePill tone="success" icon={CalendarCheck} label={t("staffRoster.day.PRESENT")} size="sm" />
                  )
                }
                trailingAccessibilityLabel={phone ? t("propertyOverview.staff.callA11y", { name: s.full_name }) : t("staffRoster.day.PRESENT")}
              />
            </Fragment>
          );
        })
      )}
      {kpis && kpis.onLeave > 0 ? (
        <View className="flex-row px-4 pt-2">
          <TonePill tone="warning" icon={CalendarClock} label={t("propertyOverview.staff.onLeave", { count: kpis.onLeave, value: fmt.count(kpis.onLeave) })} size="sm" />
        </View>
      ) : null}
      <View className="px-4 pb-2 pt-3">
        <Button
          label={more > 0 ? t("propertyOverview.staff.seeAllMore", { count: more, value: fmt.count(more) }) : t("propertyOverview.staff.seeAll")}
          variant="tertiary"
          size="sm"
          icon={ChevronRight}
          isFullWidth
          onPress={onOpenRoster}
        />
      </View>
    </StateCard>
  );
}

