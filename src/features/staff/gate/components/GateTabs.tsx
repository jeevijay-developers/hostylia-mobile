/**
 * The four Gate tabs (web WardenGatePage tabs). Each has a fixed toolbar
 * (search and filter chips) over a paged, server-filtered list; the shared
 * header (KPIs, overdue alert) scrolls with the list.
 *
 * - Approvals: passes by status (pending first by default), searched by pass
 *   number, student name, admission number or room; swipe right to approve,
 *   left to reject (pending only, gate_passes_edit), tap for the pass.
 * - Scan: QR scanner and manual entry with the OUT / IN switch, the last
 *   result, then the students currently out (fn_students_on_out_pass),
 *   overdue first.
 * - Visitors: register (visitors_create), views with counts (all / expected /
 *   inside / checked out), "today" scope, search by visitor or host; swipe
 *   right to check IN, left to check OUT (visitors_edit + gate_events).
 * - Feed: gate events newest first (entries / exits / late alerts, today
 *   scope, search), refreshed live by the shell's realtime channel.
 */
import {
  CalendarDays,
  DoorOpen,
  Keyboard,
  ScanLine,
  SearchX,
  ShieldCheck,
  UserPlus,
  Users,
} from "lucide-react-native";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import {
  Button,
  Card,
  ChoiceChip,
  haptics,
  SegmentedControl,
  Text,
  useNotify,
  type SegmentOption,
} from "@/design";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type { Formatters } from "@/lib/format";

import type { StaffToday } from "../../shared/today";
import { useStaffNavigator } from "../../staff-navigator";
import type { StaffRole } from "../../staff-scope";
import { StudentSearchField } from "../../students/components/StudentSearchField";
import {
  APPROVAL_FILTER_ICONS,
  APPROVAL_FILTERS,
  FEED_FILTER_ICONS,
  FEED_FILTERS,
  VISITOR_VIEW_ICONS,
  VISITOR_VIEWS,
  type ApprovalFilter,
  type FeedFilter,
  type GateAccess,
  type VisitorView,
} from "../model";
import { gateActionErrorKey, useCheckVisitor } from "../mutations";
import {
  useCurrentlyOut,
  useGateFeed,
  useGatePassList,
  useVisitorCounts,
  useVisitorList,
  type GateReadError,
  type GateScope,
  type VisitorRow,
} from "../queries";
import { useScanRunner, type ScanAttempt } from "../scan-runner";
import { DecisionSheet, type DecisionRequest } from "./DecisionSheet";
import { GateList } from "./GateList";
import { FeedListRow, GatePassListRow, OutListRow, VisitorListRow } from "./GateRows";
import { ManualScanSheet } from "./ManualScanSheet";
import { QrScannerModal } from "./QrScannerModal";
import { ScanResultCard } from "./ScanResultCard";
import { RegisterVisitorSheet, VisitorDetailSheet } from "./VisitorSheets";

export interface GateTabProps {
  scope: GateScope;
  access: GateAccess;
  role: StaffRole;
  day: StaffToday;
  fmt: Formatters;
  now: number;
  /** KPIs and alerts, scrolled with the list. */
  header: ReactNode;
}

function readErrorKey(e: unknown, fallback: string): string {
  return e && typeof e === "object" && "key" in e && typeof (e as GateReadError).key === "string"
    ? (e as GateReadError).key
    : fallback;
}

function Toolbar({ children }: { children: ReactNode }) {
  return <View className="gap-3 px-4 pb-2 pt-3">{children}</View>;
}

function ChipRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerClassName="gap-2"
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
    >
      {children}
    </ScrollView>
  );
}

function CountLine({ text }: { text: string }) {
  return (
    <Text variant="footnote" color="muted" className="px-1" accessibilityLiveRegion="polite">
      {text}
    </Text>
  );
}

// ─── Approvals ──────────────────────────────────────────────────────────────

