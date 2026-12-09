/**
 * Assign / reassign a warden (web ComplaintStatusDialog "Assign complaint",
 * Hostel Admin only), as a bottom sheet over B22 `fn_admin_update_complaint`
 * with `{ assigned_to }`:
 * - Open / Reopened → the server moves it to Assigned; any other open status
 *   keeps its status and only the warden changes (web saveAdminComplaint).
 * - The list is the property's wardens who take complaints and cover the
 *   complaint's block (web wardensForBlock = the server's assignee rule), so
 *   the sheet never offers someone the RPC would refuse.
 * - Names come from the staff roster (property_staff); a warden without a
 *   linked roster row shows a numbered label (profiles are self-only).
 * - Nothing is optimistic. The sheet stays open on failure with the error
 *   inline; "not deployed" offers Continue on web (contract §5.2 B22).
 * - Only the assignee changes: a raised complaint's content is read-only
 *   (CMP1), which the footnote says.
 */
import { CircleAlert, CircleCheck, Circle, Lock, UserCheck, UserX } from "lucide-react-native";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Avatar,
  Banner,
  Button,
  Card,
  EmptyState,
  ListRow,
  ListSeparator,
  Sheet,
  SheetScrollView,
  SkeletonListRow,
  Text,
  useNotify,
} from "@/design";
import { useCSSColor } from "@/theme/use-theme-colors";

import {
  isOpenComplaint,
  staffComplaintErrorKey,
  staffStatusVisual,
  wardenDisplayName,
  wardensForBlock,
  type AssignableWarden,
  type StaffComplaint,
} from "../model";
import { useAdminUpdateComplaint } from "../mutations";

export interface AssignSheetQuery {
  data: readonly AssignableWarden[] | undefined;
  isLoading: boolean;
  isError: boolean;
  refetch: () => unknown;
}

