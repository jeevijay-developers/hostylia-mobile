/**
 * Student KYC gate (web `student.tsx` routeBlocked + `KycLockedPanel`).
 *
 * Web rule (src/lib/kyc.ts): until KYC is VERIFIED every /student route
 * except Home and Profile renders a lock panel INSTEAD of the page — the
 * page never mounts, so none of its queries or actions run. Fails closed
 * while loading or on error. RLS (`is_student_kyc_verified`) is the real
 * boundary; this is the UX layer on top.
 *
 * Mobile: the tab roots and pushed screens that web gates (Fees, Gate pass,
 * Mess, Complaints, Notices, notice detail) wrap their content in
 * `<StudentKycGate>`. Home, Profile, KYC documents and Settings stay open.
 * The tabs themselves stay (NativeTabs triggers never change after mount);
 * the locked tab shows the panel under its own large-title header. A glass
 * route (native header hidden) passes its in-content `header`; the gate
 * states then sit in a `GlassScreen` under that header, on frosted cards.
 */
import { useRouter } from "expo-router";
import {
  Lock,
  ShieldAlert,
  ShieldCheck,
  ShieldEllipsis,
  ShieldQuestion,
  type LucideIcon,
} from "lucide-react-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Button,
  Card,
  cx,
  EmptyState,
  FrostCard,
  GlassScreen,
  GlassSkeletonCard,
  IconWell,
  Screen,
  SkeletonCard,
  StatusBadge,
  Text,
  type ScreenProps,
} from "@/design";
import { useStudentPermissions } from "@/features/permissions/student";
import { studentStack } from "@/lib/routes";
import { useActiveStudentId } from "@/lib/student-queries";
import type { StatusTone } from "@/theme/status";

import { useKycOverview } from "./queries";
import { kycOverallBadgeStatus, type KycOverall } from "./rules";

/** Shield icon + tone per overall state (web kyc-status.ts). */
export const KYC_OVERALL_VISUAL: Readonly<Record<KycOverall, { icon: LucideIcon; tone: StatusTone }>> = {
  none: { icon: ShieldQuestion, tone: "neutral" },
  pending: { icon: ShieldEllipsis, tone: "warning" },
  rejected: { icon: ShieldAlert, tone: "danger" },
  verified: { icon: ShieldCheck, tone: "success" },
};

/** Overall KYC state as a badge (colour + icon + label). */
export function KycOverallBadge({ overall }: { overall: KycOverall }) {
  const { t } = useTranslation();
  return (
    <StatusBadge
      status={kycOverallBadgeStatus(overall)}
      tone={KYC_OVERALL_VISUAL[overall].tone}
      label={t(`studentKyc.overall.${overall}`)}
    />
  );
}

/** The gate's content card: frosted on a glass screen, the solid card elsewhere. */
function GateCard({ isGlass, className, children }: { isGlass: boolean; className?: string; children: ReactNode }) {
  if (!isGlass) return <Card className={className}>{children}</Card>;
  return (
    <FrostCard radius={22}>
      <View className={cx("p-4", className)}>{children}</View>
    </FrostCard>
  );
}

/** Rendered in place of a gated screen while KYC is not verified. */
export function KycLockedPanel({ overall, isGlass = false }: { overall: KycOverall; isGlass?: boolean }) {
  const { t } = useTranslation();
  const router = useRouter();
  const canViewProfile = useStudentPermissions().can("profile", "view");
  const hintKey = overall === "verified" ? "pending" : overall;
  return (
    <GateCard isGlass={isGlass} className="items-center gap-3 px-6 py-8">
      <IconWell icon={Lock} tone="warning" size={52} shape="circle" />
      <Text variant="title3" className="text-center" accessibilityRole="header">
        {t("studentKyc.locked.title")}
      </Text>
      <KycOverallBadge overall={overall} />
      <Text variant="subhead" color="muted" className="text-center">
        {t(`studentKyc.locked.hint.${hintKey}`)}
      </Text>
      {canViewProfile ? (
        <Button
          label={t("studentKyc.locked.cta")}
          className="mt-2 self-stretch"
          onPress={() => router.push(studentStack.kyc)}
        />
      ) : null}
    </GateCard>
  );
}

/** A gate state's screen: plain, or a `GlassScreen` under a glass route's in-content `header`. */
function GateScreen({ header, children, ...rest }: ScreenProps & { header?: ReactNode }) {
  if (!header) return <Screen {...rest}>{children}</Screen>;
  return (
    <GlassScreen {...rest} header={header}>
      {children}
    </GlassScreen>
  );
}

function KycGateLoading({ header }: { header?: ReactNode }) {
  const { t } = useTranslation();
  const Placeholder = header ? GlassSkeletonCard : SkeletonCard;
  return (
    <GateScreen header={header} accessibilityLabel={t("common.loading")} accessibilityState={{ busy: true }}>
      <Placeholder lines={3} />
      <Placeholder lines={2} />
    </GateScreen>
  );
}

/**
 * Renders `children` only once KYC is verified (or the student has no row:
 * web `kycLocked = !!studentId && !complete`). Otherwise a pull-to-refresh
 * screen with the lock panel, a skeleton while loading, or Retry on error.
 * `header`: a glass route's in-content header, shown above those states.
 */
export function StudentKycGate({ children, header }: { children: ReactNode; header?: ReactNode }) {
  const studentId = useActiveStudentId();
  if (!studentId) return children;
  return (
    <KycGateForStudent studentId={studentId} header={header}>
      {children}
    </KycGateForStudent>
  );
}

function KycGateForStudent({
  studentId,
  header,
  children,
}: {
  studentId: string;
  header?: ReactNode;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  const kyc = useKycOverview(studentId);

  if (kyc.complete) return children;
  if (kyc.isLoading) return <KycGateLoading header={header} />;
  if (kyc.isError) {
    return (
      <GateScreen header={header} refreshing={kyc.isRefetching} onRefresh={kyc.refetch}>
        <GateCard isGlass={Boolean(header)}>
          <EmptyState
            icon={ShieldAlert}
            tone="danger"
            title={t("studentKyc.loadFailed")}
            description={t("studentKyc.loadFailedHint")}
            action={{ label: t("common.retry"), onPress: kyc.refetch }}
            isCompact
          />
        </GateCard>
      </GateScreen>
    );
  }
  return (
    <GateScreen header={header} refreshing={kyc.isRefetching} onRefresh={kyc.refetch}>
      <View className="pt-2">
        <KycLockedPanel overall={kyc.overall} isGlass={Boolean(header)} />
      </View>
    </GateScreen>
  );
}
