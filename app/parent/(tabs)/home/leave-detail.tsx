/**
 * One leave request of the selected child (`/parent/home/leave-detail?id=`),
 * read-only (B15). Pushed from the parent Leave list, the Home "on leave"
 * alert and LEAVE_REQUEST_* notifications (which carry `student_id`, so the
 * parent scope has already switched to that linked child).
 *
 * - Quiet caption: whose request this is (no Switch under an open record).
 * - Status hero: on leave now / approved / waiting for the warden / not
 *   approved, colour + icon + words, in parent wording.
 * - Details (dates + day count, reason, remarks, requested / decided on the
 *   hostel's clock), the rejection reason, and the progress timeline.
 * - Not found (bad id, another child's request, or no longer readable):
 *   "not found" with a way back to the list; never another child's data.
 * Parents cannot cancel or edit leave (no policy allows it; web has none).
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { Briefcase, CalendarRange, CircleAlert, CircleX, FileText, Info, MessageCircle, SearchX } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Banner,
  Button,
  Card,
  EmptyState,
  IconWell,
  Reveal,
  Screen,
  SectionHeader,
  SkeletonCard,
  StatusHero,
  Text,
  Timeline,
} from "@/design";
import { formatLeaveRange } from "@/features/leave/components";
import { leaveVisual } from "@/features/leave/model";
import { isValidLeaveId } from "@/features/leave/queries";
import { ChildContextCaption } from "@/features/parent/ChildContextBar";
import { firstNameOf } from "@/features/parent/format";
import { parentLeaveStatusKey, parentLeaveTimeline, useChildLeaveRequest } from "@/features/parent/leave";
import { ParentLeaveUnavailable } from "@/features/parent/LeaveUnavailable";
import { ParentScopeGate } from "@/features/parent/ParentScopeGate";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { APP_LOCALE, useFormatters } from "@/lib/format";
import { goBackOrReplace } from "@/lib/navigation";
import type { ParentChild } from "@/lib/parent";
import { usePropertyToday } from "@/lib/property-time";
import { parentStack, parentTab } from "@/lib/routes";
import { useShellNavigate } from "@/lib/shell-navigation";
import { leaveDayCount } from "@/schemas/leave";

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <View className="gap-0.5" accessible accessibilityLabel={`${label}: ${value}`}>
      <Text variant="caption1" color="muted">
        {label}
      </Text>
      <Text variant="body" selectable>
        {value}
      </Text>
    </View>
  );
}

function LeaveDetail({ child, id }: { child: ParentChild; id: string | undefined }) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const router = useRouter();
  const shellNavigate = useShellNavigate();
  const { tz, today } = usePropertyToday(child.property_id);
  const fmt = useFormatters(tz);
  const q = useChildLeaveRequest(child, id);
  const name = firstNameOf(child.student_name) || child.student_name;
  const caption = <ChildContextCaption child={child} label={t("parentLeave.detail.caption", { name: child.student_name })} />;

  if (!isValidLeaveId(id) || (!q.isLoading && q.data === null)) {
    return (
      <Screen>
        {caption}
        <Card>
          <EmptyState
            icon={SearchX}
            title={t("parentLeave.detail.notFoundTitle")}
            description={t("parentLeave.detail.notFoundBody", { name })}
            action={{ label: t("parentLeave.detail.backToList"), onPress: () => goBackOrReplace(parentStack.leave) }}
            isCompact
          />
        </Card>
      </Screen>
    );
  }

  if (q.isError && q.data === undefined) {
    return (
      <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()}>
        {caption}
        <Card>
          <EmptyState
            icon={CircleAlert}
            tone="danger"
            title={t("parentLeave.detail.loadError")}
            action={{ label: t("common.retry"), onPress: () => void q.refetch() }}
            isCompact
          />
        </Card>
      </Screen>
    );
  }

  const row = q.data;
  if (!row) {
    return (
      <Screen contentClassName="gap-4">
        {caption}
        <View accessibilityRole="progressbar" accessibilityLabel={t("common.loading")} className="gap-4">
          <SkeletonCard lines={2} />
          <SkeletonCard lines={4} />
        </View>
      </Screen>
    );
  }

  const status = parentLeaveStatusKey(row.status);
  const isOnLeaveNow = status === "APPROVED" && row.start_date <= today && row.end_date >= today;
  const v = leaveVisual(row.status);
  const range = formatLeaveRange(row.start_date, row.end_date, locale);
  const days = leaveDayCount(row.start_date, row.end_date);
  const steps = parentLeaveTimeline(row, name, t, (iso) => fmt.dateTime(iso));

  return (
    <Screen refreshing={q.isRefetching} onRefresh={() => void q.refetch()} contentClassName="gap-4">
      {caption}
      <Reveal index={0}>
        <StatusHero
          tone={isOnLeaveNow ? "info" : v.tone}
          icon={isOnLeaveNow ? Briefcase : v.icon}
          eyebrow={`${range} · ${t("leave.days", { count: days })}`}
          title={isOnLeaveNow ? t("parentLeave.hero.onLeaveTitle", { name }) : t(`parentLeave.status.${status}.title`, { name })}
          description={t(`parentLeave.status.${status}.body`, { name })}
          stateKey={`${row.status}-${isOnLeaveNow ? "now" : "later"}`}
        />
      </Reveal>

      {row.status === "REJECTED" && row.rejection_reason ? (
        <Banner tone="danger" icon={CircleX} title={t("parentLeave.rejectionReason")} description={row.rejection_reason} />
      ) : null}

      <Reveal index={1}>
        <View className="gap-3">
          <SectionHeader title={t("leave.detail.details")} />
          <Card className="gap-4">
            <View className="flex-row items-start gap-3">
              <IconWell icon={CalendarRange} tone="brand" />
              <View className="min-w-0 flex-1 gap-4">
                <Fact label={t("leave.detail.dates")} value={`${range} · ${t("leave.days", { count: days })}`} />
                <Fact label={t("parentLeave.requested")} value={fmt.dateTime(row.created_at)} />
                {row.reviewed_at ? <Fact label={t("parentLeave.reviewed")} value={fmt.dateTime(row.reviewed_at)} /> : null}
              </View>
            </View>
            <View className="h-px bg-separator" />
            <View className="flex-row items-start gap-3">
              <IconWell icon={FileText} tone="neutral" />
              <View className="min-w-0 flex-1 gap-4">
                <Fact label={t("parentLeave.reason")} value={row.reason} />
                {row.remarks ? <Fact label={t("parentLeave.remarks")} value={row.remarks} /> : null}
              </View>
            </View>
          </Card>
        </View>
      </Reveal>

      <Reveal index={2}>
        <View className="gap-3">
          <SectionHeader title={t("leave.detail.timeline")} />
          <Card>
            <Timeline steps={steps} />
          </Card>
        </View>
      </Reveal>

      <Banner tone="info" icon={Info} description={t("parentLeave.detail.attendanceNote", { name })} />
      <Button
        label={t("parentLeave.detail.askWarden")}
        icon={MessageCircle}
        variant="secondary"
        isFullWidth
        onPress={() => shellNavigate(parentTab.chat)}
      />
    </Screen>
  );
}

export default function ParentLeaveDetailScreen() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const b15 = useBackendCapability("B15");
  if (b15.status !== "available") return <ParentLeaveUnavailable isLoading={b15.status === "loading"} />;
  return (
    <ParentScopeGate requireFlag="can_view_attendance">
      {(child) => <LeaveDetail key={child.student_id} child={child} id={typeof id === "string" ? id : undefined} />}
    </ParentScopeGate>
  );
}
