/**
 * Student Gate Pass — request form + pass list + QR for APPROVED/ACTIVE passes.
 * HeroUI Card / Button / TextField / Chip / Alert / Spinner.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Card,
  Chip,
  Description,
  Input,
  Label,
  Spinner,
  TextField,
  Typography,
} from "heroui-native";
import { Send } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { QrCode } from "@/components/QrCode";
import { StudentScreenHeader } from "@/components/student/StudentScreenHeader";
import {
  GatePassQrSkeleton,
  StudentCardListSkeleton,
  StudentListScreenSkeleton,
} from "@/components/student/StudentSkeletons";
import {
  KeyboardAwareField,
  KeyboardAwareScroll,
} from "@/components/ui/KeyboardAwareScroll";
import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";
import { sha256Hex, randomHex } from "@/lib/sha256";
import {
  useStudentSelf,
  useMyPasses,
  useKycComplete,
  formatDateTime,
} from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";

const GATE_PASS_PENDING = ["PENDING_WARDEN", "PENDING_PARENT"];

function passChipTone(
  status: string,
): { color: "warning" | "success" | "danger" | "default"; variant: "soft" | "secondary" } {
  if (GATE_PASS_PENDING.includes(status)) return { color: "warning", variant: "soft" };
  if (status === "APPROVED" || status === "ACTIVE") return { color: "success", variant: "soft" };
  if (status === "REJECTED") return { color: "danger", variant: "soft" };
  return { color: "default", variant: "secondary" };
}

function PassStatusBadge({ status }: { status: string }) {
  const label = GATE_PASS_PENDING.includes(status) ? "Pending" : status;
  const tone = passChipTone(status);
  return (
    <Chip size="sm" variant={tone.variant} color={tone.color}>
      <Chip.Label>{label}</Chip.Label>
    </Chip>
  );
}

interface PassRow {
  id: string;
  pass_number: string;
  status: string;
  reason: string;
  destination: string | null;
  out_at: string;
  expected_in_at: string;
  created_at: string;
  qr_token_hash: string | null;
}

function PassCard({ pass }: { pass: PassRow }) {
  const { t } = useTranslation();
  const scannable = pass.status === "APPROVED" || pass.status === "ACTIVE";

  const qrQ = useQuery({
    queryKey: ["gate-pass-qr", pass.id],
    enabled: scannable,
    staleTime: Infinity,
    gcTime: Infinity,
    queryFn: async () => {
      const token = randomHex(24);
      const hash = sha256Hex(token);
      const { error } = await supabase
        .from("gate_passes")
        .update({ qr_token_hash: hash })
        .eq("id", pass.id);
      if (error) throw new Error(error.message);
      return { token, qrPayload: JSON.stringify({ id: pass.id, t: token }) };
    },
  });

  return (
    <Card className="mx-4 mb-3 overflow-hidden">
      <Card.Header className="flex-row items-center justify-between border-b border-border px-4 pb-3 pt-4">
        <View className="mr-2 flex-1">
          <Typography type="body-sm" weight="semibold">
            {pass.pass_number || "Pass"}
          </Typography>
          <Typography type="body-xs" color="muted" className="mt-0.5" numberOfLines={1}>
            {pass.reason}
          </Typography>
        </View>
        <PassStatusBadge status={pass.status} />
      </Card.Header>

      <Card.Body className="gap-0.5 px-4 py-3">
        <Typography type="body-xs" color="muted">
          Out: {formatDateTime(pass.out_at)} → In: {formatDateTime(pass.expected_in_at)}
        </Typography>
        {pass.destination ? (
          <Typography type="body-xs" color="muted">
            To: {pass.destination}
          </Typography>
        ) : null}
      </Card.Body>

      {scannable ? (
        <Card.Footer className="items-center border-t border-border px-4 py-4">
          {qrQ.isLoading ? (
            <GatePassQrSkeleton />
          ) : qrQ.isError ? (
            <View className="items-center gap-2">
              <Typography type="body-xs" className="text-danger">
                {t("student.gatePassQRError")}
              </Typography>
              <Button size="sm" variant="outline" onPress={() => qrQ.refetch()}>
                {t("student.gatePassQRRetry")}
              </Button>
            </View>
          ) : qrQ.data ? (
            <View className="items-center gap-3">
              <View className="rounded-xl border border-border bg-white p-3">
                <QrCode value={qrQ.data.qrPayload} size={180} />
              </View>
              <Typography type="body-xs" color="muted">
                Show this QR at the gate
              </Typography>
            </View>
          ) : null}
        </Card.Footer>
      ) : null}
    </Card>
  );
}

function RequestForm({
  studentId,
  student,
}: {
  studentId: string;
  student: { tenant_id: string; property_id: string; is_minor: boolean };
}) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [reason, setReason] = useState("");
  const [destination, setDestination] = useState("");
  const [outDate, setOutDate] = useState("");
  const [outTime, setOutTime] = useState("");
  const [inDate, setInDate] = useState("");
  const [inTime, setInTime] = useState("");

  const outAt = outDate && outTime ? `${outDate}T${outTime}:00` : "";
  const inAt = inDate && inTime ? `${inDate}T${inTime}:00` : "";
  const canSubmit = !!reason.trim() && !!outAt && !!inAt;

  const create = useMutation({
    mutationFn: async () => {
      const token = randomHex(24);
      const hash = sha256Hex(token);
      const requiresParent = student.is_minor;
      const initialStatus = requiresParent ? "PENDING_PARENT" : "PENDING_WARDEN";

      const { error } = await supabase.from("gate_passes").insert({
        tenant_id: student.tenant_id,
        property_id: student.property_id,
        student_id: studentId,
        pass_number: "",
        reason: reason.trim(),
        destination: destination.trim() || null,
        out_at: new Date(outAt).toISOString(),
        expected_in_at: new Date(inAt).toISOString(),
        status: initialStatus,
        requires_parent_approval: requiresParent,
        qr_token_hash: hash,
        qr_expires_at: new Date(inAt).toISOString(),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      setReason("");
      setDestination("");
      setOutDate("");
      setOutTime("");
      setInDate("");
      setInTime("");
      void qc.invalidateQueries({ queryKey: ["my-passes"] });
    },
  });

  return (
    <Card className="mx-4 mb-5 overflow-hidden">
      <Card.Header className="border-b border-border px-4 pb-3 pt-4">
        <Typography type="body-sm" weight="semibold">
          {t("student.gatePassNew")}
        </Typography>
      </Card.Header>
      <Card.Body className="gap-3 p-4">
        <KeyboardAwareField>
          {({ onFocus }) => (
            <TextField isRequired>
              <Label>{t("student.gatePassReason")}</Label>
              <Input
                value={reason}
                onChangeText={setReason}
                onFocus={onFocus}
                maxLength={200}
                placeholder={t("student.gatePassReasonHint")}
              />
            </TextField>
          )}
        </KeyboardAwareField>

        <KeyboardAwareField>
          {({ onFocus }) => (
            <TextField>
              <Label>
                {t("student.gatePassDest")} {t("common.optional")}
              </Label>
              <Input
                value={destination}
                onChangeText={setDestination}
                onFocus={onFocus}
                maxLength={200}
                placeholder="e.g. Home, Market"
              />
            </TextField>
          )}
        </KeyboardAwareField>

        <View className="flex-row gap-2">
          <KeyboardAwareField className="flex-1">
            {({ onFocus }) => (
              <TextField className="flex-1">
                <Label>{t("student.gatePassOutDate")}</Label>
                <Input
                  value={outDate}
                  onChangeText={setOutDate}
                  onFocus={onFocus}
                  placeholder="YYYY-MM-DD"
                  keyboardType="numbers-and-punctuation"
                />
              </TextField>
            )}
          </KeyboardAwareField>
          <KeyboardAwareField className="flex-1">
            {({ onFocus }) => (
              <TextField className="flex-1">
                <Label>{t("student.gatePassOutTime")}</Label>
                <Input
                  value={outTime}
                  onChangeText={setOutTime}
                  onFocus={onFocus}
                  placeholder="HH:MM"
                  keyboardType="numbers-and-punctuation"
                />
              </TextField>
            )}
          </KeyboardAwareField>
        </View>

        <View className="flex-row gap-2">
          <KeyboardAwareField className="flex-1">
            {({ onFocus }) => (
              <TextField className="flex-1">
                <Label>{t("student.gatePassInDate")}</Label>
                <Input
                  value={inDate}
                  onChangeText={setInDate}
                  onFocus={onFocus}
                  placeholder="YYYY-MM-DD"
                  keyboardType="numbers-and-punctuation"
                />
              </TextField>
            )}
          </KeyboardAwareField>
          <KeyboardAwareField className="flex-1">
            {({ onFocus }) => (
              <TextField className="flex-1">
                <Label>{t("student.gatePassInTime")}</Label>
                <Input
                  value={inTime}
                  onChangeText={setInTime}
                  onFocus={onFocus}
                  placeholder="HH:MM"
                  keyboardType="numbers-and-punctuation"
                />
              </TextField>
            )}
          </KeyboardAwareField>
        </View>

        {!canSubmit ? (
          <Description>
            {!reason.trim()
              ? t("student.gatePassReasonHint")
              : t("student.gatePassDateTimeHint")}
          </Description>
        ) : null}

        {create.isError ? (
          <Typography type="body-xs" className="text-danger">
            {create.error instanceof Error ? create.error.message : "Failed to create pass."}
          </Typography>
        ) : null}

        <Button
          onPress={() => create.mutate()}
          isDisabled={!canSubmit || create.isPending}
        >
          {create.isPending ? (
            <Spinner size="sm" />
          ) : (
            <Send size={16} strokeWidth={2} />
          )}
          <Button.Label>
            {create.isPending
              ? t("student.gatePassRequesting")
              : t("student.gatePassRequest")}
          </Button.Label>
        </Button>
      </Card.Body>
    </Card>
  );
}

export default function StudentGatePassScreen() {
  const { t } = useTranslation();
  const tabBarInset = useStudentTabBarInset();
  const student = useStudentSelf();
  const s = student.data;
  const studentId = s?.id ?? null;
  const passes = useMyPasses(studentId);
  const { complete: kycComplete } = useKycComplete(studentId);

  if (student.isLoading) {
    return <StudentListScreenSkeleton rows={2} tall />;
  }

  return (
    <KeyboardAwareScroll
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: tabBarInset }}
      bottomExtra={16}
    >
      <StudentScreenHeader
        title={t("student.gatePassTitle")}
        subtitle={t("student.gatePassDesc")}
      />

      {!kycComplete && studentId ? (
        <Alert status="danger" className="mx-4 mb-4">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Title>{t("student.kycBannerTitle")}</Alert.Title>
            <Alert.Description>
              Complete your KYC to request a gate pass.
            </Alert.Description>
          </Alert.Content>
        </Alert>
      ) : null}

      {kycComplete && s ? (
        <RequestForm
          studentId={s.id}
          student={{
            tenant_id: s.tenant_id,
            property_id: s.property_id,
            is_minor: s.is_minor,
          }}
        />
      ) : null}

      <View className="mb-3 px-4">
        <Typography type="body-sm" weight="semibold">
          {t("student.gatePassMyPasses")}
        </Typography>
      </View>

      {passes.isLoading ? (
        <StudentCardListSkeleton rows={2} />
      ) : (passes.data ?? []).length === 0 ? (
        <Card className="mx-4">
          <Card.Body className="items-center p-8">
            <Typography type="body-sm" color="muted">
              {t("student.gatePassEmpty")}
            </Typography>
          </Card.Body>
        </Card>
      ) : (
        (passes.data ?? []).map((p) => (
          <PassCard key={p.id} pass={p as PassRow} />
        ))
      )}
    </KeyboardAwareScroll>
  );
}
