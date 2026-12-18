/**
 * Student refunds (Phase 2; web student.refunds.tsx: StudentRefundRequestForm
 * + StudentRefundHistory), pushed inside the Fees tab Stack:
 * `/student/fees/refunds`. Also reached from the Profile & Settings sheet and
 * REFUND_* notifications.
 *
 * - "Request a refund" (sheet) only when BOTH:
 *   - B20 (refund ownership guard, plan S1) is in `backend_capabilities`:
 *     before it, a direct insert could lock another student's payment, so the
 *     contract (§5.2, D7) hides the action. Students are pointed to the web
 *     portal / office instead;
 *   - the student has `finance` edit (web canRequest), once the bag loaded.
 * - "My refund requests": newest first, colour + icon status, each opens the
 *   detail with its status timeline. Read-only otherwise.
 */
import { useRouter } from "expo-router";
import { CircleAlert, Info, Plus, Undo2 } from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  AmbientGround,
  Banner,
  Button,
  Card,
  EmptyState,
  IconWell,
  ListSeparator,
  Screen,
  SectionHeader,
  SkeletonListRow,
  Text,
  useNotify,
} from "@/design";
import { RefundRequestSheet, RefundRow, WEB_REFUNDS_URL, WebLinkButton, useFeeDates } from "@/features/fees/components";
import { REFUND_LIMIT, useStudentRefunds } from "@/features/fees/queries";
import { useStudentPermissions } from "@/features/permissions/student";
import { StudentKycGate } from "@/features/student/kyc/components";
import { useBackendCapability } from "@/lib/backend-capabilities";
import { usePropertyTimezone } from "@/lib/property-time";
import { studentStack } from "@/lib/routes";
import { useStudentSelf } from "@/lib/student-queries";

function StudentRefundsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const notify = useNotify();
  const student = useStudentSelf();
  const studentId = student.data?.id ?? null;
  const tzQ = usePropertyTimezone(student.data?.property_id);
  const { fmt } = useFeeDates(tzQ.data);
  const q = useStudentRefunds(studentId);
  const permissions = useStudentPermissions();
  const b20 = useBackendCapability("B20");
  const [isFormOpen, setFormOpen] = useState(false);

  const canEdit = !permissions.isLoading && permissions.can("finance", "edit");
  const canRequest = canEdit && b20.status === "available";
  const refunds = q.data ?? [];

  let action: ReactNode;
  if (permissions.isLoading || b20.status === "loading") {
    action = <Button label={t("fees.refunds.request")} icon={Plus} size="lg" isFullWidth isLoading />;
  } else if (!canEdit) {
    action = <Text variant="footnote" color="muted">{t("fees.refunds.noAccess")}</Text>;
  } else if (!canRequest) {
    action = (
      <View className="gap-3">
        <Banner tone="info" icon={Info} description={t("fees.refunds.notInApp")} />
        <WebLinkButton label={t("fees.refunds.openWeb")} url={WEB_REFUNDS_URL} onClosed={() => void q.refetch()} />
      </View>
    );
  } else {
    action = (
      <Button
        label={t("fees.refunds.request")}
        icon={Plus}
        size="lg"
        isFullWidth
        isDisabled={!studentId}
        onPress={() => setFormOpen(true)}
      />
    );
  }

  let list: ReactNode;
  if (q.isLoading || student.isLoading) {
    list = (
      <Card padded={false} accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
        <SkeletonListRow />
        <SkeletonListRow />
      </Card>
    );
  } else if (q.isError && refunds.length === 0) {
    list = (
      <Card>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("fees.refunds.loadError")}
          action={{ label: t("common.retry"), onPress: () => void q.refetch() }}
          isCompact
        />
      </Card>
    );
  } else if (refunds.length === 0) {
    list = (
      <Card>
        <EmptyState icon={Undo2} title={t("fees.refunds.emptyTitle")} description={t("fees.refunds.emptyBody")} isCompact />
      </Card>
    );
  } else {
    list = (
      <>
        <Card padded={false}>
          {refunds.map((r, i) => (
            <View key={r.id}>
              {i > 0 ? <ListSeparator /> : null}
              <RefundRow
                refund={r}
                fmt={fmt}
                onPress={() => router.push({ pathname: studentStack.refundDetail, params: { id: r.id } })}
              />
            </View>
          ))}
        </Card>
        {refunds.length >= REFUND_LIMIT ? (
          <Text variant="footnote" color="muted" className="text-center">
            {t("fees.refunds.limit", { count: REFUND_LIMIT })}
          </Text>
        ) : null}
      </>
    );
  }

  return (
    <AmbientGround>
      <Screen
        className="bg-transparent"
        refreshing={q.isRefetching}
        onRefresh={() => void q.refetch()}
        contentClassName="gap-4"
      >
        <Card className="gap-4 p-5">
          <View className="flex-row items-start gap-3">
            <IconWell icon={Undo2} tone="brand" size={44} />
            <View className="min-w-0 flex-1 gap-1">
              <Text variant="headline">{t("fees.refunds.introTitle")}</Text>
              <Text variant="subhead" color="muted">
                {t("fees.refunds.introBody")}
              </Text>
            </View>
          </View>
          {action}
        </Card>
        <SectionHeader title={t("fees.refunds.mine")} />
        {list}
      </Screen>
      {canRequest && studentId ? (
        <RefundRequestSheet
          studentId={studentId}
          refunds={refunds}
          isOpen={isFormOpen}
          onOpenChange={setFormOpen}
          onSubmitted={(number) => notify.success(t("fees.refunds.submitted"), number || undefined)}
        />
      ) : null}
    </AmbientGround>
  );
}

export default function StudentRefundsRoute() {
  return (
    <StudentKycGate>
      <StudentRefundsScreen />
    </StudentKycGate>
  );
}
