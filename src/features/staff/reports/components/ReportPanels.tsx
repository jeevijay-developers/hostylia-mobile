/**
 * The four report panels (web src/components/reports/panels.tsx and
 * CollectionsAgingPanel.tsx, phone layout): KPI tiles first, then the
 * per-group breakdown as list rows (the web chart + table become one list).
 * Each panel has its own skeleton / error + retry / empty state; a failed
 * read never shows a made-up 0.
 */
import {
  BedDouble,
  BedSingle,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Coins,
  Download,
  FileText,
  ListChecks,
  MessageSquareWarning,
  Percent,
  ShieldCheck,
  TrendingUp,
  TriangleAlert,
  Undo2,
  UserCheck,
  Users,
  UserX,
  Wallet,
} from "lucide-react-native";
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ActivityIndicator, View } from "react-native";

import {
  Banner,
  Button,
  Card,
  ChoiceChip,
  cx,
  EmptyState,
  IconButton,
  KeyValueRow,
  ListRow,
  ListSeparator,
  SkeletonListRow,
  StatTile,
  Text,
  TonePill,
  useNotify,
} from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { wardenDisplayName } from "@/features/staff/complaints/model";
import { useAssignableWardens } from "@/features/staff/complaints/queries";
import { CsvShareError, csvFileName, shareCsv, toCsv } from "@/lib/csv";
import { useFormatters, type Formatters } from "@/lib/format";
import { DEFAULT_PROPERTY_TZ, propertyToday } from "@/lib/property-time";
import { toneSpecs, type StatusTone } from "@/theme/status";

import {
  AGING_BUCKETS,
  AGING_VISUAL,
  attendancePctVisual,
  attendanceSummary,
  isAgingBucket,
  pctLabel,
  presetRange,
  propertyOccupancyTotal,
  shiftMonth,
  slaByCategory,
  slaTotals,
  sortAttendanceRows,
  type CollectionPreset,
} from "../model";
import {
  fetchAllAgingInvoices,
  reportErrorKey,
  useAgingBuckets,
  useAgingInvoices,
  useAttendanceReport,
  useCollectionReport,
  useOccupancyReport,
  useSlaReport,
  type ReportScope,
} from "../queries";
import { OccupancyBar } from "./OccupancyBar";

// ─── Shared bits ─────────────────────────────────────────────────────────────

function TileRow({ children }: { children: ReactNode }) {
  return <View className="flex-row gap-3">{children}</View>;
}

function PanelCard({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <Card padded={false}>
      <View className="gap-0.5 px-4 pb-2 pt-4">
        <Text variant="headline" accessibilityRole="header">
          {title}
        </Text>
        {description ? (
          <Text variant="footnote" color="muted">
            {description}
          </Text>
        ) : null}
      </View>
      {children}
    </Card>
  );
}

function PanelState({
  isLoading,
  isError,
  errorKey,
  onRetry,
  isEmpty,
  emptyTitle,
  children,
}: {
  isLoading: boolean;
  isError: boolean;
  errorKey: string;
  onRetry: () => void;
  isEmpty: boolean;
  emptyTitle: string;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  if (isLoading) {
    return (
      <View accessible accessibilityLabel={t("common.loading")}>
        {Array.from({ length: 4 }, (_, i) => (
          <Fragment key={i}>
            {i > 0 ? <ListSeparator isInset /> : null}
            <SkeletonListRow />
          </Fragment>
        ))}
      </View>
    );
  }
  if (isError) {
    return (
      <EmptyState
        icon={CircleAlert}
        tone="danger"
        title={t(errorKey)}
        action={{ label: t("common.retry"), onPress: onRetry }}
        isCompact
      />
    );
  }
  if (isEmpty) return <EmptyState icon={ListChecks} title={emptyTitle} isCompact />;
  return <>{children}</>;
}

/** A thin proportion bar (tone fill on a soft track) with its value read out by the row. */
function ProportionBar({ value, tone }: { value: number; tone: StatusTone }) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <View className="h-2 overflow-hidden rounded-full bg-surface-secondary" accessible={false}>
      <View className={cx("h-2 rounded-full", toneSpecs[tone].className.solid)} style={{ width: `${pct}%` }} />
    </View>
  );
}

function kpiProps(q: { isLoading: boolean; isError: boolean; refetch: () => unknown }, t: (k: string) => string) {
  return {
    isLoading: q.isLoading,
    onPress: q.isError ? () => void q.refetch() : undefined,
    accessibilityHint: q.isError ? t("staffReports.kpi.retryHint") : undefined,
  };
}

