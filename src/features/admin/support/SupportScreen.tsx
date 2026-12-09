/**
 * Support (web /admin/support, V3 tier B): the Hostel Admin's tickets to the
 * Hostylia team, phone layout.
 *
 * - Status KPIs (Open · In progress · Waiting for you · Resolved), head
 *   counts; a tap filters the list to that status (again = clear).
 * - "Support needs your reply" banner while any ticket is WAITING_FOR_ADMIN.
 * - New ticket (sheet), then the new ticket opens.
 * - Search by subject, a filter sheet (status, priority, sort: newest,
 *   oldest, recently updated, urgent first), paged in the database
 *   (range + exact count, FlashList), pull to refresh, refresh on focus.
 * - Tap a ticket → the conversation (`/admin/operations/support-ticket?id=`).
 *
 * Tickets are tenant-level (not per property), so a property switch keeps
 * the same list.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useFocusEffect, useRouter } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { CircleCheck, CircleDot, Hourglass, LifeBuoy, Loader, Plus, type LucideIcon } from "lucide-react-native";
import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Banner, Button, StatTile, useNotify } from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { FinanceFilterSheet, FinanceListToolbar, type FilterGroup } from "@/features/finance/components/FinanceBits";
import { FinancePagedList } from "@/features/finance/components/FinancePagedList";
import { invalidateStaffDomains } from "@/features/staff/keys";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useFormatters } from "@/lib/format";
import { adminStack } from "@/lib/routes";
import { WEB_APP_ORIGIN } from "@/lib/web-app";
import type { SupportTicketStatus } from "@/schemas/support-ticket";
import type { StatusTone } from "@/theme/status";

import { NewTicketSheet } from "./components/NewTicketSheet";
import { SupportTicketListRow } from "./components/SupportBits";
import {
  DEFAULT_SUPPORT_FILTERS,
  SUPPORT_PRIORITIES,
  SUPPORT_SORTS,
  SUPPORT_STATUSES,
  supportFilterCount,
  supportPriorityVisual,
  supportStatusVisual,
  type SupportCounts,
  type SupportFilters,
  type SupportSort,
} from "./model";
import { useSupportTicketCounts, useSupportTickets } from "./queries";

export const ADMIN_WEB_SUPPORT_URL = `${WEB_APP_ORIGIN}/admin/support`;

type KpiDef = { status: SupportTicketStatus; key: keyof SupportCounts; icon: LucideIcon; tone: StatusTone };

const KPIS: readonly KpiDef[] = [
  { status: "OPEN", key: "open", icon: CircleDot, tone: "warning" },
  { status: "IN_PROGRESS", key: "inProgress", icon: Loader, tone: "info" },
  { status: "WAITING_FOR_ADMIN", key: "waitingForYou", icon: Hourglass, tone: "danger" },
  { status: "RESOLVED", key: "resolved", icon: CircleCheck, tone: "success" },
];

export function SupportScreen({ tenantId }: { tenantId: string | null }) {
  const { t } = useTranslation();
  const router = useRouter();
  const notify = useNotify();
  const qc = useQueryClient();
  const { userId } = useWorkspace();
  const fmt = useFormatters();

  const [search, setSearch] = useState("");
  const q = useDebouncedValue(search, 300);
  const [status, setStatus] = useState<SupportFilters["status"]>("ALL");
  const [priority, setPriority] = useState<SupportFilters["priority"]>("ALL");
  const [sort, setSort] = useState<SupportSort>("newest");
  const [isFiltersOpen, setFiltersOpen] = useState(false);
  const [isNewOpen, setNewOpen] = useState(false);
  const filters: SupportFilters = { q, status, priority, sort };

  const listQ = useSupportTickets(tenantId, filters);
  const countsQ = useSupportTicketCounts(tenantId);
  const counts = countsQ.data;

  const listRef = useRef(listQ);
  listRef.current = listQ;
  const countsRef = useRef(countsQ);
  countsRef.current = countsQ;
  useFocusEffect(
    useCallback(() => {
      if (listRef.current.isStale) void listRef.current.refetch();
      if (countsRef.current.isStale) void countsRef.current.refetch();
    }, []),
  );

  const openTicket = (id: string) => router.push({ pathname: adminStack.supportTicket, params: { id } });
  const openWeb = () => {
    void WebBrowser.openBrowserAsync(ADMIN_WEB_SUPPORT_URL)
      .catch(() => notify.error(t("finance.webFailed")))
      .finally(() => void invalidateStaffDomains(qc, ["support"]));
  };

  const statusLabel = (s: SupportTicketStatus) => t(`support.status.${s}`);
  const groups: Array<FilterGroup<string>> = [
    {
      key: "status",
      label: t("support.filters.status"),
      value: status,
      options: [
        { value: "ALL", label: t("support.filters.allStatuses") },
        ...SUPPORT_STATUSES.map((s) => ({ value: s, label: statusLabel(s), icon: supportStatusVisual(s).icon })),
      ],
      onChange: (v) => setStatus(v === "ALL" ? "ALL" : (SUPPORT_STATUSES.find((s) => s === v) ?? "ALL")),
    },
    {
      key: "priority",
      label: t("support.filters.priority"),
      value: priority,
      options: [
        { value: "ALL", label: t("support.filters.allPriorities") },
        ...SUPPORT_PRIORITIES.map((p) => ({ value: p, label: t(`support.priority.${p}`), icon: supportPriorityVisual(p).icon })),
      ],
      onChange: (v) => setPriority(v === "ALL" ? "ALL" : (SUPPORT_PRIORITIES.find((p) => p === v) ?? "ALL")),
    },
    {
      key: "sort",
      label: t("support.filters.sort"),
      value: sort,
      options: SUPPORT_SORTS.map((s) => ({ value: s, label: t(`support.sort.${s}`) })),
      onChange: (v) => setSort(SUPPORT_SORTS.find((s) => s === v) ?? "newest"),
    },
  ];

  const waiting = counts?.waitingForYou ?? 0;
  const header = (
    <View className="gap-3">
      <View className="flex-row flex-wrap" style={{ marginHorizontal: -6 }}>
        {KPIS.map((k) => {
          const isActive = status === k.status;
          const value = countsQ.isError ? "—" : counts ? fmt.count(counts[k.key]) : null;
          return (
            <View key={k.key} className="w-1/2" style={{ padding: 6 }}>
              <StatTile
                icon={k.icon}
                tone={isActive ? "brand" : k.tone}
                label={statusLabel(k.status)}
                value={value}
                isLoading={countsQ.isLoading}
                caption={countsQ.isError ? t("support.kpi.retry") : t(`support.kpi.${k.key}Sub`)}
                onPress={
                  countsQ.isError
                    ? () => void countsQ.refetch()
                    : () => setStatus((cur) => (cur === k.status ? "ALL" : k.status))
                }
                accessibilityHint={
                  countsQ.isError ? t("support.kpi.retryHint") : isActive ? t("support.kpi.clearHint") : t("support.kpi.filterHint")
                }
              />
            </View>
          );
        })}
      </View>
      {waiting > 0 && status !== "WAITING_FOR_ADMIN" ? (
        <Banner
          tone="danger"
          icon={Hourglass}
          title={t("support.waitingBanner", { count: waiting })}
          description={t("support.waitingBannerBody")}
          action={{ label: t("support.waitingShow"), onPress: () => setStatus("WAITING_FOR_ADMIN") }}
        />
      ) : null}
      <Button label={t("support.newTicket")} icon={Plus} isFullWidth isDisabled={!tenantId} onPress={() => setNewOpen(true)} />
    </View>
  );

  return (
    <>
      <FinancePagedList
        query={listQ}
        keyOf={(r) => r.id}
        renderRow={(r) => <SupportTicketListRow row={r} fmt={fmt} onPress={() => openTicket(r.id)} />}
        toolbar={
          <FinanceListToolbar
            search={search}
            onSearchChange={setSearch}
            placeholder={t("support.list.search")}
            searchLabel={t("support.list.searchLabel")}
            filterCount={supportFilterCount(filters)}
            onOpenFilters={() => setFiltersOpen(true)}
          />
        }
        header={header}
        countLabel={(n) => t("support.list.count", { count: n, value: fmt.count(n) })}
        hasFilter={q.trim().length > 0 || status !== "ALL" || priority !== "ALL"}
        onClearFilters={() => {
          setSearch("");
          setStatus(DEFAULT_SUPPORT_FILTERS.status);
          setPriority(DEFAULT_SUPPORT_FILTERS.priority);
        }}
        emptyIcon={LifeBuoy}
        emptyTitle={t("support.list.empty")}
        emptyBody={t("support.list.emptyBody")}
        onOpenWeb={openWeb}
        onRefreshExtra={() => countsQ.refetch()}
      />
      <FinanceFilterSheet
        isOpen={isFiltersOpen}
        onOpenChange={setFiltersOpen}
        title={t("support.filters.title")}
        groups={groups}
        onReset={() => {
          setStatus(DEFAULT_SUPPORT_FILTERS.status);
          setPriority(DEFAULT_SUPPORT_FILTERS.priority);
          setSort(DEFAULT_SUPPORT_FILTERS.sort);
        }}
        resultsLabel={t("support.filters.show")}
      />
      <NewTicketSheet isOpen={isNewOpen} onOpenChange={setNewOpen} tenantId={tenantId} userId={userId} onCreated={openTicket} />
    </>
  );
}
