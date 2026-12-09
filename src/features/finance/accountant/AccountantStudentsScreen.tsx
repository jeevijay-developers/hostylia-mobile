/**
 * Accountant Students tab (`/accountant/students`, web /accountant/students
 * in its finance reading; V2-PLAN §7 Phase 4 item 7, read-only portal).
 *
 * The assigned property's students, name A–Z, searched (name or admission
 * number) and filtered in the database and paged as the list scrolls:
 * All · Owes dues · Active · On notice · Moved out (URL state `?filter=`),
 * each chip with its head count. A row shows who (name, admission number),
 * where (room / bed when readable), the fee plan, the status and what is
 * still owed (colour + icon + text). Tapping opens the finance-only student
 * view. S3: see students.ts for exactly what is read.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { CircleAlert, CircleCheck, CircleDashed, Users } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View } from "react-native";

import { Avatar, ChoiceChip, ListRow, TonePill } from "@/design";
import { useFeeDates } from "@/features/fees/components";
import { useStaffRealtime } from "@/features/staff/shared/live";
import { studentStatusLabel, studentStatusVisual } from "@/features/staff/students/model";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import type { Formatters } from "@/lib/format";

import { FinanceListToolbar } from "../components/FinanceBits";
import { FinancePagedList, useOpenFinanceWeb } from "../components/FinancePagedList";
import { useFinance } from "../context";
import { FinanceNoProperty } from "../screens/FinanceNoProperty";
import { ACCOUNTANT_FINANCE_WEB } from "./AccountantFinanceProvider";
import {
  ACCOUNTANT_STUDENT_FILTER_ICON,
  ACCOUNTANT_STUDENT_FILTERS,
  parseAccountantStudentFilter,
  useAccountantStudentCounts,
  useAccountantStudents,
  type AccountantStudentFilter,
  type AccountantStudentRow,
} from "./students";

export function AccountantStudentsScreen() {
  const { scope } = useFinance();
  if (!scope.propertyId) return <FinanceNoProperty />;
  return <Students key={scope.propertyId} propertyId={scope.propertyId} />;
}

function StudentFinanceRow({
  row,
  fmt,
  onPress,
}: {
  row: AccountantStudentRow;
  fmt: Formatters;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const visual = studentStatusVisual(row.status);
  const statusLabel = studentStatusLabel(t, row.status);
  const place = row.stay
    ? [
        row.stay.room ? t("staffStudents.stay.room", { n: row.stay.room }) : null,
        row.stay.bed ? t("staffStudents.stay.bed", { code: row.stay.bed }) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";
  const due = row.dues?.kind === "DUE" ? row.dues.paise : 0;
  const duesLabel =
    row.dues === null
      ? null
      : due > 0
        ? t("accountantStudents.list.owes", { amount: fmt.money(due) })
        : row.dues.kind === "NOT_BILLED"
          ? t("accountantStudents.list.notBilled")
          : t("accountantStudents.list.paidUp");
  return (
    <ListRow
      title={row.fullName}
      subtitle={[row.admissionNumber, place].filter(Boolean).join(" · ")}
      meta={row.feePlanName ?? undefined}
      leading={<Avatar name={row.fullName} size="md" isDecorative />}
      trailing={
        <View className="items-end gap-1">
          <TonePill tone={visual.tone} icon={visual.icon} label={statusLabel} size="sm" />
          {duesLabel ? (
            // Status = colour + icon: owes / not billed / paid up each have their own icon.
            <TonePill
              tone={due > 0 ? "danger" : row.dues?.kind === "NOT_BILLED" ? "neutral" : "success"}
              icon={due > 0 ? CircleAlert : row.dues?.kind === "NOT_BILLED" ? CircleDashed : CircleCheck}
              label={duesLabel}
              size="sm"
            />
          ) : null}
        </View>
      }
      trailingAccessibilityLabel={[statusLabel, duesLabel].filter(Boolean).join(", ")}
      onPress={onPress}
      accessibilityHint={t("accountantStudents.list.rowHint")}
    />
  );
}

function Students({ propertyId }: { propertyId: string }) {
  const { t } = useTranslation();
  const router = useRouter();
  const { scope, permissions: p, nav } = useFinance();
  const openWeb = useOpenFinanceWeb();
  const params = useLocalSearchParams<{ filter?: string | string[] }>();
  const requested = parseAccountantStudentFilter(params.filter);
  // "Owes dues" needs invoices_view (the inner join reads invoices under RLS).
  const filter: AccountantStudentFilter = requested === "DUES" && !p.canViewInvoices ? "ALL" : requested;
  const dates = useFeeDates(null);
  useStaffRealtime(propertyId);

  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search.trim(), 300);
  const listQ = useAccountantStudents(scope, {
    q,
    filter,
    withDues: p.canViewInvoices,
    withFeePlans: p.canViewFeePlans,
  });
  const countsQ = useAccountantStudentCounts(scope, p.canViewInvoices);
  const filters = ACCOUNTANT_STUDENT_FILTERS.filter((f) => f !== "DUES" || p.canViewInvoices);

  const toolbar = (
    <View className="gap-3">
      <FinanceListToolbar
        search={search}
        onSearchChange={setSearch}
        placeholder={t("accountantStudents.list.searchPlaceholder")}
        searchLabel={t("accountantStudents.list.searchLabel")}
        filterCount={null}
      />
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerClassName="gap-2 px-4"
        accessibilityRole="radiogroup"
        accessibilityLabel={t("accountantStudents.list.filterLabel")}
      >
        {filters.map((f) => {
          const label = t(`accountantStudents.filters.${f}`);
          const n = countsQ.data?.[f] ?? null;
          return (
            <ChoiceChip
              key={f}
              label={n === null ? label : t("staffStudents.views.withCount", { label, count: n })}
              icon={ACCOUNTANT_STUDENT_FILTER_ICON[f]}
              isSelected={filter === f}
              onPress={() => router.setParams({ filter: f === "ALL" ? undefined : f })}
            />
          );
        })}
      </ScrollView>
    </View>
  );

  return (
    <FinancePagedList
      query={listQ}
      keyOf={(r) => r.id}
      renderRow={(row) => (
        <StudentFinanceRow
          row={row}
          fmt={dates.fmt}
          onPress={() => nav.toStudent?.({ id: row.id, name: row.fullName })}
        />
      )}
      toolbar={toolbar}
      countLabel={(n) => t("accountantStudents.list.count", { count: n })}
      hasFilter={q.length > 0 || filter !== "ALL"}
      onClearFilters={() => {
        setSearch("");
        router.setParams({ filter: undefined });
      }}
      emptyIcon={Users}
      emptyTitle={t("accountantStudents.list.empty")}
      emptyBody={t("accountantStudents.list.emptyBody")}
      onOpenWeb={() => openWeb(ACCOUNTANT_FINANCE_WEB.students)}
      onRefreshExtra={() => countsQ.refetch()}
    />
  );
}
