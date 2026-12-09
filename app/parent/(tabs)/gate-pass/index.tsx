/**
 * Parent Gate Pass tab (Phase 5 step 4; web /parent/gate-pass =
 * ParentGatePassScreen + ParentGateActivityTimeline), for the SELECTED
 * linked child only.
 *
 * Read-only by design (plan V2): parent approval was removed on web
 * (2026-11-27), the DB rewrites PENDING_PARENT to PENDING_WARDEN
 * (`fn_gate_passes_no_parent_approval`) and parents have only
 * `gp_parent_read` (link + `can_view_gate_events`). So: no approve, reject,
 * cancel or QR here.
 *
 * - Child strip (whose passes these are, Switch).
 * - Hero: out right now (expected back, overdue in danger), approved and
 *   about to be used, waiting for the warden, or nothing in use; the
 *   "requests go straight to the warden" note (web wardenNote).
 * - Groups: Active (out / approved), Waiting for the warden, History (5,
 *   then Show all; web COLLAPSED_ROWS). Rows open the pass detail.
 * - Gate activity: the latest 30 scans by hostel day (web: 8 collapsed).
 * - Live: one realtime channel on this child's `gate_passes` +
 *   `gate_events`; pull to refresh. Times on the hostel's clock.
 * - `?passId=` (older notification links) opens that pass once.
 */
import { useQueryClient } from "@tanstack/react-query";
import { useLocalSearchParams, useRouter } from "expo-router";
import { CircleAlert, Ticket } from "lucide-react-native";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Button,
  Card,
  EmptyState,
  ListSeparator,
  Reveal,
  Screen,
  SectionHeader,
  SkeletonListRow,
  Text,
} from "@/design";
import { MY_PASSES_LIMIT, type StudentPass } from "@/features/gate-pass/model";
import { useMyGatePasses } from "@/features/gate-pass/queries";
import { ChildContextBar } from "@/features/parent/ChildContextBar";
import { firstNameOf } from "@/features/parent/format";
import { groupParentPasses, HISTORY_COLLAPSED } from "@/features/parent/gate-pass";
import { ParentPassHero, ParentPassRow } from "@/features/parent/gate-pass-cards";
import { GateActivitySection } from "@/features/parent/GateActivitySection";
import { isGateEventsQueryKey } from "@/features/parent/keys";
import { ParentScopeGate } from "@/features/parent/ParentScopeGate";
import { useChildGateRealtime } from "@/features/parent/queries";
import type { ParentScope } from "@/features/parent/scope";
import { useNow } from "@/hooks/use-now";
import { useFormatters, type Formatters } from "@/lib/format";
import type { ParentChild } from "@/lib/parent";
import { usePropertyToday } from "@/lib/property-time";
import { parentStack } from "@/lib/routes";

/** Gate activity rows before "Show all" (web ParentGateActivityTimeline). */
const ACTIVITY_COLLAPSED = 8;

function PassGroup({
  title,
  subtitle,
  passes,
  fmt,
  onOpen,
}: {
  title: string;
  subtitle?: string;
  passes: readonly StudentPass[];
  fmt: Formatters;
  onOpen: (passId: string) => void;
}) {
  return (
    <View className="gap-3">
      <SectionHeader title={title} subtitle={subtitle} />
      <Card padded={false}>
        {passes.map((pass, index) => (
          <View key={pass.id}>
            {index > 0 ? <ListSeparator isInset /> : null}
            <ParentPassRow pass={pass} fmt={fmt} onPress={() => onOpen(pass.id)} />
          </View>
        ))}
      </Card>
    </View>
  );
}