/** Paise → "1234.50" for a CSV column (web "Outstanding (INR)"); money stays integer paise elsewhere. */
function csvRupees(paise: number): string {
  return (paise / 100).toFixed(2);
}

/**
 * Web ExportButton (CSV) on the phone: builds the CSV (optionally reading
 * every row first) and hands it to the share sheet. Admin-only on the
 * Occupancy, SLA and aging panels (web hides those exports from wardens).
 */
function ExportCsvButton({
  label,
  hint,
  isDisabled,
  failedKey,
  build,
}: {
  label: string;
  hint: string;
  isDisabled: boolean;
  failedKey: string;
  build: () => Promise<{ fileName: string; csv: string; title: string }>;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const [isExporting, setExporting] = useState(false);
  const run = async () => {
    if (isExporting) return;
    setExporting(true);
    try {
      const out = await build();
      await shareCsv(out.fileName, out.csv, out.title);
    } catch (e) {
      notify.error(t(failedKey), e instanceof CsvShareError && e.reason === "unavailable" ? t("staffComplaints.export.unavailable") : undefined);
    } finally {
      setExporting(false);
    }
  };
  return (
    <Button
      label={label}
      icon={Download}
      variant="secondary"
      isFullWidth
      isLoading={isExporting}
      isDisabled={isDisabled}
      accessibilityHint={hint}
      onPress={() => void run()}
    />
  );
}

// ─── Complaint SLA ───────────────────────────────────────────────────────────

export function SlaPanel({ scope, isAdmin = false }: { scope: ReportScope; isAdmin?: boolean }) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const { userId } = useWorkspace();
  const q = useSlaReport(scope);
  // Admin: assignee names from the property's warden grants (web reads profiles,
  // which RLS limits to the caller, so web shows "(unknown)"); a warden keeps
  // "You" / "Another staff member" (role_assignments is self-only for wardens).
  const wardensQ = useAssignableWardens(scope, isAdmin);
  const wardens = wardensQ.data ?? [];
  const rows = useMemo(() => q.data ?? [], [q.data]);
  const totals = slaTotals(rows);
  const byCategory = useMemo(() => slaByCategory(rows), [rows]);
  const v = (n: number) => (q.isError ? "—" : fmt.count(n));
  const k = kpiProps(q, t);
  const caption = (s: string) => (q.isError ? t("staffReports.kpi.retry") : s);
  const assignee = (id: string | null) => {
    if (id === null) return t("staffReports.sla.unassigned");
    if (id === userId) return t("staffReports.sla.you");
    const w = wardens.find((x) => x.userId === id);
    return w ? wardenDisplayName(w, wardens, userId, t) : t("staffReports.sla.otherStaff");
  };
  const categoryName = (r: { category_name: string | null; category_id: string | null }) =>
    r.category_name ?? (r.category_id ? t("staffReports.sla.unknownCategory") : t("staffReports.sla.uncategorised"));
  // Web slaCsv: Category, Warden, Total, Within SLA, Breached, Compliance %.
  const buildCsv = async () => ({
    fileName: csvFileName("sla-compliance", propertyToday(DEFAULT_PROPERTY_TZ)),
    title: t("staffReports.sla.exportTitle"),
    csv: toCsv(
      [
        t("staffReports.sla.cols.category"),
        t("staffReports.sla.cols.warden"),
        t("staffReports.sla.cols.total"),
        t("staffReports.sla.cols.within"),
        t("staffReports.sla.cols.breached"),
        t("staffReports.sla.cols.pct"),
      ],
      rows.map((r) => [categoryName(r), assignee(r.assigned_to), r.total_complaints, r.resolved_within_sla, r.breached, r.sla_compliance_pct ?? ""]),
    ),
  });

  return (
    <View className="gap-4">
      {isAdmin ? (
        <ExportCsvButton
          label={t("staffReports.sla.export")}
          hint={t("staffReports.sla.exportHint")}
          isDisabled={q.isLoading || q.isError || rows.length === 0}
          failedKey="staffReports.exportFailed"
          build={buildCsv}
        />
      ) : null}
      <TileRow>
        <StatTile {...k} className="flex-1" icon={MessageSquareWarning} tone="brand" label={t("staffReports.sla.total")} value={v(totals.total)} caption={caption(t("staffReports.sla.totalSub"))} />
        <StatTile
          {...k}
          className="flex-1"
          icon={ShieldCheck}
          tone="success"
          label={t("staffReports.sla.within")}
          value={v(totals.within)}
          caption={caption(t("staffReports.sla.withinSub", { count: totals.resolved }))}
        />
      </TileRow>
      <TileRow>
        <StatTile {...k} className="flex-1" icon={TriangleAlert} tone="danger" label={t("staffReports.sla.breached")} value={v(totals.breached)} caption={caption(t("staffReports.sla.breachedSub"))} />
        <StatTile
          {...k}
          className="flex-1"
          icon={Percent}
          tone="info"
          label={t("staffReports.sla.compliance")}
          value={q.isError || totals.compliance === null ? "—" : `${totals.compliance}%`}
          caption={caption(t("staffReports.sla.complianceSub"))}
        />
      </TileRow>

      <PanelCard title={t("staffReports.sla.byCategory")} description={t("staffReports.sla.byCategorySub")}>
        <PanelState
          isLoading={q.isLoading}
          isError={q.isError}
          errorKey={reportErrorKey(q.error, "staffReports.errors.sla")}
          onRetry={() => void q.refetch()}
          isEmpty={rows.length === 0}
          emptyTitle={t("staffReports.sla.empty")}
        >
          {byCategory.map((c, i) => {
            const name = c.name ?? (c.key === "none" ? t("staffReports.sla.uncategorised") : t("staffReports.sla.unknownCategory"));
            const pct = c.totals.compliance;
            const tone: StatusTone = pct === null ? "neutral" : pct >= 90 ? "success" : pct >= 70 ? "warning" : "danger";
            const pctText = pct === null ? "—" : `${pct}%`;
            return (
              <Fragment key={c.key}>
                {i > 0 ? <ListSeparator isInset /> : null}
                <View
                  className="gap-2 px-4 py-3"
                  accessible
                  accessibilityLabel={t("staffReports.sla.rowA11y", {
                    name,
                    total: c.totals.total,
                    within: c.totals.within,
                    breached: c.totals.breached,
                    pct: pctText,
                  })}
                >
                  <View className="flex-row items-center gap-2">
                    <Text variant="body" className="flex-1 font-semibold" numberOfLines={1}>
                      {name}
                    </Text>
                    <TonePill tone={tone} icon={toneSpecs[tone].icon} label={pctText} size="sm" />
                  </View>
                  <ProportionBar value={pct ?? 0} tone={tone} />
                  <Text variant="footnote" color="muted">
                    {t("staffReports.sla.rowMeta", { total: fmt.count(c.totals.total), within: fmt.count(c.totals.within), breached: fmt.count(c.totals.breached) })}
                  </Text>
                </View>
              </Fragment>
            );
          })}
        </PanelState>
      </PanelCard>

      {rows.length > 0 && !q.isError ? (
        <PanelCard title={t("staffReports.sla.byAssignee")} description={t("staffReports.sla.byAssigneeSub")}>
          {rows.map((r, i) => (
            <Fragment key={r.key}>
              {i > 0 ? <ListSeparator isInset /> : null}
              <ListRow
                title={categoryName(r)}
                subtitle={assignee(r.assigned_to)}
                meta={t("staffReports.sla.rowMeta", { total: fmt.count(r.total_complaints), within: fmt.count(r.resolved_within_sla), breached: fmt.count(r.breached) })}
                trailing={
                  <Text variant="subhead" className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
                    {r.sla_compliance_pct === null ? "—" : `${r.sla_compliance_pct}%`}
                  </Text>
                }
                trailingAccessibilityLabel={t("staffReports.sla.complianceA11y", {
                  pct: r.sla_compliance_pct === null ? "—" : `${r.sla_compliance_pct}%`,
                })}
                hasChevron={false}
              />
            </Fragment>
          ))}
        </PanelCard>
      ) : null}
    </View>
  );
}

