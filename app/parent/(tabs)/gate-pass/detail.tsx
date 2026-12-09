/**
 * Parent gate-pass detail (`/parent/gate-pass/detail?id=<pass uuid>`;
 * mobile addition: web lists parent passes without a detail page). One pass
 * of the SELECTED linked child, read-only.
 *
 * - Status card in the parent's voice ("Aarav is out on this pass"),
 *   overdue / unusable / late-return banners.
 * - Facts: pass number (copy, handy when calling the hostel), destination,
 *   planned out, expected back, reason, actual out / back.
 * - Full status timeline (the student timeline built from stored times:
 *   submitted → (legacy parent step) → warden decision → left → returned /
 *   overdue / late → cancelled / expired). Parents cannot read
 *   `gate_pass_approvals` (RLS `gpa_read_scoped` is staff + the student),
 *   so a rejection shows its last-updated time, as web does when the
 *   approval row is missing. A late return also counts the gate's own
 *   late flag on the IN scan of this pass (`gate_events.is_late`).
 *
 * Security: the read filters by id AND the selected child's `student_id`
 * under `gp_parent_read` (link + `can_view_gate_events`), so a pass of any
 * other student is "not found". Notification links switch to the named
 * linked child first (ParentScopeGate holds the skeleton meanwhile).
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import { CircleAlert, Info, SearchX } from "lucide-react-native";
import { useMemo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Card, EmptyState, Reveal, Screen, SkeletonCard, Text, Timeline } from "@/design";
import { passTimeline } from "@/features/gate-pass/model";
import { isValidPassId, useMyGatePass } from "@/features/gate-pass/queries";
import { firstNameOf } from "@/features/parent/format";
import {
  ParentPassAlerts,
  ParentPassFactsCard,
  ParentPassStatusCard,
} from "@/features/parent/gate-pass-cards";
import { ParentScopeGate } from "@/features/parent/ParentScopeGate";
import { useChildGateRealtime, useChildPassEvents } from "@/features/parent/queries";
import { useNow } from "@/hooks/use-now";
import { useFormatters } from "@/lib/format";
import type { ParentChild } from "@/lib/parent";
import { usePropertyToday } from "@/lib/property-time";
import { parentTab } from "@/lib/routes";
import { useCSSColor } from "@/theme/use-theme-colors";

function DetailSkeleton() {
  const { t } = useTranslation();
  return (
    <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <SkeletonCard lines={2} />
      <SkeletonCard lines={5} className="min-h-56" />
      <SkeletonCard lines={4} />
    </View>
  );
}

function ParentGatePassDetail({ child }: { child: ParentChild }) {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const passId = typeof params.id === "string" ? params.id : null;
  const studentId = child.student_id;
  const firstName = firstNameOf(child.student_name) || child.student_name;
  const { tz } = usePropertyToday(child.property_id);
  const fmt = useFormatters(tz);
  const now = useNow(30_000);
  const muted = useCSSColor("mutedForeground");

  const passQ = useMyGatePass(studentId, passId);
  const pass = passQ.data ?? null;
  const events = useChildPassEvents(child.tenant_id, studentId, pass ? pass.id : null);
  useChildGateRealtime(studentId);
  const isLateEntry = (events.data ?? []).some((e) => e.direction === "IN" && e.is_late);

  const steps = useMemo(
    () => (pass ? passTimeline(pass, t, fmt, undefined, now, { audience: "parent", isLateEntry }) : []),
    [pass, t, fmt, now, isLateEntry],
  );

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace(parentTab.gatePass);
  };

  const isNotFound = !isValidPassId(passId) || (passQ.isSuccess && !pass);

  let body: ReactNode;
  if (isNotFound) {
    body = (
      <Card>
        <EmptyState
          icon={SearchX}
          title={t("gatePass.detail.notFoundTitle")}
          description={t("parentGatePass.detail.notFoundBody", { name: firstName })}
          action={{ label: t("gatePass.detail.backToList"), onPress: goBack }}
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
          title={t("gatePass.detail.loadError")}
          action={{ label: t("common.retry"), onPress: () => void passQ.refetch() }}
          isCompact
        />
      </Card>
    );
  } else if (!pass) {
    body = <DetailSkeleton />;
  } else {
    body = (
      <>
        <Reveal index={0}>
          <ParentPassStatusCard pass={pass} firstName={firstName} now={now} />
        </Reveal>
        <ParentPassAlerts pass={pass} firstName={firstName} fmt={fmt} now={now} isLateEntry={isLateEntry} />
        <Reveal index={1}>
          <Card className="gap-4 p-5">
            <Text variant="headline" accessibilityRole="header">
              {t("gatePass.steps.title")}
            </Text>
            <Timeline steps={steps} />
          </Card>
        </Reveal>
        <Reveal index={2}>
          <ParentPassFactsCard pass={pass} fmt={fmt} />
        </Reveal>
        <View className="flex-row items-start gap-2 px-2">
          <Info size={14} color={muted} strokeWidth={2} style={{ marginTop: 2 }} />
          <Text variant="footnote" color="muted" className="min-w-0 flex-1">
            {t("parentGatePass.detail.footer", { name: firstName })}
          </Text>
        </View>
      </>
    );
  }

  return (
    <Screen
      refreshing={passQ.isRefetching}
      onRefresh={() => {
        void passQ.refetch();
        void events.refetch();
      }}
      contentClassName="gap-4"
    >
      {body}
    </Screen>
  );
}

export default function ParentGatePassDetailScreen() {
  return (
    <ParentScopeGate requireFlag="can_view_gate_events">
      {(child) => <ParentGatePassDetail key={child.student_id} child={child} />}
    </ParentScopeGate>
  );
}
