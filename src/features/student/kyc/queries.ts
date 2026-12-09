/**
 * Student KYC reads (web `use-student-profile.ts` fetchStudentDocs + `useKycComplete`).
 *
 * - Documents: the active student's live KYC rows under RLS
 *   (`documents student self read` = can_student_view_profile).
 * - Verified: `is_student_kyc_verified` (D8), shared with the gate.
 *
 * `documents` is not in the `supabase_realtime` publication (checked
 * 2026-12-07), so staff decisions arrive by refetch: on focus, every 30 s
 * while a document is PENDING, on pull to refresh, and when a KYC_*
 * notification lands (the inbox invalidates `isKycQueryKey`).
 */
import { useQuery } from "@tanstack/react-query";
import { useFocusEffect } from "expo-router";
import { useCallback } from "react";

import { kycKeys, useActiveTenantId, useKycComplete } from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";

import { kycOverallStatus, type KycOverall } from "./rules";

export interface KycDocumentRow {
  id: string;
  document_type: string;
  original_filename: string;
  verification_status: string;
  rejection_reason: string | null;
  created_at: string;
}

export function useKycDocuments(studentId: string | null | undefined) {
  const tenantId = useActiveTenantId();
  const q = useQuery({
    queryKey: kycKeys.documents(tenantId, studentId),
    enabled: !!studentId,
    staleTime: 0,
    refetchInterval: (query) =>
      query.state.data?.some((d) => d.verification_status === "PENDING") ? 30_000 : false,
    queryFn: async (): Promise<KycDocumentRow[]> => {
      if (!studentId) return [];
      const { data, error } = await supabase
        .from("documents")
        .select("id, document_type, original_filename, verification_status, rejection_reason, created_at")
        .eq("owner_type", "STUDENT")
        .eq("owner_id", studentId)
        .is("deleted_at", null)
        .order("created_at", { ascending: false });
      if (error) throw new Error(error.message);
      return data ?? [];
    },
  });
  const { refetch } = q;
  useFocusEffect(
    useCallback(() => {
      if (studentId) void refetch();
    }, [refetch, studentId]),
  );
  return q;
}

/**
 * Everything the KYC surfaces need: the authoritative gate answer plus the
 * per-document view. `overall` is "verified" only when the RPC agrees, so a
 * document-level "all verified" never opens anything the database keeps
 * closed (e.g. a second student row in another hostel).
 */
export function useKycOverview(studentId: string | null | undefined) {
  const verified = useKycComplete(studentId);
  const docs = useKycDocuments(studentId);
  const rows = docs.data ?? [];
  const fromDocs = kycOverallStatus(rows);
  const overall: KycOverall = verified.complete
    ? "verified"
    : fromDocs === "verified"
      ? "pending"
      : fromDocs;
  return {
    overall,
    complete: verified.complete,
    docs: rows,
    hasDocs: docs.data !== undefined,
    isLoading: verified.isLoading || docs.isLoading,
    isError: verified.isError || (docs.isError && docs.data === undefined),
    isRefetching: docs.isRefetching,
    refetch: () => {
      verified.refetch();
      void docs.refetch();
    },
  };
}
