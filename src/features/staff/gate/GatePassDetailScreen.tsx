/**
 * One gate pass for staff (web ApprovalDetailsDialog, as a pushed screen):
 * `?id=` from the Gate lists, a scan result, the Brief or a notification.
 *
 * - Summary: student, pass number, status (colour + icon; ACTIVE past its
 *   return time reads as overdue), reason and destination.
 * - Approve / Reject (B2 or the direct fallback) while the pass waits for a
 *   decision and the caller may decide (gate_passes_view + edit).
 * - The student: admission number, room / bed, call, open the profile
 *   (students_view).
 * - The window (out, back by, QR valid until), the approval chain (parent
 *   step only when the pass needs it), the decision history, the gate scans
 *   (gate_events) and the staff timeline.
 * - Realtime refreshes the pass through the shell channel; pull to refresh
 *   re-reads everything. Not found / error / skeleton states.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  Check,
  CircleAlert,
  History,
  LogIn,
  LogOut,
  Phone,
  ScanLine,
  SearchX,
  TriangleAlert,
  UserRound,
  X,
} from "lucide-react-native";
import { useMemo, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Linking, ScrollView, View } from "react-native";

import {
  Avatar,
  Banner,
  Button,
  Card,
  EmptyState,
  IconWell,
  KeyValueRow,
  ListRow,
  ListSeparator,
  Reveal,
  ScreenRefreshControl,
  ScreenView,
  SkeletonCard,
  Text,
  Timeline,
  TonePill,
  useNotify,
  useScreenBottomPadding,
} from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import { useNow } from "@/hooks/use-now";
import { useFormatters } from "@/lib/format";

import { isUuid } from "../complaints/model";
import { StaffNoProperty } from "../components/StaffModuleGuard";
import { useStaffRealtime } from "../shared/live";
import { useStaffToday } from "../shared/today";
import { useStaffNavigator } from "../staff-navigator";
import type { StaffModuleProps } from "../staff-scope";
import { telHref } from "../students/model";
import { DecisionSheet, type DecisionRequest } from "./components/DecisionSheet";
import {
  APPROVAL_STEP_VISUAL,
  approvalChain,
  formatOverdue,
  isDecidablePass,
  isOverdue,
  overdueMinutes,
  passVisual,
  resolveGateAccess,
  staffPassTimeline,
  type ApprovalStep,
} from "./model";
import { useGatePass, useGatePassApprovals, usePassScans, type GateReadError } from "./queries";

function readErrorKey(e: unknown, fallback: string): string {
  return e && typeof e === "object" && "key" in e && typeof (e as GateReadError).key === "string"
    ? (e as GateReadError).key
    : fallback;
}

function SectionCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="gap-3 p-5">
      <Text variant="headline" accessibilityRole="header">
        {title}
      </Text>
      {children}
    </Card>
  );
}

function ChainRow({ label, step }: { label: string; step: ApprovalStep }) {
  const { t } = useTranslation();
  const visual = APPROVAL_STEP_VISUAL[step];
  const status = t(`staffGate.chain.${step}`);
  return (
    <View
      className="min-h-11 flex-row items-center gap-3"
      accessible
      accessibilityLabel={`${label}, ${status}`}
    >
      <IconWell icon={visual.icon} tone={visual.tone} size={32} shape="circle" />
      <Text variant="body" className="flex-1">
        {label}
      </Text>
      <TonePill tone={visual.tone} icon={visual.icon} label={status} />
    </View>
  );
}

function DetailSkeleton() {
  const { t } = useTranslation();
  return (
    <View className="gap-4" accessible accessibilityLabel={t("common.loading")}>
      <SkeletonCard />
      <SkeletonCard />
      <SkeletonCard />
    </View>
  );
}

export function GatePassDetailScreen({ role, tenantId, propertyId, permissions }: StaffModuleProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const nav = useStaffNavigator();
  const notify = useNotify();
  const bottomPadding = useScreenBottomPadding();
  const { userId } = useWorkspace();
  const params = useLocalSearchParams<{ id?: string }>();
  const passId = typeof params.id === "string" ? params.id : null;
  const access = useMemo(() => resolveGateAccess(permissions.can), [permissions]);
  const canOpenStudent = permissions.can("students_view");
  const scope = { tenantId, propertyId };
  const day = useStaffToday(propertyId);
  const fmt = useFormatters(day.tz);
  const now = useNow(60_000);
  useStaffRealtime(propertyId);

  const passQ = useGatePass(scope, isUuid(passId) ? passId : null);
  const pass = passQ.data ?? null;
  const historyQ = useGatePassApprovals(scope, pass?.id ?? null);
  const scansQ = usePassScans(scope, pass?.id ?? null, access.events);
  const [decision, setDecision] = useState<DecisionRequest | null>(null);

  const history = historyQ.data ?? [];
  const rejectedAt = useMemo(() => {
    const rejected = history.filter((h) => h.decision === "REJECTED");
    return rejected.length > 0 ? (rejected[rejected.length - 1]?.createdAt ?? null) : null;
  }, [history]);
  const steps = useMemo(
    () => (pass ? staffPassTimeline(pass, rejectedAt, t, fmt, now) : []),
    [pass, rejectedAt, t, fmt, now],
  );

  if (!propertyId) return <StaffNoProperty />;

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else nav.toGate("approvals");
  };

  const isNotFound = !isUuid(passId) || (passQ.isSuccess && !pass && !passQ.isPlaceholderData);

  let body: ReactNode;
  if (!access.passes) {
    body = (
      <Card>
        <EmptyState icon={SearchX} title={t("staffGate.detail.noAccess")} isCompact />
      </Card>
    );
  } else if (isNotFound) {
    body = (
      <Card>
        <EmptyState
          icon={SearchX}
          title={t("staffGate.detail.notFoundTitle")}
          description={t("staffGate.detail.notFoundBody")}
          action={{ label: t("staffGate.detail.backToGate"), onPress: goBack }}
          isCompact
        />
      </Card>
    );
  } else if (passQ.isError && !pass) {
    body = (
      <Card>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t(readErrorKey(passQ.error, "staffGate.errors.loadPass"))}
          action={{ label: t("common.retry"), onPress: () => void passQ.refetch() }}
          isCompact
        />
      </Card>
    );
  } else if (!pass) {
    body = <DetailSkeleton />;
  } else {
    const visual = passVisual(pass, now);
    const statusLabel = t(visual.labelKey);
    const name = pass.student.fullName ?? t("staffGate.student");
    const canDecide = access.decidePasses && isDecidablePass(pass.status);
    const overdue = isOverdue(pass, now);
    const chain = approvalChain(pass);
    const phone = pass.student.phone;
    const place = pass.student.room
      ? pass.student.bed
        ? t("staffGate.roomBed", { room: pass.student.room, bed: pass.student.bed })
        : t("staffGate.room", { room: pass.student.room })
      : null;
    const request = (d: "APPROVED" | "REJECTED"): DecisionRequest => ({
      passId: pass.id,
      passNumber: pass.pass_number,
      studentName: pass.student.fullName,
      reason: pass.reason,
      outAt: pass.out_at,
      expectedInAt: pass.expected_in_at,
      decision: d,
    });
    const window: { label: string; value: string }[] = [
      { label: t("staffGate.detail.out"), value: fmt.dateTime(pass.out_at) },
      { label: t("staffGate.detail.backBy"), value: fmt.dateTime(pass.expected_in_at) },
      ...(pass.qr_expires_at ? [{ label: t("staffGate.detail.qrValidUntil"), value: fmt.dateTime(pass.qr_expires_at) }] : []),
      ...(pass.actual_out_at ? [{ label: t("staffGate.detail.leftAt"), value: fmt.dateTime(pass.actual_out_at) }] : []),
      ...(pass.actual_in_at ? [{ label: t("staffGate.detail.returnedAt"), value: fmt.dateTime(pass.actual_in_at) }] : []),
      { label: t("staffGate.detail.requestedAt"), value: fmt.dateTime(pass.created_at) },
    ];

    body = (
      <>
        <Reveal index={0}>
          <Card className="gap-4 p-5">
            <View className="flex-row items-center gap-3">
              <Avatar name={name} size="lg" isDecorative />
              <View className="min-w-0 flex-1 gap-0.5">
                <Text variant="title3" numberOfLines={2}>
                  {name}
                </Text>
                <Text variant="subhead" color="muted" selectable>
                  {pass.pass_number}
                </Text>
              </View>
            </View>
            <View className="flex-row flex-wrap gap-2">
              <TonePill tone={visual.tone} icon={visual.icon} label={statusLabel} size="md" />
            </View>
            <View>
              <KeyValueRow label={t("staffGate.detail.reason")} value={pass.reason} />
              {pass.destination ? (
                <KeyValueRow label={t("staffGate.detail.destination")} value={pass.destination} hasDivider />
              ) : null}
              {pass.decision_reason ? (
                <KeyValueRow label={t("staffGate.detail.decisionReason")} value={pass.decision_reason} hasDivider />
              ) : null}
            </View>
            {overdue ? (
              <Banner
                tone="danger"
                icon={TriangleAlert}
                title={t("staffGate.detail.overdueTitle")}
                description={t("staffGate.out.overdueBy", {
                  duration: formatOverdue(overdueMinutes(pass.expected_in_at, now), t),
                })}
              />
            ) : null}
          </Card>
        </Reveal>

        {canDecide ? (
          <Reveal index={1}>
            <SectionCard title={t("staffGate.detail.decideTitle")}>
              <View className="flex-row gap-3">
                <View className="flex-1">
                  <Button
                    label={t("staffGate.actions.reject")}
                    icon={X}
                    variant="danger-soft"
                    isFullWidth
                    haptic="selection"
                    onPress={() => setDecision(request("REJECTED"))}
                  />
                </View>
                <View className="flex-1">
                  <Button
                    label={t("staffGate.actions.approve")}
                    icon={Check}
                    isFullWidth
                    haptic="selection"
                    onPress={() => setDecision(request("APPROVED"))}
                  />
                </View>
              </View>
            </SectionCard>
          </Reveal>
        ) : null}

        <Reveal index={2}>
          <SectionCard title={t("staffGate.detail.studentTitle")}>
            <View>
              {pass.student.admissionNumber ? (
                <KeyValueRow label={t("staffGate.detail.admission")} value={pass.student.admissionNumber} />
              ) : null}
              {place ? (
                <KeyValueRow label={t("staffGate.detail.place")} value={place} hasDivider={!!pass.student.admissionNumber} />
              ) : null}
            </View>
            {phone ? (
              <Button
                label={t("staffGate.detail.callStudent")}
                icon={Phone}
                variant="secondary"
                isFullWidth
                onPress={() => {
                  void Linking.openURL(telHref(phone)).catch(() => notify.error(t("staffGate.errors.callFailed")));
                }}
              />
            ) : null}
            {canOpenStudent ? (
              <Button
                label={t("staffGate.detail.openStudent")}
                icon={UserRound}
                variant="outline"
                isFullWidth
                onPress={() => nav.toStudentDetail({ id: pass.student_id, name: pass.student.fullName ?? "" })}
              />
            ) : null}
          </SectionCard>
        </Reveal>

        <Reveal index={3}>
          <SectionCard title={t("staffGate.detail.windowTitle")}>
            <View>
              {window.map((r, i) => (
                <KeyValueRow key={r.label} label={r.label} value={r.value} hasDivider={i > 0} />
              ))}
            </View>
          </SectionCard>
        </Reveal>

        <Reveal index={4}>
          <SectionCard title={t("staffGate.detail.chainTitle")}>
            <View className="gap-1">
              {chain.parent ? <ChainRow label={t("staffGate.chain.parent")} step={chain.parent} /> : null}
              <ChainRow label={t("staffGate.chain.warden")} step={chain.warden} />
            </View>
          </SectionCard>
        </Reveal>

        <Reveal index={5}>
          <SectionCard title={t("staffGate.detail.historyTitle")}>
            {historyQ.isLoading ? (
              <Text variant="subhead" color="muted">
                {t("common.loading")}
              </Text>
            ) : historyQ.isError && !historyQ.data ? (
              <Banner
                tone="danger"
                description={t("staffGate.errors.loadHistory")}
                action={{ label: t("common.retry"), onPress: () => void historyQ.refetch() }}
              />
            ) : history.length === 0 ? (
              <View className="flex-row items-center gap-3">
                <IconWell icon={History} tone="neutral" size={32} shape="circle" />
                <Text variant="subhead" color="muted" className="flex-1">
                  {t("staffGate.detail.noHistory")}
                </Text>
              </View>
            ) : (
              <View className="-mx-5">
                {history.map((h, i) => {
                  const step: ApprovalStep = h.decision === "APPROVED" ? "APPROVED" : h.decision === "REJECTED" ? "REJECTED" : "PENDING";
                  const v = APPROVAL_STEP_VISUAL[step];
                  const label = t(`staffGate.chain.${step}`);
                  const who =
                    h.approverUserId === userId ? t("staffGate.detail.you") : t(`staffGate.approverType.${h.approverType}`, { defaultValue: h.approverType });
                  return (
                    <View key={h.id}>
                      {i > 0 ? <ListSeparator isInset /> : null}
                      <ListRow
                        leading={<IconWell icon={v.icon} tone={v.tone} size={32} shape="circle" />}
                        title={who}
                        subtitle={h.reason ?? undefined}
                        meta={fmt.dateTime(h.createdAt)}
                        trailing={<TonePill tone={v.tone} icon={v.icon} label={label} />}
                        trailingAccessibilityLabel={label}
                      />
                    </View>
                  );
                })}
              </View>
            )}
          </SectionCard>
        </Reveal>

        {access.events ? (
          <Reveal index={6}>
            <SectionCard title={t("staffGate.detail.scansTitle")}>
              {scansQ.isLoading ? (
                <Text variant="subhead" color="muted">
                  {t("common.loading")}
                </Text>
              ) : scansQ.isError && !scansQ.data ? (
                <Banner
                  tone="danger"
                  description={t("staffGate.errors.loadScans")}
                  action={{ label: t("common.retry"), onPress: () => void scansQ.refetch() }}
                />
              ) : (scansQ.data ?? []).length === 0 ? (
                <View className="flex-row items-center gap-3">
                  <IconWell icon={ScanLine} tone="neutral" size={32} shape="circle" />
                  <Text variant="subhead" color="muted" className="flex-1">
                    {t("staffGate.detail.noScans")}
                  </Text>
                </View>
              ) : (
                <View className="-mx-5">
                  {(scansQ.data ?? []).map((s, i) => {
                    const isIn = s.direction === "IN";
                    const label = s.isLate ? t("staffGate.feed.late") : isIn ? t("staffGate.feed.in") : t("staffGate.feed.out");
                    return (
                      <View key={s.id}>
                        {i > 0 ? <ListSeparator isInset /> : null}
                        <ListRow
                          leading={<IconWell icon={isIn ? LogIn : LogOut} tone={isIn ? "success" : "info"} size={32} shape="circle" />}
                          title={isIn ? t("staffGate.feed.in") : t("staffGate.feed.out")}
                          subtitle={s.method === "MANUAL" ? t("staffGate.feed.manual") : t("staffGate.feed.qr")}
                          meta={fmt.dateTime(s.eventAt)}
                          trailing={
                            <TonePill
                              tone={s.isLate ? "danger" : isIn ? "success" : "info"}
                              icon={s.isLate ? TriangleAlert : isIn ? LogIn : LogOut}
                              label={label}
                            />
                          }
                          trailingAccessibilityLabel={label}
                        />
                      </View>
                    );
                  })}
                </View>
              )}
            </SectionCard>
          </Reveal>
        ) : null}

        <Reveal index={7}>
          <SectionCard title={t("staffGate.detail.timelineTitle")}>
            <Timeline steps={steps} />
          </SectionCard>
        </Reveal>
      </>
    );
  }

  return (
    <ScreenView>
      <ScrollView
        contentContainerStyle={{ padding: 16, paddingBottom: bottomPadding, gap: 16 }}
        refreshControl={
          <ScreenRefreshControl
            refreshing={passQ.isRefetching && !passQ.isPlaceholderData}
            onRefresh={() => {
              void passQ.refetch();
              if (pass) {
                void historyQ.refetch();
                if (access.events) void scansQ.refetch();
              }
            }}
          />
        }
      >
        {body}
      </ScrollView>
      <DecisionSheet request={decision} role={role} fmt={fmt} onClose={() => setDecision(null)} />
    </ScreenView>
  );
}
