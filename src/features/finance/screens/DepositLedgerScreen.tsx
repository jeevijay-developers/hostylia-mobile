/**
 * Security-deposit ledger (web DepositLedgerPanel), role-agnostic and
 * read-only. RLS: deposit_ledger_entries → can_view_payments.
 *
 * - No `studentId`: pick a resident (active residents of the property,
 *   searchable, paged in the database); picking pushes their ledger.
 * - `studentId`: the resident's ledger for the active allocation (else every
 *   entry of the student): balance held, deductions, refunded, the
 *   provisional move-out refund (provisional_refund_paise, as web
 *   previewMoveOut), type filter chips with counts, entries newest first
 *   with the running balance (state = colour + icon + text), CSV export.
 *
 * Deductions and refunds are made on the web during move-out; nothing here
 * writes or moves money.
 */
import { Download, PiggyBank, SearchX, UserRound } from "lucide-react-native";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import {
  Avatar,
  Button,
  Card,
  ChoiceChip,
  EmptyState,
  IconWell,
  KeyValueRow,
  ListRow,
  ListSeparator,
  Reveal,
  Screen,
  SkeletonCard,
  Text,
  TonePill,
} from "@/design";
import { useFeeDates } from "@/features/fees/components";
import { isUuid } from "@/features/fees/model";
import { useStaffToday } from "@/features/staff/shared/today";
import { useDebouncedValue } from "@/hooks/use-debounced-value";

import { useFinance } from "../context";
import { exportLedgerCsv } from "../export";
import {
  cleanSearch,
  LEDGER_FILTERS,
  ledgerCategory,
  ledgerTypeKey,
  ledgerVisual,
  ledgerWithBalance,
  summariseLedger,
  type LedgerFilter,
} from "../model";
import { useDepositLedger, useLedgerStudent, useLedgerStudents, useProvisionalRefund, type LedgerStudent } from "../queries";
import { FinanceErrorState, FinanceListToolbar, TABULAR } from "../components/FinanceBits";
import { FinancePagedList, useFinanceExport, useOpenFinanceWeb } from "../components/FinancePagedList";
import { FinanceNoProperty } from "./FinanceNoProperty";

export function DepositLedgerScreen({ studentId }: { studentId: string | null }) {
  const { scope, permissions: p } = useFinance();
  if (!scope.propertyId) return <FinanceNoProperty />;
  if (!p.canViewPayments) return <LedgerNoAccess />;
  return studentId ? (
    <Ledger key={`${scope.propertyId}:${studentId}`} propertyId={scope.propertyId} studentId={studentId} />
  ) : (
    <Picker key={scope.propertyId} />
  );
}

function LedgerNoAccess() {
  const { t } = useTranslation();
  return (
    <Screen bottomInset="tabs">
      <EmptyState icon={PiggyBank} title={t("finance.ledger.noAccess")} description={t("finance.ledger.noAccessBody")} />
    </Screen>
  );
}

// ─── Resident picker ─────────────────────────────────────────────────────────

function Picker() {
  const { t } = useTranslation();
  const { scope, nav, web } = useFinance();
  const openWeb = useOpenFinanceWeb();
  const [search, setSearch] = useState("");
  const q = cleanSearch(useDebouncedValue(search, 300));
  const listQ = useLedgerStudents(scope, q);

  return (
    <FinancePagedList<LedgerStudent>
      query={listQ}
      keyOf={(s) => s.id}
      renderRow={(s) => (
        <ListRow
          title={s.full_name}
          subtitle={[s.admission_number, s.room ? t("fees.detail.room", { room: s.room }) : null].filter(Boolean).join(" · ") || undefined}
          leading={<Avatar name={s.full_name} size="md" />}
          hasChevron
          onPress={() => nav.toDepositLedger({ studentId: s.id })}
          accessibilityHint={t("finance.ledger.pickHint")}
        />
      )}
      toolbar={
        <FinanceListToolbar
          search={search}
          onSearchChange={setSearch}
          placeholder={t("finance.ledger.searchPlaceholder")}
          searchLabel={t("finance.ledger.searchLabel")}
          filterCount={null}
        />
      }
      header={
        <Text variant="subhead" color="muted" className="px-5">
          {t("finance.ledger.pickIntro")}
        </Text>
      }
      countLabel={(n) => t("finance.ledger.residents", { count: n })}
      hasFilter={q.length > 0}
      onClearFilters={() => setSearch("")}
      emptyIcon={PiggyBank}
      emptyTitle={t("finance.ledger.noResidents")}
      emptyBody={t("finance.ledger.noResidentsBody")}
      onOpenWeb={() => openWeb(web.depositLedger)}
    />
  );
}