export function ComplaintAssignSheet({
  complaint,
  wardens,
  selfId,
  onClose,
  onOpenWeb,
}: {
  /** The complaint to assign; null = closed. */
  complaint: Pick<StaffComplaint, "id" | "complaint_number" | "title" | "status" | "block_id" | "assigned_to"> | null;
  wardens: AssignSheetQuery;
  selfId: string | null;
  onClose: () => void;
  /** Web hand-off (B22 not deployed, or no warden covers the block). */
  onOpenWeb: () => void;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const brand = useCSSColor("primary");
  const muted = useCSSColor("mutedForeground");
  const update = useAdminUpdateComplaint();
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<{ key: string } | null>(null);

  useEffect(() => {
    if (complaint) {
      setPicked(complaint.assigned_to);
      setError(null);
    }
  }, [complaint]);

  const all = wardens.data ?? [];
  const options = useMemo(
    () => (complaint ? wardensForBlock(all, complaint.block_id) : []),
    [all, complaint],
  );
  const nameOf = (w: AssignableWarden) => wardenDisplayName(w, all, selfId, t);
  const hasUnnamed = options.some((w) => !w.name?.trim() && w.userId !== selfId);

  const isBusy = update.isPending;
  const isReassign = !!complaint?.assigned_to;
  const isUnchanged = !!complaint && picked === complaint.assigned_to;
  const moves = complaint && (complaint.status === "OPEN" || complaint.status === "REOPENED");

  const close = () => {
    if (!isBusy) onClose();
  };

  const submit = () => {
    if (!complaint || isBusy) return;
    if (!picked) {
      setError({ key: "staffComplaints.errors.assigneeRequired" });
      return;
    }
    if (isUnchanged) {
      onClose();
      return;
    }
    setError(null);
    const chosen = options.find((w) => w.userId === picked);
    update.mutate(
      { complaintId: complaint.id, patch: { assigned_to: picked } },
      {
        onSuccess: () => {
          notify.success(
            t("staffComplaints.assign.done", { name: chosen ? nameOf(chosen) : t("staffComplaints.wardens.unnamed") }),
          );
          onClose();
        },
        onError: (e) => setError({ key: staffComplaintErrorKey(e, "staffComplaints.errors.generic") }),
      },
    );
  };

  const isNotDeployed = error?.key === "staffComplaints.errors.notDeployed";
  const statusLabel = complaint ? t(staffStatusVisual(complaint.status).labelKey) : "";

  let list;
  if (wardens.isLoading) {
    list = (
      <View accessible accessibilityLabel={t("common.loading")}>
        <SkeletonListRow />
        <ListSeparator isInset />
        <SkeletonListRow />
      </View>
    );
  } else if (wardens.isError && !wardens.data) {
    list = (
      <EmptyState
        icon={CircleAlert}
        tone="danger"
        title={t("staffComplaints.errors.loadWardens")}
        action={{ label: t("common.retry"), onPress: () => void wardens.refetch() }}
        isCompact
      />
    );
  } else if (options.length === 0) {
    list = (
      <EmptyState
        icon={UserX}
        title={t("staffComplaints.assign.noneTitle")}
        description={t("staffComplaints.assign.noneBody")}
        action={{ label: t("staffComplaints.assign.manageStaffOnWeb"), onPress: onOpenWeb }}
        isCompact
      />
    );
  } else {
    list = options.map((w, i) => {
      const name = nameOf(w);
      const isSelected = picked === w.userId;
      const isCurrent = complaint?.assigned_to === w.userId;
      const scope = w.blockId
        ? t("staffComplaints.wardens.block", { block: w.blockName ?? t("staffComplaints.wardens.oneBlock") })
        : t("staffComplaints.wardens.allBlocks");
      const subtitle = [w.designation, scope].filter(Boolean).join(" · ");
      return (
        <View key={w.userId}>
          {i > 0 ? <ListSeparator isInset /> : null}
          <ListRow
            leading={<Avatar name={name} size="sm" isDecorative />}
            title={name}
            subtitle={subtitle}
            meta={isCurrent ? t("staffComplaints.assign.current") : undefined}
            trailing={
              isSelected ? (
                <CircleCheck size={22} color={brand} strokeWidth={2.2} />
              ) : (
                <Circle size={22} color={muted} strokeWidth={1.8} />
              )
            }
            trailingAccessibilityLabel={isSelected ? t("staffComplaints.assign.selected") : undefined}
            accessibilityLabel={[name, subtitle, isCurrent ? t("staffComplaints.assign.current") : null]
              .filter(Boolean)
              .join(", ")}
            accessibilityHint={t("staffComplaints.assign.rowHint")}
            isDisabled={isBusy}
            onPress={() => {
              setPicked(w.userId);
              if (error) setError(null);
            }}
          />
        </View>
      );
    });
  }

  return (
    <Sheet
      isOpen={complaint !== null}
      onOpenChange={(open) => {
        if (!open) close();
      }}
      title={isReassign ? t("staffComplaints.assign.reassignTitle") : t("staffComplaints.assign.title")}
      description={complaint ? `${complaint.complaint_number} · ${complaint.title}` : undefined}
      snapPoints={["75%"]}
      hasCloseButton={!isBusy}
      footer={
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button label={t("common.cancel")} variant="secondary" isFullWidth isDisabled={isBusy} onPress={close} />
          </View>
          <View className="flex-1">
            <Button
              label={isReassign ? t("staffComplaints.assign.reassign") : t("staffComplaints.assign.assign")}
              icon={UserCheck}
              isFullWidth
              isLoading={isBusy}
              isDisabled={options.length === 0 || !picked || isNotDeployed}
              haptic="impact"
              onPress={submit}
            />
          </View>
        </View>
      }
    >
      <SheetScrollView contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
        {complaint && isOpenComplaint(complaint.status) ? (
          <Text variant="subhead" color="muted">
            {moves ? t("staffComplaints.assign.bodyMoves") : t("staffComplaints.assign.bodyKeeps", { status: statusLabel })}
          </Text>
        ) : null}
        <Card padded={false} surface="secondary">
          {list}
        </Card>
        {hasUnnamed ? (
          <Text variant="footnote" color="muted">
            {t("staffComplaints.assign.namesNote")}
          </Text>
        ) : null}
        {error ? (
          <Banner
            tone="danger"
            icon={CircleAlert}
            description={t(error.key)}
            action={
              isNotDeployed
                ? { label: t("staffComplaints.detail.manageOnWeb"), onPress: onOpenWeb }
                : undefined
            }
          />
        ) : null}
        {isNotDeployed ? null : (
          <View className="flex-row items-center gap-2 px-1">
            <Lock size={14} color={muted} strokeWidth={2} />
            <Text variant="footnote" color="muted" className="flex-1">
              {t("staffComplaints.assign.readOnlyNote")}
            </Text>
          </View>
        )}
      </SheetScrollView>
    </Sheet>
  );
}
