/**
 * The Students directory's overview (web StudentsWorkspace, phone layout):
 *
 * - Lifecycle KPI tiles in one swipeable row (total · active · applicants ·
 *   notice given · moved out), each opening the directory on that status.
 * - Student status: a stacked bar of live students by lifecycle status with a
 *   legend of counts and shares (web StudentStatusCard donut). Every segment
 *   is paired with its status icon in the legend, never colour alone.
 * - Share the public admission form (web "Share public form", `/apply/{slug}`)
 *   through the system share sheet; only while the property is ACTIVE.
 * - Recent activity: the five latest student events (web RecentActivityStrip).
 *
 * Shown above the list only when the directory is unfiltered, so a search or
 * filter result starts at the top of the screen.
 */
import {
  Activity,
  BedDouble,
  Bell,
  ChartPie,
  CircleAlert,
  ClipboardCheck,
  DoorOpen,
  Link2,
  ShieldCheck,
  UserPlus,
  Users,
  type LucideIcon,
} from "lucide-react-native";
import { Fragment } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, Share, View } from "react-native";

import {
  Button,
  Card,
  IconWell,
  ListRow,
  ListSeparator,
  SkeletonListRow,
  StatTile,
  Text,
  useNotify,
} from "@/design";
import { useFormatters } from "@/lib/format";
import { applyUrlForProperty } from "@/lib/web-app";
import { toneSpecs, type StatusTone } from "@/theme/status";
import { useToneColors } from "@/theme/use-theme-colors";

import { studentStatusVisual, type StudentCounts, type StudentFilter } from "../model";
import type { PropertyAdmissionLink, StudentEvent, StudentEventKind } from "../queries";

export const ACTIVITY_STRIP_SIZE = 5;

const EVENT_VISUAL: Readonly<Record<StudentEventKind, { icon: LucideIcon; tone: StatusTone }>> = {
  ADDED: { icon: UserPlus, tone: "brand" },
  ALLOTTED: { icon: BedDouble, tone: "success" },
  KYC: { icon: ShieldCheck, tone: "info" },
  NOTICE: { icon: Bell, tone: "warning" },
  MOVED_OUT: { icon: DoorOpen, tone: "neutral" },
};

/** "96%", or "0.7%" for shares under 1% so small groups don't read as 0 (web share()). */
function share(value: number, total: number): string {
  if (total <= 0) return "0%";
  const p = (value / total) * 100;
  return p > 0 && p < 1 ? `${p.toFixed(1)}%` : `${Math.round(p)}%`;
}

function LegendIcon({ icon: Icon, tone }: { icon: LucideIcon; tone: StatusTone }) {
  const colors = useToneColors(tone);
  return <Icon size={14} color={colors.fg} strokeWidth={2.2} />;
}

function KpiStrip({
  counts,
  isLoading,
  isError,
  onFilter,
}: {
  counts: StudentCounts | undefined;
  isLoading: boolean;
  isError: boolean;
  onFilter: (filter: StudentFilter) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  // A failed count shows "—", never 0 (web KpiTile null).
  const v = (pick: (c: StudentCounts) => number) => (counts ? fmt.count(pick(counts)) : isError ? null : undefined);
  const hint = t("staffStudents.overview.kpiHint");
  const tiles: Array<{
    key: string;
    icon: LucideIcon;
    tone: StatusTone;
    label: string;
    value: string | null | undefined;
    caption: string;
    filter: StudentFilter;
  }> = [
    {
      key: "total",
      icon: Users,
      tone: "brand",
      label: t("staffStudents.overview.kpi.total"),
      value: v((c) => c.total),
      caption: t("staffStudents.overview.kpi.totalSub"),
      filter: "ALL",
    },
    {
      key: "active",
      icon: BedDouble,
      tone: "success",
      label: t("staffStudents.overview.kpi.active"),
      value: v((c) => c.active),
      caption: t("staffStudents.overview.kpi.activeSub"),
      filter: "ACTIVE",
    },
    {
      key: "applicants",
      icon: ClipboardCheck,
      tone: "info",
      label: t("staffStudents.overview.kpi.applicants"),
      value: v((c) => c.applicant + c.verified),
      caption: counts
        ? t("staffStudents.overview.kpi.applicantsVerified", { count: counts.verified })
        : t("staffStudents.overview.kpi.applicantsSub"),
      filter: "APPLICANT",
    },
    {
      key: "notice",
      icon: Bell,
      tone: "warning",
      label: t("staffStudents.overview.kpi.notice"),
      value: v((c) => c.noticeGiven),
      caption: t("staffStudents.overview.kpi.noticeSub"),
      filter: "NOTICE_GIVEN",
    },
    {
      key: "moved",
      icon: DoorOpen,
      tone: "neutral",
      label: t("staffStudents.overview.kpi.movedOut"),
      value: v((c) => c.movedOut),
      caption: t("staffStudents.overview.kpi.movedOutSub"),
      filter: "MOVED_OUT",
    },
  ];
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="gap-3 px-4"
      accessibilityLabel={t("staffStudents.overview.kpiLabel")}
    >
      {tiles.map((tile) => (
        <View key={tile.key} style={{ width: 168 }}>
          <StatTile
            icon={tile.icon}
            tone={tile.tone}
            label={tile.label}
            value={tile.value}
            isLoading={isLoading}
            caption={tile.caption}
            onPress={() => onFilter(tile.filter)}
            accessibilityHint={hint}
          />
        </View>
      ))}
    </ScrollView>
  );
}