// ─── One resident's ledger ───────────────────────────────────────────────────

function Ledger({ propertyId, studentId }: { propertyId: string; studentId: string }) {
  const { t } = useTranslation();
  const { scope, permissions: p, nav, web } = useFinance();
  const day = useStaffToday(propertyId);
  const dates = useFeeDates(day.tz);
  const fmt = dates.fmt;
  const exporter = useFinanceExport();
  const openWeb = useOpenFinanceWeb();
  const validId = isUuid(studentId) ? studentId : null;
  const studentQ = useLedgerStudent(scope, validId);
  const student = studentQ.data ?? null;
  const ledgerQ = useDepositLedger(scope, student?.id ?? null, student?.allocationId ?? null);
  const refundQ = useProvisionalRefund(scope, student?.allocationId ?? null);
  const [filter, setFilter] = useState<LedgerFilter>("ALL");
  const [isPullRefreshing, setPullRefreshing] = useState(false);

  const entries = ledgerQ.data;
  const rows = useMemo(() => ledgerWithBalance(entries ?? []), [entries]);
  const summary = useMemo(() => summariseLedger(entries ?? []), [entries]);
  const visible = filter === "ALL" ? rows : rows.filter((r) => ledgerCategory(r.entry_type) === filter);

  const onRefresh = () => {
    setPullRefreshing(true);
    void Promise.allSettled([studentQ.refetch(), ledgerQ.refetch(), refundQ.refetch()]).finally(() => setPullRefreshing(false));
  };

  let body: ReactNode;
  if (!validId || (studentQ.isSuccess && !student)) {
    body = (
      <Card>
        <EmptyState
          icon={SearchX}
          title={t("finance.ledger.notFoundTitle")}
          description={t("finance.ledger.notFoundBody")}
          action={{ label: t("finance.ledger.pickOther"), onPress: () => nav.toDepositLedger() }}
          isCompact
        />
      </Card>
    );
  } else if (studentQ.isError && !student) {
    body = (
      <Card padded={false}>
        <FinanceErrorState error={studentQ.error} onRetry={() => void studentQ.refetch()} onOpenWeb={() => openWeb(web.depositLedger)} />
      </Card>
    );
  } else if (!student) {
    body = (
      <View className="gap-4" accessible accessibilityLabel={t("common.loading")}>
        <SkeletonCard lines={4} />
        <SkeletonCard lines={5} />
      </View>
    );
  } else {
    const openStudent = nav.toStudent;
    body = (
      <>
        <Reveal index={0}>
          <Card className="gap-4 p-5">
            <View className="flex-row items-center gap-3">
              <Avatar name={student.full_name} size="lg" />
              <View className="min-w-0 flex-1">
                <Text variant="headline" accessibilityRole="header" numberOfLines={1}>
                  {student.full_name}
                </Text>
                <Text variant="subhead" color="muted" numberOfLines={1}>
                  {[student.admission_number, student.room ? t("fees.detail.room", { room: student.room }) : t("finance.ledger.noRoom")]
                    .filter(Boolean)
                    .join(" · ")}
                </Text>
              </View>
            </View>
            {entries ? (
              <View>
                <KeyValueRow valueAlign="right" density="compact" label={t("finance.ledger.balance")} value={fmt.money(summary.balancePaise)} isStrong />
                <KeyValueRow valueAlign="right" density="compact" label={t("finance.ledger.deductions")} value={fmt.money(summary.deductionsPaise)} hasDivider />
                <KeyValueRow valueAlign="right" density="compact" label={t("finance.ledger.refunded")} value={fmt.money(summary.refundedPaise)} hasDivider />
                {student.allocationId ? (
                  <KeyValueRow
                    valueAlign="right"
                    density="compact"
                    label={t("finance.ledger.provisional")}
                    value={refundQ.data !== undefined ? fmt.money(refundQ.data) : refundQ.isError ? "—" : "…"}
                    hasDivider
                  />
                ) : null}
              </View>
            ) : null}
            {student.allocationId ? (
              <Text variant="footnote" color="muted">
                {t("finance.ledger.provisionalNote")}
              </Text>
            ) : null}
            {openStudent ? (
              <Button
                label={t("finance.openStudent")}
                icon={UserRound}
                variant="secondary"
                isFullWidth
                onPress={() => openStudent({ id: student.id, name: student.full_name })}
              />
            ) : null}
          </Card>
        </Reveal>

        <Reveal index={1}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2 px-1"
            accessibilityRole="radiogroup"
            accessibilityLabel={t("finance.ledger.filterLabel")}
          >
            {LEDGER_FILTERS.map((f) => (
              <ChoiceChip
                key={f}
                label={t("finance.ledger.filterCount", { label: t(`finance.ledger.filters.${f}`), count: summary.counts[f] })}
                isSelected={filter === f}
                onPress={() => setFilter(f)}
              />
            ))}
          </ScrollView>
        </Reveal>

        <Reveal index={2}>
          <Card padded={false}>
            {ledgerQ.isPending && ledgerQ.fetchStatus !== "idle" ? (
              <SkeletonCard lines={4} />
            ) : ledgerQ.isError ? (
              <FinanceErrorState error={ledgerQ.error} onRetry={() => void ledgerQ.refetch()} onOpenWeb={() => openWeb(web.depositLedger)} />
            ) : visible.length === 0 ? (
              <EmptyState
                icon={PiggyBank}
                title={filter === "ALL" ? t("finance.ledger.empty") : t("finance.noMatch")}
                description={filter === "ALL" ? t("finance.ledger.emptyBody") : undefined}
                isCompact
              />
            ) : (
              visible.map((e, i) => {
                const v = ledgerVisual(e.entry_type, e.direction);
                const isCredit = e.direction === "CREDIT";
                const amount = `${isCredit ? "+" : "−"} ${fmt.money(e.amount_paise)}`;
                const typeLabel = t(`finance.ledger.types.${ledgerTypeKey(e.entry_type)}`);
                const stateLabel = t(`finance.ledger.state.${v.state}`);
                return (
                  <View key={e.id}>
                    {i > 0 ? <ListSeparator isInset /> : null}
                    <ListRow
                      title={e.description?.trim() || typeLabel}
                      subtitle={[typeLabel, fmt.dateTime(e.created_at)].join(" · ")}
                      meta={t("finance.ledger.balanceAfter", { amount: fmt.money(e.balance_paise) })}
                      leading={<IconWell icon={v.icon} tone={v.tone} size={40} shape="circle" />}
                      trailing={
                        <View className="items-end gap-1">
                          <Text variant="headline" style={TABULAR} className={isCredit ? "text-tone-success" : undefined}>
                            {amount}
                          </Text>
                          <TonePill tone={v.stateTone} icon={v.stateIcon} label={stateLabel} size="sm" />
                        </View>
                      }
                      trailingAccessibilityLabel={`${isCredit ? t("finance.ledger.creditA11y", { amount: fmt.money(e.amount_paise) }) : t("finance.ledger.debitA11y", { amount: fmt.money(e.amount_paise) })}, ${stateLabel}`}
                    />
                  </View>
                );
              })
            )}
          </Card>
        </Reveal>

        {p.canExportSummaries ? (
          <Button
            label={t("finance.export.ledger")}
            icon={Download}
            variant="secondary"
            isFullWidth
            isLoading={exporter.isExporting}
            isDisabled={!entries || visible.length === 0}
            accessibilityHint={t("finance.export.hint")}
            onPress={() =>
              void exporter.run(() => exportLedgerCsv({ rows: visible, studentName: student.full_name, fmt, today: day.today, t }))
            }
          />
        ) : null}

        <Text variant="caption1" color="muted" className="px-1">
          {t("finance.ledger.footnote")}
        </Text>
      </>
    );
  }

  return (
    <Screen bottomInset="tabs" refreshing={isPullRefreshing} onRefresh={onRefresh} contentClassName="gap-4">
      {body}
    </Screen>
  );
}
