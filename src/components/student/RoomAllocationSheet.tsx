/**
 * Bottom sheet: current room/bed allocation + room/bed change request
 * (submitted as a complaint under category "Other").
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  BottomSheet,
  Button,
  Input,
  Label,
  Spinner,
  TextArea,
  TextField,
  Typography,
} from "heroui-native";
import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { BlurredBottomSheetOverlay } from "@/components/ui/BlurredOverlays";
import { useAppToast } from "@/hooks/use-app-toast";
import {
  useComplaintCategories,
  type StudentSelf,
} from "@/lib/student-queries";
import { supabase } from "@/lib/supabase";

type RoomAllocationSheetProps = {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  student: StudentSelf | null | undefined;
};

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-start justify-between gap-3 border-b border-border py-3">
      <Typography type="body-xs" color="muted" className="shrink-0">
        {label}
      </Typography>
      <Typography type="body-sm" weight="medium" className="flex-1 text-right">
        {value}
      </Typography>
    </View>
  );
}

export function RoomAllocationSheet({
  isOpen,
  onOpenChange,
  student,
}: RoomAllocationSheetProps) {
  const { t } = useTranslation();
  const { show } = useAppToast();
  const qc = useQueryClient();
  const categories = useComplaintCategories(student?.property_id ?? null);

  const [reason, setReason] = useState("");
  const [preferred, setPreferred] = useState("");

  const allocation = student?.allocation ?? null;
  const bed = allocation?.beds ?? null;

  const otherCategoryId = useMemo(() => {
    const match = (categories.data ?? []).find(
      (c) => c.name.trim().toLowerCase() === "other",
    );
    return match?.id ?? null;
  }, [categories.data]);

  const submit = useMutation({
    mutationFn: async () => {
      if (!student) throw new Error(t("common.errorGeneric"));
      const trimmedReason = reason.trim();
      if (!trimmedReason) throw new Error(t("student.roomSheetReasonRequired"));

      const preferredNote = preferred.trim();
      const description = preferredNote
        ? `${trimmedReason}\n\nPreferred: ${preferredNote}`
        : trimmedReason;

      const { error } = await supabase.from("complaints").insert({
        tenant_id: student.tenant_id,
        property_id: student.property_id,
        student_id: student.id,
        block_id: allocation?.block_id ?? null,
        room_id: allocation?.room_id ?? null,
        bed_id: allocation?.bed_id ?? null,
        category_id: otherCategoryId,
        title: "Room/bed change request",
        description,
        priority: "MEDIUM",
        complaint_number: "",
        sla_due_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      setReason("");
      setPreferred("");
      onOpenChange(false);
      void qc.invalidateQueries({ queryKey: ["complaints"] });
      show({
        variant: "success",
        label: t("student.roomSheetSuccessTitle"),
        description: t("student.roomSheetSuccessDesc"),
      });
    },
    onError: (error) => {
      show({
        variant: "danger",
        label: t("student.roomSheetErrorTitle"),
        description:
          error instanceof Error ? error.message : t("common.errorGeneric"),
      });
    },
  });

  const floorLabel = bed?.floors
    ? bed.floors.name ||
      (typeof bed.floors.floor_number === "number"
        ? String(bed.floors.floor_number)
        : "—")
    : "—";

  if (!isOpen) return null;

  return (
    <BottomSheet isOpen onOpenChange={onOpenChange}>
      <BottomSheet.Portal>
        <BlurredBottomSheetOverlay />
        <BottomSheet.Content>
          <BottomSheet.Close />
          <BottomSheet.Title>{t("student.roomSheetTitle")}</BottomSheet.Title>

          {!allocation ? (
            <Typography type="body-sm" color="muted" className="mt-3 mb-2">
              {t("student.roomSheetNoAllocation")}
            </Typography>
          ) : (
            <View className="mt-2">
              <DetailRow
                label={t("student.roomSheetProperty")}
                value={student?.property_name?.trim() || "—"}
              />
              <DetailRow
                label={t("student.roomSheetBlock")}
                value={bed?.blocks?.name?.trim() || "—"}
              />
              <DetailRow
                label={t("student.roomSheetFloor")}
                value={floorLabel}
              />
              <DetailRow
                label={t("student.roomSheetRoom")}
                value={bed?.rooms?.room_number?.trim() || "—"}
              />
              <DetailRow
                label={t("student.roomSheetBed")}
                value={bed?.code?.trim() || "—"}
              />
              <DetailRow
                label={t("student.roomSheetStatus")}
                value={allocation.status}
              />

              <Typography
                type="body-sm"
                weight="semibold"
                className="mt-4 mb-2"
              >
                {t("student.roomSheetRequestChange")}
              </Typography>

              <TextField className="mb-3">
                <Label>{t("student.roomSheetReasonLabel")}</Label>
                <TextArea
                  value={reason}
                  onChangeText={setReason}
                  placeholder={t("student.roomSheetReasonPlaceholder")}
                  numberOfLines={3}
                />
              </TextField>

              <TextField className="mb-4">
                <Label>{t("student.roomSheetPreferredLabel")}</Label>
                <Input
                  value={preferred}
                  onChangeText={setPreferred}
                  placeholder={t("student.roomSheetPreferredPlaceholder")}
                />
              </TextField>

              <Button
                className="w-full"
                onPress={() => submit.mutate()}
                isDisabled={submit.isPending || !reason.trim()}
              >
                {submit.isPending ? (
                  <Spinner size="sm" />
                ) : (
                  <Button.Label>
                    {submit.isPending
                      ? t("student.roomSheetSubmitting")
                      : t("student.roomSheetSubmit")}
                  </Button.Label>
                )}
              </Button>
            </View>
          )}
        </BottomSheet.Content>
      </BottomSheet.Portal>
    </BottomSheet>
  );
}