function StatusBreakdown({
  counts,
  isLoading,
  isError,
  onRetry,
}: {
  counts: StudentCounts | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const slices = counts
    ? ([
        { key: "ACTIVE", label: t("staffStudents.overview.status.active"), value: counts.active },
        { key: "APPLICANT", label: t("staffStudents.overview.status.applicants"), value: counts.applicant },
        { key: "VERIFIED", label: t("staffStudents.overview.status.verified"), value: counts.verified },
        { key: "NOTICE_GIVEN", label: t("staffStudents.overview.status.notice"), value: counts.noticeGiven },
        { key: "MOVED_OUT", label: t("staffStudents.overview.status.movedOut"), value: counts.movedOut },
      ] as const)
    : [];
  const total = counts?.total ?? 0;
  const ringTotal = slices.reduce((s, x) => s + x.value, 0);
  const summary = slices.map((s) => `${s.label} ${fmt.count(s.value)}`).join(", ");

  return (
    <Card className="gap-4">
      <View className="flex-row items-center gap-2.5">
        <IconWell icon={ChartPie} tone="brand" size={32} />
        <Text variant="headline" accessibilityRole="header" className="min-w-0 flex-1">
          {t("staffStudents.overview.status.title")}
        </Text>
        {counts ? (
          <Text variant="subhead" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
            {t("staffStudents.overview.status.total", { count: total })}
          </Text>
        ) : null}
      </View>
      {isLoading ? (
        <View className="h-3 rounded-full bg-surface-secondary" accessibilityLabel={t("common.loading")} />
      ) : isError || !counts ? (
        <View className="items-start gap-2">
          <Text variant="footnote" color="muted" accessibilityRole="alert">
            {t("staffStudents.overview.status.error")}
          </Text>
          <Button label={t("common.retry")} variant="secondary" size="sm" icon={CircleAlert} onPress={onRetry} />
        </View>
      ) : (
        <>
          <View
            className="h-3 flex-row overflow-hidden rounded-full bg-surface-secondary"
            accessible
            accessibilityRole="image"
            accessibilityLabel={t("staffStudents.overview.status.a11y", { count: total, summary })}
          >
            {ringTotal > 0
              ? slices
                  .filter((s) => s.value > 0)
                  .map((s, i) => (
                    <View
                      key={s.key}
                      className={toneSpecs[studentStatusVisual(s.key).tone].className.solid}
                      style={{ width: `${(s.value * 100) / ringTotal}%`, marginLeft: i > 0 ? 2 : 0 }}
                    />
                  ))
              : null}
          </View>
          <View className="gap-2.5" accessibilityLabel={t("staffStudents.overview.status.legend")}>
            {slices.map((s) => {
              const visual = studentStatusVisual(s.key);
              return (
                <View key={s.key} className="flex-row items-center gap-2.5" accessible accessibilityLabel={`${s.label}, ${fmt.count(s.value)}, ${share(s.value, total)}`}>
                  <LegendIcon icon={visual.icon} tone={visual.tone} />
                  <Text variant="subhead" className="min-w-0 flex-1">
                    {s.label}
                  </Text>
                  <Text variant="subhead" className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
                    {fmt.count(s.value)}
                  </Text>
                  <Text variant="footnote" color="muted" className="text-right" style={{ width: 52, fontVariant: ["tabular-nums"] }}>
                    {`(${share(s.value, total)})`}
                  </Text>
                </View>
              );
            })}
          </View>
        </>
      )}
    </Card>
  );
}

function AdmissionLinkCard({ link, isLoading }: { link: PropertyAdmissionLink | null | undefined; isLoading: boolean }) {
  const { t } = useTranslation();
  const notify = useNotify();
  if (!isLoading && !link) return null;
  const isActive = !!link?.isActive;
  const open = async () => {
    if (!link || !link.isActive) return;
    const url = applyUrlForProperty(link.slug);
    try {
      await Share.share({ message: t("staffStudents.overview.share.message", { name: link.name, url }), url });
    } catch {
      notify.error(t("staffStudents.overview.share.failed"), url);
    }
  };
  return (
    <Card padded={false}>
      <ListRow
        title={t("staffStudents.overview.share.title")}
        subtitle={
          isLoading
            ? t("common.loading")
            : isActive
              ? t("staffStudents.overview.share.subtitle")
              : t("staffStudents.overview.share.inactive")
        }
        leading={<IconWell icon={Link2} tone={isActive ? "brand" : "neutral"} size={36} />}
        onPress={isActive ? () => void open() : undefined}
        isDisabled={!isActive}
        accessibilityHint={isActive ? t("staffStudents.overview.share.hint") : undefined}
      />
    </Card>
  );
}

function RecentActivity({
  events,
  isLoading,
  isError,
  tz,
  onRetry,
  onOpen,
}: {
  events: readonly StudentEvent[];
  isLoading: boolean;
  isError: boolean;
  tz: string;
  onRetry: () => void;
  onOpen?: (event: StudentEvent) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters(tz);
  const brand = useToneColors("brand");
  return (
    <View className="gap-2">
      <View className="flex-row items-center gap-2 px-1">
        <Activity size={16} color={brand.fg} />
        <Text variant="headline" accessibilityRole="header">
          {t("staffStudents.overview.activity.title")}
        </Text>
      </View>
      <Card padded={false}>
        {isLoading ? (
          <View accessible accessibilityLabel={t("common.loading")}>
            {Array.from({ length: 3 }, (_, i) => (
              <Fragment key={i}>
                {i > 0 ? <ListSeparator isInset /> : null}
                <SkeletonListRow />
              </Fragment>
            ))}
          </View>
        ) : isError ? (
          <View className="items-start gap-2 p-4">
            <Text variant="footnote" color="muted" accessibilityRole="alert">
              {t("staffStudents.overview.activity.error")}
            </Text>
            <Button label={t("common.retry")} variant="secondary" size="sm" onPress={onRetry} />
          </View>
        ) : events.length === 0 ? (
          <Text variant="footnote" color="muted" className="p-4 text-center">
            {t("staffStudents.overview.activity.empty")}
          </Text>
        ) : (
          events.map((e, i) => {
            const visual = EVENT_VISUAL[e.kind];
            const place = [
              e.room ? t("staffStudents.stay.room", { n: e.room }) : null,
              e.bed ? t("staffStudents.stay.bed", { code: e.bed }) : null,
            ]
              .filter(Boolean)
              .join(" · ");
            const who = e.admissionNumber ? `${e.name} (${e.admissionNumber})` : e.name;
            const canOpen = !!onOpen && !!e.studentId;
            return (
              <Fragment key={e.key}>
                {i > 0 ? <ListSeparator isInset /> : null}
                <ListRow
                  title={t(`staffStudents.overview.activity.kind.${e.kind}`)}
                  subtitle={[who, place].filter(Boolean).join(" · ")}
                  meta={fmt.dateTime(e.at)}
                  leading={<IconWell icon={visual.icon} tone={visual.tone} size={36} shape="circle" />}
                  onPress={canOpen && onOpen ? () => onOpen(e) : undefined}
                  hasChevron={canOpen}
                />
              </Fragment>
            );
          })
        )}
      </Card>
    </View>
  );
}

export function StudentsOverview({
  counts,
  isCountsLoading,
  isCountsError,
  onRetryCounts,
  onFilter,
  admissionLink,
  isAdmissionLinkLoading,
  events,
  isEventsLoading,
  isEventsError,
  onRetryEvents,
  tz,
  onOpenStudent,
}: {
  counts: StudentCounts | undefined;
  isCountsLoading: boolean;
  isCountsError: boolean;
  onRetryCounts: () => void;
  onFilter: (filter: StudentFilter) => void;
  admissionLink: PropertyAdmissionLink | null | undefined;
  isAdmissionLinkLoading: boolean;
  events: readonly StudentEvent[];
  isEventsLoading: boolean;
  isEventsError: boolean;
  onRetryEvents: () => void;
  /** Property timezone (event times). */
  tz: string;
  /** Opens a student's detail; omitted when the caller can't open it. */
  onOpenStudent?: (event: StudentEvent) => void;
}) {
  return (
    <View className="gap-4 pb-4">
      <KpiStrip counts={counts} isLoading={isCountsLoading} isError={isCountsError} onFilter={onFilter} />
      <View className="gap-4 px-4">
        <StatusBreakdown counts={counts} isLoading={isCountsLoading} isError={isCountsError} onRetry={onRetryCounts} />
        <AdmissionLinkCard link={admissionLink} isLoading={isAdmissionLinkLoading} />
        <RecentActivity
          events={events}
          isLoading={isEventsLoading}
          isError={isEventsError}
          tz={tz}
          onRetry={onRetryEvents}
          onOpen={onOpenStudent}
        />
      </View>
    </View>
  );
}