export function ApprovalsTab({
  scope,
  access,
  role,
  fmt,
  now,
  header,
  filter,
  onFilterChange,
}: GateTabProps & { filter: ApprovalFilter; onFilterChange: (f: ApprovalFilter) => void }) {
  const { t } = useTranslation();
  const nav = useStaffNavigator();
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 300);
  const list = useGatePassList(scope, filter, q, true);
  const [decision, setDecision] = useState<DecisionRequest | null>(null);
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.rows) ?? [], [list.data]);
  const total = list.data?.pages[0]?.total ?? 0;
  const isFiltered = q.length > 0;

  return (
    <>
      <Toolbar>
        <StudentSearchField
          value={search}
          onChangeText={setSearch}
          placeholder={t("staffGate.approvals.searchPlaceholder")}
          accessibilityLabel={t("staffGate.approvals.searchLabel")}
          clearLabel={t("common.clear")}
        />
        <ChipRow label={t("staffGate.approvals.filterLabel")}>
          {APPROVAL_FILTERS.map((f) => (
            <ChoiceChip
              key={f}
              label={t(`staffGate.approvals.filters.${f}`)}
              icon={APPROVAL_FILTER_ICONS[f]}
              isSelected={filter === f}
              onPress={() => onFilterChange(f)}
            />
          ))}
        </ChipRow>
      </Toolbar>
      <GateList
        rows={rows}
        keyOf={(r) => r.id}
        extraData={`${now}-${access.decidePasses}`}
        renderRow={(row) => (
          <GatePassListRow
            row={row}
            fmt={fmt}
            now={now}
            canDecide={access.decidePasses}
            onOpen={(r) => nav.toGatePassDetail(r.id)}
            onDecide={(r, d) =>
              setDecision({
                passId: r.id,
                passNumber: r.passNumber,
                studentName: r.studentName,
                reason: r.reason,
                outAt: r.outAt,
                expectedInAt: r.expectedInAt,
                decision: d,
              })
            }
          />
        )}
        header={
          <>
            {header}
            {!list.isLoading && rows.length > 0 ? <CountLine text={t("staffGate.approvals.count", { count: total })} /> : null}
          </>
        }
        isLoading={list.isLoading}
        isError={list.isError}
        errorTitle={t(readErrorKey(list.error, "staffGate.errors.loadPasses"))}
        onRetry={() => void list.refetch()}
        empty={
          isFiltered
            ? { icon: SearchX, title: t("staffGate.approvals.noMatches"), description: t("staffGate.noMatchesBody") }
            : {
                icon: ShieldCheck,
                title: t(`staffGate.approvals.empty.${filter}`),
                description: filter === "PENDING" ? t("staffGate.approvals.emptyPendingBody") : undefined,
              }
        }
        hasNextPage={list.hasNextPage}
        isFetchingNextPage={list.isFetchingNextPage}
        onLoadMore={() => void list.fetchNextPage()}
        onRefresh={() => list.refetch()}
      />
      <DecisionSheet request={decision} role={role} fmt={fmt} onClose={() => setDecision(null)} />
    </>
  );
}

// ─── Scan ───────────────────────────────────────────────────────────────────

