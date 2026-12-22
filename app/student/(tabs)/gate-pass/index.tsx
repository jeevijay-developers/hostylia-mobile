/**
 * Student Gate Pass tab — Liquid Glass (2026-12; web student.gate-pass.index.tsx +
 * StudentGatePassListScreen).
 *
 * Over the ambient ground: the glass tab header (lockup, bell, avatar;
 * "Gate Pass", "Manage your outing passes"), then:
 * - Current pass card: the pass that matters now (out, approved, waiting)
 *   with its status chip, times, overdue / leave-window alerts and, when the
 *   student can write and the pass is APPROVED / ACTIVE, the rotating QR.
 *   Taps through to the detail screen.
 * - Request a pass (needs `gate_passes` edit, web canWrite) and the rules
 *   sheet; view-only students get a note instead of the action.
 * - "My requests": All · Pending · Approved · Rejected (web buckets), rows
 *   open the detail screen; the 20 most recent are loaded (web limit).
 * - Live: the tabs layout subscribes to `gate_passes` realtime; pull to
 *   refresh; skeleton, error + retry and empty states.
 * - `?new=1` (Home quick action) opens the request sheet once.
 * The screen never mounts before KYC is verified (StudentKycGate).
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { CircleAlert, Eye, Info, Plus, Ticket } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import {
  Banner,
  BannerImage,
  EmptyState,
  FrostCard,
  FrostPill,
  GlassSectionTitle,
  GlassScreen,
  GlowButton,
  Reveal,
  SegmentedControl,
} from "@/design";
import { GATE_PASS_BANNER } from "@/theme/banners";
import {
  CurrentPassCard,
  GatePassRequestSheet,
  GatePassRulesSheet,
  GatePassSkeleton,
  PassHistoryList,
} from "@/features/gate-pass/components";
import { matchesFilter, MY_PASSES_LIMIT, pickHeadlinePass, type GatePassFilter } from "@/features/gate-pass/model";
import { useMyGatePasses, usePropertyGateSettings } from "@/features/gate-pass/queries";
import { useStudentPermissions } from "@/features/permissions/student";
import { StudentKycGate } from "@/features/student/kyc/components";
import { StudentTabHeader } from "@/features/student/StudentTabHeader";
import { useFormatters } from "@/lib/format";
import { DEFAULT_PROPERTY_TZ } from "@/lib/property-time";
import { studentStack } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";
import { useGlassUi } from "@/theme/use-theme-colors";

function GatePassHeader() {
  const { t } = useTranslation();
  return <StudentTabHeader title={t("student.gatePassTitle")} subtitle={t("gatePass.list.subtitle")} />;
}

/**
 * "Request a pass" glow button + the frosted "Rules" capsule. View-only
 * students get the capsule alone, stretched across the row.
 */
function GatePassActions({ canRequest, onRequest, onRules }: { canRequest: boolean; onRequest: () => void; onRules: () => void }) {
  const { t } = useTranslation();
  const c = useGlassUi();
  return (
    <View style={styles.actions}>
      {canRequest ? (
        <GlowButton label={t("gatePass.requestCta")} icon={Plus} size="md" onPress={onRequest} style={styles.flex} />
      ) : null}
      <FrostPill onPress={onRules} accessibilityLabel={t("gatePass.rules.open")} style={[styles.rulesPill, !canRequest && styles.rulesPillWide]}>
        <Info size={18} color={c.pillInk} strokeWidth={2.2} />
        <Text style={[styles.rulesText, { color: c.pillInk }]} maxFontSizeMultiplier={1.3}>
          {t("gatePass.rules.open")}
        </Text>
      </FrostPill>
    </View>
  );
}

function StudentGatePassScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const c = useGlassUi();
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

  // One tree shape for loading and loaded, so the frame (ground, header)
  // never remounts when the student record resolves.
  return (
    <>
      <GlassScreen
        header={<GatePassHeader />}
        contentClassName="gap-5"
        refreshing={passes.isRefetching}
        onRefresh={
          student.isLoading
            ? undefined
            : () => {
                void passes.refetch();
                void settings.refetch();
              }
        }
      >
        {student.isLoading ? (
          <GatePassSkeleton />
        ) : !s ? (
          <FrostCard>
            <EmptyState icon={CircleAlert} title={t("gatePass.noRecordTitle")} description={t("student.noStudentRecord")} isCompact />
          </FrostCard>
        ) : (
          <>
            <Reveal index={0}>
              <BannerImage source={GATE_PASS_BANNER} />
            </Reveal>
            {passes.isLoading ? <GatePassSkeleton /> : null}

            {passes.isError && !passes.data ? (
              <FrostCard>
                <EmptyState
                  icon={CircleAlert}
                  tone="danger"
                  title={t("gatePass.loadErrorTitle")}
                  description={t("gatePass.list.loadErrorBody")}
                  action={{ label: t("common.retry"), onPress: () => void passes.refetch() }}
                  isCompact
                />
              </FrostCard>
            ) : null}

            {headline && studentId ? (
              <Reveal index={1}>
                <CurrentPassCard
                  pass={headline}
                  studentId={studentId}
                  canWrite={canWrite}
                  fmt={fmt}
                  onOpen={() => openPass(headline.id)}
                />
              </Reveal>
            ) : null}

            <Reveal index={2}>
              <View style={styles.group}>
                <GatePassActions
                  canRequest={canRequest}
                  onRequest={() => setRequestOpen(true)}
                  onRules={() => setRulesOpen(true)}
                />
                {!permissions.isLoading && !canWrite ? (
                  <Banner tone="neutral" icon={Eye} description={t("gatePass.list.viewOnly")} />
                ) : null}
              </View>
            </Reveal>

            {passes.isSuccess && rows.length === 0 ? (
              <Reveal index={3}>
                <FrostCard>
                  <EmptyState
                    icon={Ticket}
                    tone="brand"
                    title={t("student.gatePassEmptyTitle")}
                    description={canRequest ? t("student.gatePassEmptyDesc") : t("gatePass.list.emptyViewOnly")}
                    action={canRequest ? { label: t("gatePass.requestCta"), onPress: () => setRequestOpen(true) } : undefined}
                    isCompact
                  />
                </FrostCard>
              </Reveal>
            ) : null}

            {passes.isSuccess && rows.length > 0 ? (
              <Reveal index={3}>
                <View style={styles.group}>
                  <GlassSectionTitle>{t("gatePass.list.title")}</GlassSectionTitle>
                  <SegmentedControl
                    options={filterOptions}
                    value={filter}
                    onChange={setFilter}
                    accessibilityLabel={t("gatePass.list.filterLabel")}
                  />
                  {filtered.length === 0 ? (
                    <FrostCard>
                      <EmptyState
                        icon={Ticket}
                        title={t("gatePass.list.noneForFilter")}
                        description={t("gatePass.list.noneForFilterBody")}
                        action={{ label: t("common.clearFilters"), onPress: () => setFilter("all") }}
                        isCompact
                      />
                    </FrostCard>
                  ) : (
                    <PassHistoryList passes={filtered} fmt={fmt} onOpen={openPass} />
                  )}
                  {rows.length >= MY_PASSES_LIMIT ? (
                    <Text style={[styles.limitNote, { color: c.inkSecondary }]} maxFontSizeMultiplier={1.4}>
                      {t("gatePass.list.limitNote", { count: MY_PASSES_LIMIT })}
                    </Text>
                  ) : null}
                </View>
              </Reveal>
            ) : null}
          </>
        )}
      </GlassScreen>

      {s && canRequest ? (
        <GatePassRequestSheet
          isOpen={isRequestOpen}
          onOpenChange={setRequestOpen}
          student={{ id: s.id, tenant_id: s.tenant_id, property_id: s.property_id }}
          existing={rows}
          fmt={fmt}
        />
      ) : null}
      {student.isLoading ? null : (
        <GatePassRulesSheet isOpen={isRulesOpen} onOpenChange={setRulesOpen} propertyId={s?.property_id ?? null} />
      )}
    </>
  );
}

/** Web gates this route until KYC is verified (src/lib/kyc.ts): the screen never mounts. */
export default function StudentGatePassScreenRoute() {
  return (
    <StudentKycGate header={<GatePassHeader />}>
      <StudentGatePassScreen />
    </StudentKycGate>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  group: { gap: 12 },
  actions: { flexDirection: "row", alignItems: "center", gap: 12 },
  rulesPill: { alignSelf: "center", minHeight: 48, paddingHorizontal: 18, gap: 8 },
  rulesPillWide: { flex: 1, justifyContent: "center" },
  rulesText: { fontSize: 12.8, fontWeight: "700" },
  limitNote: { fontSize: 10.8, lineHeight: 15.2, textAlign: "center" },
});
