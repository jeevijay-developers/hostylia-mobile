/**
 * Student Gate Pass tab (Phase 2; web student.gate-pass.index.tsx +
 * StudentGatePassListScreen).
 *
 * - Request a pass (needs `gate_passes` edit, web canWrite) and the rules
 *   sheet; view-only students get a note instead of the action.
 * - Current pass card: the pass that matters now (out, approved, waiting)
 *   with times, overdue / leave-window alerts and, when the student can write
 *   and the pass is APPROVED / ACTIVE, the rotating QR. Taps through to the
 *   detail screen.
 * - "My requests": All · Pending · Approved · Rejected (web buckets), rows
 *   open the detail screen; the 20 most recent are loaded (web limit).
 * - Live: the tabs layout subscribes to `gate_passes` realtime; pull to
 *   refresh; skeleton, error + retry and empty states.
 * - `?new=1` (Home quick action) opens the request sheet once.
 * The screen never mounts before KYC is verified (StudentKycGate).
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { ChevronRight, CircleAlert, Eye, Info, Plus, Ticket } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Banner,
  Button,
  Card,
  EmptyState,
  IconWell,
  ListRow,
  ListSeparator,
  Reveal,
  Screen,
  SectionHeader,
  SegmentedControl,
  SkeletonCard,
  SkeletonListRow,
  Text,
} from "@/design";
import {
  GatePassRequestSheet,
  GatePassRulesSheet,
  PassAlerts,
  PassQrCard,
  PassStatusPill,
  PassTimes,
} from "@/features/gate-pass/components";
import {
  isScannablePass,
  matchesFilter,
  MY_PASSES_LIMIT,
  passVisual,
  pickHeadlinePass,
  type GatePassFilter,
  type StudentPass,
} from "@/features/gate-pass/model";
import { useMyGatePasses, usePropertyGateSettings } from "@/features/gate-pass/queries";
import { useStudentPermissions } from "@/features/permissions/student";
import { StudentKycGate } from "@/features/student/kyc/components";
import { useFormatters, type Formatters } from "@/lib/format";
import { DEFAULT_PROPERTY_TZ } from "@/lib/property-time";
import { studentStack } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";
import { useCSSColor } from "@/theme/use-theme-colors";

function CurrentPassCard({
  pass,
  studentId,
  canWrite,
  fmt,
  onOpen,
}: {
  pass: StudentPass;
  studentId: string;
  canWrite: boolean;
  fmt: Formatters;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const muted = useCSSColor("mutedForeground");
  return (
    <Card className="gap-4 p-5">
      <Card
        padded={false}
        className="border-0 bg-transparent"
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={`${t("gatePass.currentPass")}, ${pass.pass_number || t("gatePass.passFallback")}, ${t(passVisual(pass).labelKey)}`}
        accessibilityHint={t("gatePass.openDetailHint")}
      >
        <View className="flex-row items-start justify-between gap-3">
          <View className="min-w-0 flex-1 gap-1">
            <Text variant="caption1" color="muted" className="font-medium uppercase tracking-wide">
              {t("gatePass.currentPass")}
            </Text>
            <Text variant="title3" numberOfLines={1} style={{ fontVariant: ["tabular-nums"] }}>
              {pass.pass_number || t("gatePass.passFallback")}
            </Text>
            <Text variant="subhead" color="muted" numberOfLines={2}>
              {pass.destination ? `${pass.reason} · ${pass.destination}` : pass.reason}
            </Text>
          </View>
          <View className="items-end gap-2">
            <PassStatusPill pass={pass} size="md" />
            <ChevronRight size={18} color={muted} strokeWidth={2} />
          </View>
        </View>
      </Card>
      <PassTimes pass={pass} fmt={fmt} />
      <PassAlerts pass={pass} fmt={fmt} />
      {canWrite && isScannablePass(pass.status) ? (
        <PassQrCard pass={pass} studentId={studentId} fmt={fmt} />
      ) : null}
    </Card>
  );
}

function GatePassSkeleton() {
  const { t } = useTranslation();
  return (
    <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <SkeletonCard lines={5} className="min-h-64" />
      <View className="overflow-hidden rounded-card border border-border bg-card">
        <SkeletonListRow />
        <SkeletonListRow />
        <SkeletonListRow />
      </View>
    </View>
  );
}

function StudentGatePassScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ new?: string }>();
  const student = useStudentSelf();
  const s = student.data;
  const studentId = s?.id ?? null;
  const settings = usePropertyGateSettings(s?.property_id);
  const fmt = useFormatters(settings.data?.tz ?? DEFAULT_PROPERTY_TZ);
  const passes = useMyGatePasses(studentId);
  // Web student.gate-pass.index.tsx: requesting, the QR and cancel need the
  // `gate_passes` edit permission; RLS (can_student_edit_gate_passes) agrees.
  const permissions = useStudentPermissions();
  // Not before the bag loads: an absent key means "allowed", and the QR is a write.
  const canWrite = !permissions.isLoading && permissions.can("gate_passes", "edit");
  const canRequest = Boolean(s) && canWrite;
  const isDeciding = student.isLoading || permissions.isLoading;

  const [filter, setFilter] = useState<GatePassFilter>("all");
  const [isRequestOpen, setRequestOpen] = useState(false);
  const [isRulesOpen, setRulesOpen] = useState(false);

  // Home's "Request a pass" lands here with ?new=1. Once we know whether the
  // student may request, open the form (if so) and always clear the param.
  useEffect(() => {
    if (params.new !== "1" || isDeciding) return;
    if (canRequest) setRequestOpen(true);
    router.setParams({ new: undefined });
  }, [params.new, canRequest, isDeciding, router]);

  const rows = useMemo(() => passes.data ?? [], [passes.data]);
  const headline = pickHeadlinePass(rows);
  const filtered = useMemo(() => rows.filter((p) => matchesFilter(p.status, filter)), [rows, filter]);

  const openPass = (id: string) => router.push({ pathname: studentStack.gatePassDetail, params: { id } });

  const filterOptions = [
    { value: "all" as const, label: t("gatePass.list.all") },
    { value: "pending" as const, label: t("gatePass.list.pending") },
    { value: "approved" as const, label: t("gatePass.list.approved") },
    { value: "rejected" as const, label: t("gatePass.list.rejected") },
  ];

  if (student.isLoading) {
    return (
      <Screen>
        <GatePassSkeleton />
      </Screen>
    );
  }

  return (
    <>
      <Screen
        refreshing={passes.isRefetching}
        onRefresh={() => {
          void passes.refetch();
          void settings.refetch();
        }}
        contentClassName="gap-5"
      >
        <Reveal index={0}>
          <Text variant="subhead" color="muted" className="px-1">
            {t("gatePass.list.intro")}
          </Text>
        </Reveal>

        {!s ? (
          <EmptyState icon={CircleAlert} title={t("gatePass.noRecordTitle")} description={t("student.noStudentRecord")} />
        ) : (
          <>
            <Reveal index={1}>
              <View className="gap-3">
                <View className="flex-row gap-3">
                  {canRequest ? (
                    <View className="flex-1">
                      <Button
                        label={t("gatePass.requestCta")}
                        icon={Plus}
                        size="lg"
                        isFullWidth
                        haptic="impact"
                        onPress={() => setRequestOpen(true)}
                      />
                    </View>
                  ) : null}
                  <View className={canRequest ? undefined : "flex-1"}>
                    <Button
                      label={t("gatePass.rules.open")}
                      icon={Info}
                      size="lg"
                      variant="outline"
                      isFullWidth={!canRequest}
                      onPress={() => setRulesOpen(true)}
                    />
                  </View>
                </View>
                {!permissions.isLoading && !canWrite ? (
                  <Banner tone="neutral" icon={Eye} description={t("gatePass.list.viewOnly")} />
                ) : null}
              </View>
            </Reveal>

            {passes.isLoading ? <GatePassSkeleton /> : null}

            {passes.isError && !passes.data ? (
              <Card>
                <EmptyState
                  icon={CircleAlert}
                  tone="danger"
                  title={t("gatePass.loadErrorTitle")}
                  description={t("gatePass.list.loadErrorBody")}
                  action={{ label: t("common.retry"), onPress: () => void passes.refetch() }}
                  isCompact
                />
              </Card>
            ) : null}

            {headline && studentId ? (
              <Reveal index={2}>
                <CurrentPassCard
                  pass={headline}
                  studentId={studentId}
                  canWrite={canWrite}
                  fmt={fmt}
                  onOpen={() => openPass(headline.id)}
                />
              </Reveal>
            ) : null}

            {passes.isSuccess && rows.length === 0 ? (
              <Reveal index={2}>
                <Card>
                  <EmptyState
                    icon={Ticket}
                    tone="brand"
                    title={t("student.gatePassEmptyTitle")}
                    description={canRequest ? t("student.gatePassEmptyDesc") : t("gatePass.list.emptyViewOnly")}
                    action={canRequest ? { label: t("gatePass.requestCta"), onPress: () => setRequestOpen(true) } : undefined}
                    isCompact
                  />
                </Card>
              </Reveal>
            ) : null}

            {passes.isSuccess && rows.length > 0 ? (
              <Reveal index={3}>
                <View className="gap-3">
                  <SectionHeader title={t("gatePass.list.title")} />
                  <SegmentedControl
                    options={filterOptions}
                    value={filter}
                    onChange={setFilter}
                    accessibilityLabel={t("gatePass.list.filterLabel")}
                  />
                  {filtered.length === 0 ? (
                    <Card>
                      <EmptyState
                        icon={Ticket}
                        title={t("gatePass.list.noneForFilter")}
                        description={t("gatePass.list.noneForFilterBody")}
                        action={{ label: t("common.clearFilters"), onPress: () => setFilter("all") }}
                        isCompact
                      />
                    </Card>
                  ) : (
                    <Card padded={false}>
                      {filtered.map((pass, i) => {
                        const visual = passVisual(pass);
                        return (
                          <View key={pass.id}>
                            {i > 0 ? <ListSeparator /> : null}
                            <ListRow
                              leading={<IconWell icon={visual.icon} tone={visual.tone} size={40} />}
                              title={pass.pass_number || t("gatePass.passFallback")}
                              subtitle={pass.destination?.trim() || pass.reason}
                              meta={`${fmt.dateTime(pass.out_at)} – ${fmt.dateTime(pass.expected_in_at)}`}
                              trailing={<PassStatusPill pass={pass} />}
                              trailingAccessibilityLabel={t(visual.labelKey)}
                              onPress={() => openPass(pass.id)}
                              accessibilityHint={t("gatePass.openDetailHint")}
                            />
                          </View>
                        );
                      })}
                    </Card>
                  )}
                  {rows.length >= MY_PASSES_LIMIT ? (
                    <Text variant="footnote" color="muted" className="text-center">
                      {t("gatePass.list.limitNote", { count: MY_PASSES_LIMIT })}
                    </Text>
                  ) : null}
                </View>
              </Reveal>
            ) : null}
          </>
        )}
      </Screen>

      {s && canRequest ? (
        <GatePassRequestSheet
          isOpen={isRequestOpen}
          onOpenChange={setRequestOpen}
          student={{ id: s.id, tenant_id: s.tenant_id, property_id: s.property_id }}
          existing={rows}
          fmt={fmt}
        />
      ) : null}
      <GatePassRulesSheet isOpen={isRulesOpen} onOpenChange={setRulesOpen} propertyId={s?.property_id ?? null} />
    </>
  );
}

/** Web gates this route until KYC is verified (src/lib/kyc.ts): the screen never mounts. */
export default function StudentGatePassScreenRoute() {
  return (
    <StudentKycGate>
      <StudentGatePassScreen />
    </StudentKycGate>
  );
}