export function ScanTab({ scope, access, day, fmt, now, header }: GateTabProps) {
  const { t } = useTranslation();
  const nav = useStaffNavigator();
  const runner = useScanRunner(scope.propertyId);
  const [direction, setDirection] = useState<"IN" | "OUT">("OUT");
  const [isScannerOpen, setScannerOpen] = useState(false);
  const [isManualOpen, setManualOpen] = useState(false);
  const [last, setLast] = useState<ScanAttempt | null>(null);
  const out = useCurrentlyOut(scope, day, access.scan);
  const rows = out.data ?? [];
  const overdueCount = rows.filter((r) => r.isOverdue || Date.parse(r.expectedInAt) < now).length;

  const directionOptions: SegmentOption<"OUT" | "IN">[] = [
    { value: "OUT", label: t("staffGate.actions.checkOut") },
    { value: "IN", label: t("staffGate.actions.checkIn") },
  ];

  const scanCard = (
    <Card className="gap-3 p-4">
      <Text variant="headline" accessibilityRole="header">
        {t("staffGate.scan.title")}
      </Text>
      <SegmentedControl
        options={directionOptions}
        value={direction}
        onChange={setDirection}
        accessibilityLabel={t("staffGate.scan.directionLabel")}
      />
      <Text variant="footnote" color="muted">
        {direction === "OUT" ? t("staffGate.scan.outHelp") : t("staffGate.scan.inHelp")}
      </Text>
      <Button
        label={t("staffGate.scan.open")}
        icon={ScanLine}
        size="lg"
        isFullWidth
        haptic="impact"
        onPress={() => setScannerOpen(true)}
      />
      <Button
        label={t("staffGate.scan.manual")}
        icon={Keyboard}
        variant="secondary"
        isFullWidth
        onPress={() => setManualOpen(true)}
      />
    </Card>
  );

  return (
    <>
      <GateList
        rows={rows}
        keyOf={(r) => r.passId}
        extraData={now}
        renderRow={(row) => <OutListRow row={row} fmt={fmt} now={now} onOpen={(r) => nav.toGatePassDetail(r.passId)} />}
        header={
          <>
            {header}
            {scanCard}
            {last ? (
              <ScanResultCard
                attempt={last}
                fmt={fmt}
                onOpenPass={(id) => nav.toGatePassDetail(id)}
                onNext={() => {
                  setLast(null);
                  setScannerOpen(true);
                }}
              />
            ) : null}
            <View className="gap-1 px-1 pt-2">
              <Text variant="headline" accessibilityRole="header">
                {t("staffGate.out.title")}
              </Text>
              {!out.isLoading && rows.length > 0 ? (
                <Text variant="footnote" color="muted" accessibilityLiveRegion="polite">
                  {overdueCount > 0
                    ? t("staffGate.out.countOverdue", { count: rows.length, overdue: overdueCount })
                    : t("staffGate.out.count", { count: rows.length })}
                </Text>
              ) : null}
            </View>
          </>
        }
        isLoading={out.isLoading}
        isError={out.isError}
        errorTitle={t(readErrorKey(out.error, "staffGate.errors.loadOut"))}
        onRetry={() => void out.refetch()}
        empty={{ icon: DoorOpen, title: t("staffGate.out.empty"), description: t("staffGate.out.emptyBody") }}
        onRefresh={() => out.refetch()}
      />
      <QrScannerModal
        isOpen={isScannerOpen}
        onClose={(attempt) => {
          setScannerOpen(false);
          if (attempt) setLast(attempt);
        }}
        direction={direction}
        onDirectionChange={setDirection}
        onScan={runner.run}
        onManualEntry={() => setManualOpen(true)}
        onOpenPass={(id) => nav.toGatePassDetail(id)}
        fmt={fmt}
      />
      <ManualScanSheet
        isOpen={isManualOpen}
        onClose={(attempt) => {
          setManualOpen(false);
          if (attempt) setLast(attempt);
        }}
        direction={direction}
        onDirectionChange={setDirection}
        onScan={runner.run}
        onOpenPass={(id) => nav.toGatePassDetail(id)}
        fmt={fmt}
      />
    </>
  );
}

// ─── Visitors ───────────────────────────────────────────────────────────────