// ─── Occupancy ───────────────────────────────────────────────────────────────

/**
 * Web OccupancyReportPanel keeps two separate switches: `showPropertyTotal`
 * (the Property Total row, admin only) and `showExport` (CSV; admin and
 * accountant yes, warden no: warden.reports.tsx passes showExport={false}).
 */
export function OccupancyPanel({
  scope,
  showPropertyTotal,
  canExport,
}: {
  scope: ReportScope;
  showPropertyTotal: boolean;
  canExport: boolean;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const q = useOccupancyReport(scope);
  const rows = useMemo(() => q.data ?? [], [q.data]);
  const totals = propertyOccupancyTotal(rows);
  const v = (n: number) => (q.isError ? "—" : fmt.count(n));
  const k = kpiProps(q, t);
  const caption = (s: string) => (q.isError ? t("staffReports.kpi.retry") : s);
  const blockName = (r: { block_id: string | null; block_name: string | null }) =>
    r.block_id ? (r.block_name ?? t("staffReports.occupancy.unnamedBlock")) : t("staffReports.occupancy.noBlock");
  // Web occupancyCsv: Block, Total, Occupied, Vacant, Maintenance, Blocked, Occupancy %.
  const buildCsv = async () => ({
    fileName: csvFileName("occupancy-report", propertyToday(DEFAULT_PROPERTY_TZ)),
    title: t("staffReports.occupancy.exportTitle"),
    csv: toCsv(
      [
        t("staffReports.occupancy.cols.block"),
        t("staffReports.occupancy.cols.total"),
        t("staffReports.occupancy.cols.occupied"),
        t("staffReports.occupancy.cols.vacant"),
        t("staffReports.occupancy.cols.maintenance"),
        t("staffReports.occupancy.cols.blocked"),
        t("staffReports.occupancy.cols.pct"),
      ],
      rows.map((r) => [blockName(r), r.total_beds, r.occupied_beds, r.vacant_beds, r.maintenance_beds, r.blocked_beds, r.occupancy_pct]),
    ),
  });

  return (
    <View className="gap-4">
      {canExport ? (
        <ExportCsvButton
          label={t("staffReports.occupancy.export")}
          hint={t("staffReports.occupancy.exportHint")}
          isDisabled={q.isLoading || q.isError || rows.length === 0}
          failedKey="staffReports.exportFailed"
          build={buildCsv}
        />
      ) : null}
      <TileRow>
        <StatTile {...k} className="flex-1" icon={BedDouble} tone="brand" label={t("staffReports.occupancy.total")} value={v(totals.total_beds)} caption={caption(t("staffReports.occupancy.totalSub"))} />
        <StatTile {...k} className="flex-1" icon={UserCheck} tone="success" label={t("staffReports.occupancy.occupied")} value={v(totals.occupied_beds)} caption={caption(t("staffReports.occupancy.occupiedSub"))} />
      </TileRow>
      <TileRow>
        <StatTile
          {...k}
          className="flex-1"
          icon={BedSingle}
          tone="info"
          label={t("staffReports.occupancy.vacant")}
          value={v(totals.vacant_beds)}
          caption={caption(t("staffReports.occupancy.vacantSub", { count: totals.maintenance_beds + totals.blocked_beds }))}
        />
        <StatTile
          {...k}
          className="flex-1"
          icon={Percent}
          tone="neutral"
          label={t("staffReports.occupancy.rate")}
          value={q.isError ? "—" : `${totals.occupancy_pct}%`}
          caption={caption(t("staffReports.occupancy.rateSub"))}
        />
      </TileRow>

      <PanelCard title={t("staffReports.occupancy.byBlock")} description={t("staffReports.occupancy.byBlockSub")}>
        <PanelState
          isLoading={q.isLoading}
          isError={q.isError}
          errorKey={reportErrorKey(q.error, "staffReports.errors.occupancy")}
          onRetry={() => void q.refetch()}
          isEmpty={rows.length === 0}
          emptyTitle={t("staffReports.occupancy.empty")}
        >
          {rows.map((r, i) => (
            <Fragment key={r.block_id ?? "no-block"}>
              {i > 0 ? <ListSeparator isInset /> : null}
              <View className="gap-2 px-4 py-3">
                <View className="flex-row items-center gap-2">
                  <Text variant="body" className="flex-1 font-semibold" numberOfLines={1}>
                    {blockName(r)}
                  </Text>
                  <Text variant="subhead" className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
                    {`${r.occupancy_pct}%`}
                  </Text>
                </View>
                <OccupancyBar counts={r} fmt={fmt} />
              </View>
            </Fragment>
          ))}
          {showPropertyTotal && rows.length > 0 ? (
            <>
              <ListSeparator />
              <View className="gap-2 px-4 py-3">
                <View className="flex-row items-center gap-2">
                  <Text variant="body" className="flex-1 font-bold">
                    {t("staffReports.occupancy.propertyTotal")}
                  </Text>
                  <Text variant="subhead" className="font-bold" style={{ fontVariant: ["tabular-nums"] }}>
                    {`${totals.occupancy_pct}%`}
                  </Text>
                </View>
                <OccupancyBar counts={totals} fmt={fmt} />
              </View>
            </>
          ) : null}
        </PanelState>
      </PanelCard>
    </View>
  );
}

// ─── Monthly attendance ──────────────────────────────────────────────────────

const ATTENDANCE_STEP = 30;

export function AttendancePanel({ scope, tz }: { scope: ReportScope; tz: string }) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const thisMonth = propertyToday(tz).slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [shown, setShown] = useState(ATTENDANCE_STEP);
  const q = useAttendanceReport(scope, month);
  const rows = useMemo(() => sortAttendanceRows(q.data ?? []), [q.data]);
  const summary = attendanceSummary(rows);
  const monthLabel = new Intl.DateTimeFormat(fmt.locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(
    new Date(`${month}-01T00:00:00Z`),
  );
  const v = (n: number) => (q.isError ? "—" : fmt.count(n));
  const k = kpiProps(q, t);
  const caption = (s: string) => (q.isError ? t("staffReports.kpi.retry") : s);
  const changeMonth = (next: string) => {
    setMonth(next);
    setShown(ATTENDANCE_STEP);
  };
  const notify = useNotify();
  const [isExporting, setExporting] = useState(false);
  // Web AttendanceReportPanel ExportButton (CSV): the month's rows in the web column order.
  const exportCsv = async () => {
    if (isExporting || rows.length === 0) return;
    setExporting(true);
    try {
      const csv = toCsv(
        [
          t("staffReports.attendance.cols.student"),
          t("staffReports.attendance.cols.admission"),
          t("staffReports.attendance.cols.present"),
          t("staffReports.attendance.cols.absent"),
          t("staffReports.attendance.cols.late"),
          t("staffReports.attendance.cols.leave"),
          t("staffReports.attendance.cols.outPass"),
          t("staffReports.attendance.cols.marked"),
          t("staffReports.attendance.cols.pct"),
        ],
        rows.map((r) => [
          r.full_name ?? "",
          r.admission_number ?? "",
          r.present_days,
          r.absent_days,
          r.late_days,
          r.leave_days,
          r.out_pass_days,
          r.marked_days,
          r.attendance_pct ?? "",
        ]),
      );
      await shareCsv(csvFileName("attendance-report", month), csv, t("staffReports.attendance.exportTitle", { month: monthLabel }));
    } catch (e) {
      notify.error(
        t("staffReports.attendance.exportFailed"),
        e instanceof CsvShareError && e.reason === "unavailable" ? t("staffComplaints.export.unavailable") : undefined,
      );
    } finally {
      setExporting(false);
    }
  };

  return (
    <View className="gap-4">
      <Card className="flex-row items-center gap-2 px-2 py-1">
        <IconButton icon={ChevronLeft} variant="ghost" accessibilityLabel={t("staffReports.attendance.prevMonth")} onPress={() => changeMonth(shiftMonth(month, -1))} />
        <Text variant="headline" className="flex-1 text-center" accessibilityLiveRegion="polite">
          {monthLabel}
        </Text>
        <IconButton
          icon={ChevronRight}
          variant="ghost"
          accessibilityLabel={t("staffReports.attendance.nextMonth")}
          isDisabled={month >= thisMonth}
          onPress={() => changeMonth(month >= thisMonth ? month : shiftMonth(month, 1))}
        />
      </Card>
      <Button
        label={t("staffReports.attendance.export")}
        icon={Download}
        variant="secondary"
        isFullWidth
        isLoading={isExporting}
        isDisabled={q.isLoading || q.isError || rows.length === 0}
        accessibilityHint={t("staffReports.attendance.exportHint")}
        onPress={() => void exportCsv()}
      />
      <TileRow>
        <StatTile {...k} className="flex-1" icon={Users} tone="brand" label={t("staffReports.attendance.marked")} value={v(summary.studentsMarked)} caption={caption(t("staffReports.attendance.markedSub"))} />
        <StatTile
          {...k}
          className="flex-1"
          icon={TrendingUp}
          tone="info"
          label={t("staffReports.attendance.average")}
          value={q.isError || summary.avgPct === null ? "—" : `${summary.avgPct}%`}
          caption={caption(t("staffReports.attendance.averageSub"))}
        />
      </TileRow>
      <TileRow>
        <StatTile {...k} className="flex-1" icon={UserCheck} tone="success" label={t("staffReports.attendance.present")} value={v(summary.present)} caption={caption(t("staffReports.attendance.acrossAll"))} />
        <StatTile {...k} className="flex-1" icon={UserX} tone="danger" label={t("staffReports.attendance.absent")} value={v(summary.absent)} caption={caption(t("staffReports.attendance.acrossAll"))} />
      </TileRow>

      <PanelCard title={t("staffReports.attendance.listTitle")} description={t("staffReports.attendance.listSub")}>
        <PanelState
          isLoading={q.isLoading}
          isError={q.isError}
          errorKey={reportErrorKey(q.error, "staffReports.errors.attendance")}
          onRetry={() => void q.refetch()}
          isEmpty={rows.length === 0}
          emptyTitle={t("staffReports.attendance.empty")}
        >
          {rows.slice(0, shown).map((r, i) => {
            const visual = r.attendance_pct === null ? null : attendancePctVisual(r.attendance_pct);
            const pctText = r.attendance_pct === null ? "—" : `${r.attendance_pct}%`;
            return (
              <Fragment key={r.student_id}>
                {i > 0 ? <ListSeparator isInset /> : null}
                <ListRow
                  title={r.full_name ?? t("staffReports.attendance.unknownStudent")}
                  subtitle={r.admission_number ?? undefined}
                  meta={t("staffReports.attendance.rowMeta", {
                    present: r.present_days,
                    absent: r.absent_days,
                    late: r.late_days,
                    leave: r.leave_days,
                    out: r.out_pass_days,
                  })}
                  trailing={
                    visual ? (
                      <TonePill tone={visual.tone} icon={visual.icon} label={pctText} size="sm" />
                    ) : (
                      <Text variant="subhead" color="muted">
                        —
                      </Text>
                    )
                  }
                  trailingAccessibilityLabel={t("staffReports.attendance.pctA11y", { pct: pctText })}
                  hasChevron={false}
                />
              </Fragment>
            );
          })}
          {rows.length > shown ? (
            <View className="px-4 pb-4 pt-2">
              <Button
                label={t("staffReports.attendance.showMore", { count: Math.min(ATTENDANCE_STEP, rows.length - shown) })}
                variant="outline"
                isFullWidth
                onPress={() => setShown((n) => n + ATTENDANCE_STEP)}
              />
            </View>
          ) : null}
        </PanelState>
      </PanelCard>
      {q.isFetching && !q.isLoading ? <ActivityIndicator /> : null}
    </View>
  );
}

// ─── Collections & aging (admin) ─────────────────────────────────────────────

const PRESETS: readonly CollectionPreset[] = ["thisMonth", "lastMonth"];

function AgingList({
  scope,
  fmt,
  onOpenInvoice,
}: {
  scope: ReportScope;
  fmt: Formatters;
  onOpenInvoice?: (invoiceId: string) => void;
}) {
  const { t } = useTranslation();
  const dateFmt = useFormatters("UTC");
  const q = useAgingInvoices(scope);
  const rows = q.data?.pages.flatMap((p) => p.rows) ?? [];
  const total = q.data?.pages[0]?.total ?? 0;
  const propertyId = scope.propertyId;
  // Web agingCsv over every unpaid invoice (exportAgingInvoices), not just the loaded pages.
  const buildCsv = async () => {
    const all = propertyId ? await fetchAllAgingInvoices(propertyId) : [];
    return {
      fileName: csvFileName("aging-report", propertyToday(DEFAULT_PROPERTY_TZ)),
      title: t("staffReports.collections.exportTitle"),
      csv: toCsv(
        [
          t("staffReports.collections.cols.invoice"),
          t("staffReports.collections.cols.student"),
          t("staffReports.collections.cols.due"),
          t("staffReports.collections.cols.daysOverdue"),
          t("staffReports.collections.cols.bucket"),
          t("staffReports.collections.cols.outstanding"),
          t("staffReports.collections.cols.status"),
        ],
        all.map((r) => [r.invoice_number, r.student_name ?? "", r.due_date, r.days_overdue, r.aging_bucket, csvRupees(r.balance_paise), r.status]),
      ),
    };
  };
  return (
    <PanelCard title={t("staffReports.collections.unpaid")} description={t("staffReports.collections.unpaidSub", { count: total })}>
      {rows.length > 0 && !q.isError ? (
        <View className="px-4 pb-2">
          <ExportCsvButton
            label={t("staffReports.collections.export")}
            hint={t("staffReports.collections.exportHint")}
            isDisabled={q.isLoading || !propertyId}
            failedKey="staffReports.exportFailed"
            build={buildCsv}
          />
        </View>
      ) : null}
      <PanelState
        isLoading={q.isLoading}
        isError={q.isError}
        errorKey={reportErrorKey(q.error, "staffReports.errors.aging")}
        onRetry={() => void q.refetch()}
        isEmpty={rows.length === 0}
        emptyTitle={t("staffReports.collections.noUnpaid")}
      >
        {rows.map((r, i) => {
          const bucket = isAgingBucket(r.aging_bucket) ? r.aging_bucket : null;
          const visual = bucket ? AGING_VISUAL[bucket] : null;
          const bucketLabel = bucket ? t(`staffReports.collections.buckets.${bucket}`) : r.aging_bucket;
          return (
            <Fragment key={r.id}>
              {i > 0 ? <ListSeparator isInset /> : null}
              <ListRow
                title={r.student_name ?? t("staffReports.collections.unknownResident")}
                subtitle={`${r.invoice_number} · ${t("staffReports.collections.due", { date: dateFmt.date(r.due_date) })}`}
                meta={r.days_overdue > 0 ? t("staffReports.collections.daysOverdue", { count: r.days_overdue }) : undefined}
                trailing={
                  <View className="items-end gap-1">
                    <Text variant="subhead" className="font-semibold" style={{ fontVariant: ["tabular-nums"] }}>
                      {fmt.money(r.balance_paise)}
                    </Text>
                    {visual ? <TonePill tone={visual.tone} icon={visual.icon} label={bucketLabel} size="sm" /> : null}
                  </View>
                }
                trailingAccessibilityLabel={`${fmt.money(r.balance_paise)}, ${bucketLabel}`}
                hasChevron={!!onOpenInvoice}
                onPress={onOpenInvoice ? () => onOpenInvoice(r.id) : undefined}
                accessibilityHint={onOpenInvoice ? t("staffReports.collections.openInvoiceHint") : undefined}
              />
            </Fragment>
          );
        })}
        {q.hasNextPage ? (
          <View className="px-4 pb-4 pt-2">
            <Button
              label={t("staffReports.collections.loadMore")}
              variant="outline"
              isFullWidth
              isLoading={q.isFetchingNextPage}
              onPress={() => void q.fetchNextPage()}
            />
          </View>
        ) : null}
      </PanelState>
    </PanelCard>
  );
}

export function CollectionsPanel({
  scope,
  canSeeCollected,
  onOpenDues,
  onOpenInvoice,
}: {
  scope: ReportScope;
  /**
   * fn_collection_report is SECURITY INVOKER: received / refunded / rate
   * come from `payments` and `refunds` under the caller's RLS. Pass true only
   * when the caller can read invoices, payments AND refunds; otherwise those
   * tiles show "—" instead of a silently wrong 0 / overstated figure.
   */
  canSeeCollected: boolean;
  /** Web onOpenOverdue → the overdue invoices (Finance → Outstanding dues). */
  onOpenDues?: () => void;
  onOpenInvoice?: (invoiceId: string) => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const dateFmt = useFormatters("UTC");
  const [preset, setPreset] = useState<CollectionPreset>("thisMonth");
  // Web reports collections on IST calendar months (report-range.ts).
  const range = presetRange(preset, propertyToday(DEFAULT_PROPERTY_TZ));
  const q = useCollectionReport(scope, range);
  const bucketsQ = useAgingBuckets(scope);
  const c = q.data;
  const k = kpiProps(q, t);
  const money = (paise: number | undefined) => (q.isError ? "—" : paise === undefined ? null : fmt.money(paise));
  const caption = (s: string) => (q.isError ? t("staffReports.kpi.retry") : s);
  const gated = { isLoading: false, onPress: undefined, accessibilityHint: undefined, value: "—", caption: t("staffReports.collections.needsAccess") };

  return (
    <View className="gap-4">
      <Banner tone="info" icon={Wallet} title={t("staffReports.collections.notPnl")} description={t("staffReports.collections.notPnlBody")} />
      <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={t("staffReports.collections.periodLabel")}>
        {PRESETS.map((p) => (
          <ChoiceChip key={p} label={t(`staffReports.collections.presets.${p}`)} isSelected={preset === p} onPress={() => setPreset(p)} />
        ))}
      </View>
      <Text variant="footnote" color="muted">
        {t("staffReports.collections.period", { from: dateFmt.date(range.from), to: dateFmt.date(range.to) })}
      </Text>
      <TileRow>
        <StatTile
          {...k}
          className="flex-1"
          icon={FileText}
          tone="brand"
          label={t("staffReports.collections.billed")}
          value={money(c?.billed_paise)}
          caption={caption(t("staffReports.collections.billedSub", { count: c?.eligible_invoice_count ?? 0 }))}
        />
        {canSeeCollected ? (
          <StatTile {...k} className="flex-1" icon={Wallet} tone="success" label={t("staffReports.collections.received")} value={money(c?.received_paise)} caption={caption(t("staffReports.collections.receivedSub"))} />
        ) : (
          <StatTile {...gated} className="flex-1" icon={Wallet} tone="neutral" label={t("staffReports.collections.received")} />
        )}
      </TileRow>
      <TileRow>
        {canSeeCollected ? (
          <>
            <StatTile {...k} className="flex-1" icon={Undo2} tone="neutral" label={t("staffReports.collections.refunded")} value={money(c?.refunded_paise)} caption={caption(t("staffReports.collections.refundedSub"))} />
            <StatTile
              {...k}
              className="flex-1"
              icon={Percent}
              tone="info"
              label={t("staffReports.collections.rate")}
              value={q.isError ? "—" : c ? pctLabel(c.collection_rate_pct) : null}
              caption={caption(
                c && c.billed_paise > 0
                  ? t("staffReports.collections.rateSub", { collected: fmt.money(c.collected_paise), billed: fmt.money(c.billed_paise) })
                  : t("staffReports.collections.rateNone"),
              )}
            />
          </>
        ) : (
          <>
            <StatTile {...gated} className="flex-1" icon={Undo2} tone="neutral" label={t("staffReports.collections.refunded")} />
            <StatTile {...gated} className="flex-1" icon={Percent} tone="neutral" label={t("staffReports.collections.rate")} />
          </>
        )}
      </TileRow>
      <TileRow>
        <StatTile {...k} className="flex-1" icon={Coins} tone="warning" label={t("staffReports.collections.pending")} value={money(c?.pending_paise)} caption={caption(t("staffReports.collections.pendingSub"))} />
        <StatTile
          {...k}
          className="flex-1"
          icon={TriangleAlert}
          tone="danger"
          onPress={q.isError ? k.onPress : onOpenDues}
          accessibilityHint={q.isError ? k.accessibilityHint : onOpenDues ? t("staffReports.collections.overdueHint") : undefined}
          label={t("staffReports.collections.overdue")}
          value={q.isError ? "—" : c ? fmt.count(c.overdue_count) : null}
          caption={caption(
            c && c.due_unpaid_count > 0
              ? t("staffReports.collections.overdueSub", {
                  amount: fmt.money(c.overdue_balance_paise),
                  pct: pctLabel(c.overdue_pct),
                  count: c.due_unpaid_count,
                })
              : t("staffReports.collections.overdueNone"),
          )}
        />
      </TileRow>

      <PanelCard title={t("staffReports.collections.aging")} description={t("staffReports.collections.agingSub")}>
        <PanelState
          isLoading={bucketsQ.isLoading}
          isError={bucketsQ.isError}
          errorKey={reportErrorKey(bucketsQ.error, "staffReports.errors.aging")}
          onRetry={() => void bucketsQ.refetch()}
          isEmpty={false}
          emptyTitle=""
        >
          {AGING_BUCKETS.map((b, i) => {
            const visual = AGING_VISUAL[b];
            const entry = bucketsQ.data?.[b];
            return (
              <KeyValueRow
                key={b}
                icon={visual.icon}
                label={t(`staffReports.collections.buckets.${b}`)}
                value={`${fmt.money(entry?.paise ?? 0)} · ${t("staffReports.collections.invoices", { count: entry?.count ?? 0 })}`}
                hasDivider={i > 0}
              />
            );
          })}
        </PanelState>
      </PanelCard>

      <AgingList scope={scope} fmt={fmt} onOpenInvoice={onOpenInvoice} />
      <Text variant="caption1" color="muted" className="px-1">
        {t("staffReports.collections.footnote")}
      </Text>
    </View>
  );
}

export const REPORT_VIEW_ICON = {
  sla: MessageSquareWarning,
  occupancy: BedDouble,
  attendance: CalendarCheck,
  collections: Wallet,
} as const;