function ParentGatePass({ child, scope }: { child: ParentChild; scope: ParentScope }) {
  const { t } = useTranslation();
  const router = useRouter();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ passId?: string }>();
  const studentId = child.student_id;
  const firstName = firstNameOf(child.student_name) || child.student_name;
  const { tz, today } = usePropertyToday(child.property_id);
  const fmt = useFormatters(tz);
  const now = useNow(30_000);

  const passes = useMyGatePasses(studentId);
  useChildGateRealtime(studentId);
  const rows = useMemo(() => passes.data ?? [], [passes.data]);
  const grouped = useMemo(() => groupParentPasses(rows), [rows]);
  const passNumbers = useMemo(
    () => new Map(rows.filter((p) => !!p.pass_number).map((p) => [p.id, p.pass_number] as const)),
    [rows],
  );
  const [isHistoryOpen, setHistoryOpen] = useState(false);

  const active = grouped.active.find((p) => p.status === "ACTIVE") ?? null;
  const approved = grouped.active.find((p) => p.status === "APPROVED") ?? null;
  const history = isHistoryOpen ? grouped.history : grouped.history.slice(0, HISTORY_COLLAPSED);

  const openPass = (id: string) => router.push({ pathname: parentStack.gatePassDetail, params: { id } });

  // Older notification links land on the tab with `?passId=`: open it once.
  const appliedPass = useRef<string | null>(null);
  useEffect(() => {
    const id = typeof params.passId === "string" ? params.passId : null;
    if (!id || appliedPass.current === id) return;
    appliedPass.current = id;
    router.setParams({ passId: undefined });
    router.push({ pathname: parentStack.gatePassDetail, params: { id } });
  }, [params.passId, router]);

  const refreshing = scope.isRefetching || passes.isRefetching;
  const onRefresh = () => {
    scope.refetch();
    void passes.refetch();
    void qc.invalidateQueries({
      predicate: (q) => isGateEventsQueryKey(q.queryKey) && q.queryKey[1] === studentId,
    });
  };

  return (
    <Screen refreshing={refreshing} onRefresh={onRefresh}>
      <Reveal index={0}>
        <ChildContextBar child={child} scope={scope} />
      </Reveal>

      <Reveal index={1}>
        {passes.isError && passes.data === undefined ? (
          <Card>
            <EmptyState
              icon={CircleAlert}
              tone="danger"
              title={t("parentGatePass.list.errorTitle")}
              description={t("parentGatePass.list.errorBody")}
              action={{ label: t("common.retry"), onPress: () => void passes.refetch() }}
              isCompact
            />
          </Card>
        ) : (
          <ParentPassHero
            firstName={firstName}
            active={active}
            approved={approved}
            pendingCount={grouped.pending.length}
            isLoading={passes.isLoading}
            now={now}
            fmt={fmt}
            onOpen={openPass}
          />
        )}
      </Reveal>

      {passes.isLoading ? (
        <Card padded={false} accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
          <SkeletonListRow />
          <ListSeparator isInset />
          <SkeletonListRow />
          <ListSeparator isInset />
          <SkeletonListRow />
        </Card>
      ) : null}

      {passes.isSuccess && rows.length === 0 ? (
        <Reveal index={2}>
          <Card>
            <EmptyState
              icon={Ticket}
              tone="brand"
              title={t("parentGatePass.list.emptyTitle")}
              description={t("parentGatePass.list.emptyBody", { name: firstName })}
              isCompact
            />
          </Card>
        </Reveal>
      ) : null}

      {grouped.active.length > 0 ? (
        <Reveal index={2}>
          <PassGroup
            title={t("parentGatePass.list.active")}
            subtitle={t("parentGatePass.list.activeSub")}
            passes={grouped.active}
            fmt={fmt}
            onOpen={openPass}
          />
        </Reveal>
      ) : null}

      {grouped.pending.length > 0 ? (
        <Reveal index={3}>
          <PassGroup
            title={t("parentGatePass.list.pending")}
            subtitle={t("parentGatePass.list.pendingSub")}
            passes={grouped.pending}
            fmt={fmt}
            onOpen={openPass}
          />
        </Reveal>
      ) : null}

      {grouped.history.length > 0 ? (
        <Reveal index={4}>
          <View className="gap-3">
            <PassGroup title={t("parentGatePass.list.history")} passes={history} fmt={fmt} onOpen={openPass} />
            {grouped.history.length > HISTORY_COLLAPSED ? (
              <Button
                label={
                  isHistoryOpen
                    ? t("parentGatePass.list.showLess")
                    : t("parentGatePass.list.showAll", { count: grouped.history.length })
                }
                variant="ghost"
                size="md"
                isFullWidth
                haptic="selection"
                onPress={() => setHistoryOpen((v) => !v)}
              />
            ) : null}
            {isHistoryOpen && rows.length >= MY_PASSES_LIMIT ? (
              <Text variant="footnote" color="muted" className="text-center">
                {t("parentGatePass.list.limitNote", { count: MY_PASSES_LIMIT })}
              </Text>
            ) : null}
          </View>
        </Reveal>
      ) : null}

      <Reveal index={5}>
        <GateActivitySection
          tenantId={child.tenant_id}
          studentId={studentId}
          firstName={firstName}
          timeZone={tz}
          todayKey={today}
          collapsedCount={ACTIVITY_COLLAPSED}
          passNumbers={passNumbers}
          onOpenPass={openPass}
        />
      </Reveal>
    </Screen>
  );
}

export default function ParentGatePassScreen() {
  return (
    <ParentScopeGate requireFlag="can_view_gate_events">
      {(child, scope) => <ParentGatePass key={child.student_id} child={child} scope={scope} />}
    </ParentScopeGate>
  );
}