export function VisitorsTab({
  scope,
  access,
  day,
  fmt,
  now,
  header,
  view,
  todayOnly,
  onViewChange,
  onTodayOnlyChange,
}: GateTabProps & {
  view: VisitorView;
  todayOnly: boolean;
  onViewChange: (v: VisitorView) => void;
  onTodayOnlyChange: (v: boolean) => void;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const check = useCheckVisitor();
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 300);
  const list = useVisitorList(scope, view, todayOnly, q, day, true);
  const counts = useVisitorCounts(scope, day, true);
  const [detail, setDetail] = useState<VisitorRow | null>(null);
  const [isRegisterOpen, setRegisterOpen] = useState(false);
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.rows) ?? [], [list.data]);
  const total = list.data?.pages[0]?.total ?? 0;
  const isFiltered = q.length > 0 || view !== "all" || todayOnly;

  const quickCheck = (row: VisitorRow, direction: "IN" | "OUT") => {
    if (check.isPending) return;
    check.mutate(
      { visitorId: row.id, direction },
      {
        onSuccess: () =>
          notify.success(t(direction === "IN" ? "staffGate.done.checkedIn" : "staffGate.done.checkedOut", { name: row.name })),
        onError: (e) => {
          haptics.error();
          notify.error(t(gateActionErrorKey(e, "staffGate.errors.visitorFailed")));
        },
      },
    );
  };

  return (
    <>
      <Toolbar>
        <View className="flex-row items-center gap-2">
          <View className="flex-1">
            <StudentSearchField
              value={search}
              onChangeText={setSearch}
              placeholder={t("staffGate.visitors.searchPlaceholder")}
              accessibilityLabel={t("staffGate.visitors.searchLabel")}
              clearLabel={t("common.clear")}
            />
          </View>
          {access.registerVisitor ? (
            <Button
              label={t("staffGate.visitors.register")}
              icon={UserPlus}
              variant="secondary"
              haptic="selection"
              onPress={() => setRegisterOpen(true)}
            />
          ) : null}
        </View>
        <ChipRow label={t("staffGate.visitors.filterLabel")}>
          {VISITOR_VIEWS.map((v) => {
            const label = t(`staffGate.visitors.views.${v}`);
            const n = counts.data ? counts.data[v] : null;
            return (
              <ChoiceChip
                key={v}
                label={n === null ? label : t("staffGate.chipCount", { label, count: n })}
                icon={VISITOR_VIEW_ICONS[v]}
                isSelected={view === v}
                onPress={() => onViewChange(v)}
              />
            );
          })}
          {view === "all" ? (
            <ChoiceChip
              label={t("staffGate.todayOnly")}
              icon={CalendarDays}
              isSelected={todayOnly}
              onPress={() => onTodayOnlyChange(!todayOnly)}
            />
          ) : null}
        </ChipRow>
      </Toolbar>
      <GateList
        rows={rows}
        keyOf={(r) => r.id}
        extraData={`${access.checkVisitors}-${now}`}
        renderRow={(row) => (
          <VisitorListRow row={row} fmt={fmt} canCheck={access.checkVisitors} onOpen={setDetail} onCheck={quickCheck} />
        )}
        header={
          <>
            {header}
            {!list.isLoading && rows.length > 0 ? <CountLine text={t("staffGate.visitors.count", { count: total })} /> : null}
          </>
        }
        isLoading={list.isLoading}
        isError={list.isError}
        errorTitle={t(readErrorKey(list.error, "staffGate.errors.loadVisitors"))}
        onRetry={() => void list.refetch()}
        empty={
          isFiltered
            ? {
                icon: SearchX,
                title: t("staffGate.visitors.noMatches"),
                description: t("staffGate.noMatchesBody"),
                action:
                  view !== "all" || todayOnly
                    ? {
                        label: t("staffGate.clearFilters"),
                        onPress: () => {
                          onViewChange("all");
                          onTodayOnlyChange(false);
                        },
                      }
                    : undefined,
              }
            : {
                icon: Users,
                title: t("staffGate.visitors.empty"),
                description: t("staffGate.visitors.emptyBody"),
                action: access.registerVisitor
                  ? { label: t("staffGate.visitors.register"), onPress: () => setRegisterOpen(true) }
                  : undefined,
              }
        }
        hasNextPage={list.hasNextPage}
        isFetchingNextPage={list.isFetchingNextPage}
        onLoadMore={() => void list.fetchNextPage()}
        onRefresh={() => Promise.all([list.refetch(), counts.refetch()])}
      />
      <VisitorDetailSheet visitor={detail} fmt={fmt} canCheck={access.checkVisitors} onClose={() => setDetail(null)} />
      {access.registerVisitor ? (
        <RegisterVisitorSheet isOpen={isRegisterOpen} onClose={() => setRegisterOpen(false)} scope={scope} />
      ) : null}
    </>
  );
}

