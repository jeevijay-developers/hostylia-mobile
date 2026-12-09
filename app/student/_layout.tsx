/**
 * Student shell (V2-PLAN §3/§4):
 *   RoleShellGate (workspace + module flags resolved before any tab mounts)
 *     → agreement gate (web `student.tsx`: nothing under /student is
 *       reachable until the newest agreement is SIGNED)
 *     → outer native Stack: the NativeTabs `(tabs)` plus screens pushed above
 *       the tabs (profile, profile-edit, kyc, attendance, leave, leave-detail,
 *       give-notice) and the Profile & Settings form
 *       sheet (`settings`).
 * The KYC gate is per screen (`StudentKycGate`), because Home, Profile and
 * KYC documents stay open before verification (web `KYC_OPEN_STUDENT_PATHS`).
 * URLs are real segments (`/student/...`), so nothing collides with other roles.
 */
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Stack } from "expo-router";
import { useTranslation } from "react-i18next";

import { isFeesQueryKey } from "@/features/fees/keys";
import { AgreementGate } from "@/features/student/AgreementGate";
import {
  useInlineScreenOptions,
  useProfileSheetOptions,
  useScrollEdgeScreenOptions,
} from "@/features/shell/header";
import { RoleShellGate, ShellError, ShellLoading } from "@/features/shell/RoleShellGate";
import { useActiveStudentId } from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";
import { useResolvedRole } from "@/lib/user-role";

/** Deep links into a tab or above it still get the tabs underneath. */
export const unstable_settings = { initialRouteName: "(tabs)" };

export default function StudentLayout() {
  return <RoleShellGate role="STUDENT">{() => <StudentShell />}</RoleShellGate>;
}

interface AgreementGateState {
  studentId: string | null;
  agreement: { id: string; status: string; templateVersion: string | null } | null;
}

/**
 * The newest agreement of the active workspace's student row (web gate
 * query). Fails closed: a read error shows Retry instead of the portal.
 */
function useAgreementGate(userId: string | null, activeStudentId: string | null) {
  return useQuery({
    queryKey: ["student-agreement-gate", userId, activeStudentId],
    enabled: !!userId,
    queryFn: async (): Promise<AgreementGateState> => {
      if (!userId) return { studentId: null, agreement: null };
      let studentQuery = supabase
        .from("students")
        .select("id")
        .eq("profile_id", userId)
        .is("deleted_at", null);
      if (activeStudentId) studentQuery = studentQuery.eq("id", activeStudentId);
      const { data: student, error: studentErr } = await studentQuery
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (studentErr) throw new Error(studentErr.message);
      if (!student) return { studentId: null, agreement: null };

      const { data: agreement, error } = await supabase
        .from("agreements")
        .select("id, status, template_version")
        .eq("student_id", student.id)
        .is("deleted_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new Error(error.message);
      return {
        studentId: student.id,
        agreement: agreement
          ? { id: agreement.id, status: agreement.status, templateVersion: agreement.template_version }
          : null,
      };
    },
  });
}

function StudentShell() {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const screenOptions = useInlineScreenOptions();
  const scrollEdgeOptions = useScrollEdgeScreenOptions();
  const sheetOptions = useProfileSheetOptions();
  const { data: resolved } = useResolvedRole();
  const userId = resolved?.userId ?? null;

  // Scoped to the active workspace's student row (V15 switcher).
  const activeStudentId = useActiveStudentId();
  const gateQ = useAgreementGate(userId, activeStudentId);

  if (gateQ.isLoading) return <ShellLoading />;
  if (gateQ.isError && !gateQ.data) return <ShellError onRetry={() => void gateQ.refetch()} />;

  const agreement = gateQ.data?.agreement ?? null;
  if (gateQ.data?.studentId && agreement && agreement.status !== "SIGNED") {
    return (
      <AgreementGate
        agreementId={agreement.id}
        status={agreement.status}
        templateVersion={agreement.templateVersion}
        onRecheck={() => gateQ.refetch()}
        onAccepted={() => {
          // The first invoice and the allocation status changed server-side.
          void qc.invalidateQueries({ predicate: (q) => isFeesQueryKey(q.queryKey) });
          void qc.invalidateQueries({ queryKey: ["student-self"] });
          void qc.invalidateQueries({ queryKey: ["student-agreement-gate", userId, activeStudentId] });
        }}
      />
    );
  }

  return (
    <Stack screenOptions={screenOptions}>
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen name="profile" options={{ ...scrollEdgeOptions, title: t("student.profile") }} />
      <Stack.Screen name="profile-edit" options={{ title: t("student.profileEdit") }} />
      <Stack.Screen name="kyc" options={{ ...scrollEdgeOptions, title: t("studentKyc.title") }} />
      <Stack.Screen name="attendance" options={{ ...scrollEdgeOptions, title: t("attendance.title") }} />
      <Stack.Screen name="leave" options={{ ...scrollEdgeOptions, title: t("leave.title") }} />
      <Stack.Screen name="leave-detail" options={{ ...scrollEdgeOptions, title: t("leave.detail.title") }} />
      <Stack.Screen name="give-notice" options={{ ...scrollEdgeOptions, title: t("moveOut.title") }} />
      <Stack.Screen
        name="settings"
        options={{ ...sheetOptions, title: t("account.title") }}
      />
    </Stack>
  );
}