// ─── Live feed ──────────────────────────────────────────────────────────────

export function FeedTab({
  scope,
  access,
  day,
  fmt,
  header,
  filter,
  todayOnly,
  onFilterChange,
  onTodayOnlyChange,
}: GateTabProps & {
  filter: FeedFilter;
  todayOnly: boolean;
  onFilterChange: (f: FeedFilter) => void;
  onTodayOnlyChange: (v: boolean) => void;
}) {
  const { t } = useTranslation();
  const nav = useStaffNavigator();
  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 300);
  const list = useGateFeed(scope, access, filter, todayOnly, q, day, true);
  const rows = useMemo(() => list.data?.pages.flatMap((p) => p.rows) ?? [], [list.data]);
  const total = list.data?.pages[0]?.total ?? 0;
  const isFiltered = q.length > 0 || filter !== "all" || todayOnly;

  return (
    <>
      <Toolbar>
        <StudentSearchField
          value={search}
          onChangeText={setSearch}
          placeholder={t("staffGate.feed.searchPlaceholder")}
          accessibilityLabel={t("staffGate.feed.searchLabel")}
          clearLabel={t("common.clear")}
        />
        <ChipRow label={t("staffGate.feed.filterLabel")}>
          {FEED_FILTERS.map((f) => (
            <ChoiceChip
              key={f}
              label={t(`staffGate.feed.filters.${f}`)}
              icon={FEED_FILTER_ICONS[f]}
              isSelected={filter === f}
              onPress={() => onFilterChange(f)}
            />
          ))}
          <ChoiceChip
            label={t("staffGate.todayOnly")}
            icon={CalendarDays}
            isSelected={todayOnly}
            onPress={() => onTodayOnlyChange(!todayOnly)}
          />
        </ChipRow>
      </Toolbar>
      <GateList
        rows={rows}
        keyOf={(r) => r.id}
        renderRow={(row) => (
          <FeedListRow
            row={row}
            fmt={fmt}
            onOpen={access.passes ? (r) => (r.gatePassId ? nav.toGatePassDetail(r.gatePassId) : undefined) : undefined}
          />
        )}
        header={
          <>
            {header}
            {!list.isLoading && rows.length > 0 ? <CountLine text={t("staffGate.feed.count", { count: total })} /> : null}
          </>
        }
        isLoading={list.isLoading}
        isError={list.isError}
        errorTitle={t(readErrorKey(list.error, "staffGate.errors.loadFeed"))}
        onRetry={() => void list.refetch()}
        empty={
          isFiltered
            ? {
                icon: SearchX,
                title: t("staffGate.feed.noMatches"),
                description: t("staffGate.noMatchesBody"),
                action:
                  filter !== "all" || todayOnly
                    ? {
                        label: t("staffGate.clearFilters"),
                        onPress: () => {
                          onFilterChange("all");
                          onTodayOnlyChange(false);
                        },
                      }
                    : undefined,
              }
            : { icon: DoorOpen, title: t("staffGate.feed.empty"), description: t("staffGate.feed.emptyBody") }
        }
        hasNextPage={list.hasNextPage}
        isFetchingNextPage={list.isFetchingNextPage}
        onLoadMore={() => void list.fetchNextPage()}
        onRefresh={() => list.refetch()}
      />
    </>
  );
}
