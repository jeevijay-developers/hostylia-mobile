/**
 * Small staff complaint pieces (web ComplaintBadges + ComplaintCompactRow):
 * status / SLA pills (colour + icon + text) and one list row.
 *
 * The row: priority icon well, title, number · student · room, category ·
 * raised time; status and SLA pills on the right. Swipe right = Start
 * working, swipe left = Resolve, only when that move is open to the caller
 * (web row menu "Change status"); tap = the complaint. For a Hostel Admin
 * with B22 deployed, every complaint still being worked on also shows a
 * visible Assign / Reassign button under its pills and swipes right to the
 * same action (web row action "Assign warden", which replaced Edit: a raised
 * complaint can't be edited, CMP1), and the meta line names the assignee.
 * The row is one screen-reader element, so the button is also a custom
 * action and the hint says so.
 */
import type { TFunction } from "i18next";
import { CheckCheck, Play, UserPlus } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, IconWell, ListRow, TonePill, type SwipeAction } from "@/design";
import { complaintPriorityVisual } from "@/features/complaints/model";
import type { Formatters } from "@/lib/format";

import {
  canAssignComplaint,
  complaintPlace,
  complaintSlaVisual,
  isOpenComplaint,
  staffStatusVisual,
  statusTargets,
  type ComplaintsPermissions,
  type StaffComplaint,
  type StaffComplaintRow,
  type StaffStatusMove,
} from "../model";

export function StaffComplaintStatusPill({ status, size = "sm" }: { status: string; size?: "sm" | "md" }) {
  const { t } = useTranslation();
  const v = staffStatusVisual(status);
  return <TonePill tone={v.tone} icon={v.icon} label={t(v.labelKey)} size={size} />;
}

export function StaffComplaintPriorityPill({ priority, size = "sm" }: { priority: string; size?: "sm" | "md" }) {
  const { t } = useTranslation();
  const v = complaintPriorityVisual(priority);
  return <TonePill tone={v.tone} icon={v.icon} label={t(v.labelKey)} size={size} />;
}

export function ComplaintSlaPill({
  complaint,
  now,
  size = "sm",
}: {
  complaint: Pick<StaffComplaint, "status" | "sla_due_at" | "sla_breached_at">;
  now: number;
  size?: "sm" | "md";
}) {
  const { t } = useTranslation();
  const v = complaintSlaVisual(complaint, t, now);
  return <TonePill tone={v.tone} icon={v.icon} label={v.label} size={size} />;
}

/** "Anonymous student" / name, plus the room when this area may show it. */
export function complaintStudentLine(
  c: Pick<StaffComplaint, "is_anonymous" | "student_full_name" | "room_number" | "block_name">,
  permissions: ComplaintsPermissions,
  t: TFunction,
): string {
  const who = c.is_anonymous ? t("staffComplaints.anonymous") : (c.student_full_name ?? t("staffComplaints.noStudent"));
  const { room } = complaintPlace(permissions, c);
  return room ? `${who} · ${t("staffComplaints.room", { room })}` : who;
}

export function StaffComplaintRowView({
  row,
  permissions,
  canOverrideReopen,
  fmt,
  now,
  onOpen,
  onMove,
  onAssign,
  assigneeLabel,
}: {
  row: StaffComplaintRow;
  permissions: ComplaintsPermissions;
  canOverrideReopen: boolean;
  fmt: Formatters;
  now: number;
  onOpen: (row: StaffComplaintRow) => void;
  onMove: (row: StaffComplaintRow, target: StaffStatusMove) => void;
  /** Admin + B22: assign / reassign the warden of a complaint still being worked on. */
  onAssign?: (row: StaffComplaintRow) => void;
  /** Admin: who it is assigned to ("Unassigned", a name, "You"); omitted = not shown. */
  assigneeLabel?: string;
}) {
  const { t } = useTranslation();
  const priority = complaintPriorityVisual(row.priority);
  const status = staffStatusVisual(row.status);
  const sla = complaintSlaVisual(row, t, now);
  const isOpen = isOpenComplaint(row.status);
  const targets = statusTargets(row, permissions, canOverrideReopen);

  const start: SwipeAction | null = targets.includes("IN_PROGRESS")
    ? {
        key: "start",
        label: t("staffComplaints.actions.start"),
        icon: Play,
        tone: "info",
        onPress: (close) => {
          close();
          onMove(row, "IN_PROGRESS");
        },
      }
    : null;
  const resolve: SwipeAction | null = targets.includes("RESOLVED")
    ? {
        key: "resolve",
        label: t("staffComplaints.actions.resolve"),
        icon: CheckCheck,
        tone: "success",
        onPress: (close) => {
          close();
          onMove(row, "RESOLVED");
        },
      }
    : null;

  const assignLabel = row.assigned_to ? t("staffComplaints.assign.reassign") : t("staffComplaints.assign.assign");
  const assign: SwipeAction | null =
    onAssign && canAssignComplaint(permissions, row)
      ? {
          key: "assign",
          label: assignLabel,
          icon: UserPlus,
          tone: "brand",
          onPress: (close) => {
            close();
            onAssign(row);
          },
        }
      : null;
  const leading = [assign, start].filter((a): a is SwipeAction => a !== null);
  const hasStatusActions = start !== null || resolve !== null;
  const rowHint = assign
    ? hasStatusActions
      ? t("staffComplaints.list.rowHintAssignActions")
      : t("staffComplaints.list.rowHintAssign")
    : hasStatusActions
      ? t("staffComplaints.list.rowHintActions")
      : t("staffComplaints.list.rowHint");

  const number = row.complaint_number || t("staffComplaints.numberFallback");
  const meta = [
    row.category_name ?? t("staffComplaints.uncategorised"),
    fmt.dateTime(row.created_at),
    assigneeLabel ?? null,
  ]
    .filter(Boolean)
    .join(" · ");
  const statusLabel = t(status.labelKey);
  const priorityLabel = t(priority.labelKey);

  return (
    <ListRow
      leading={<IconWell icon={priority.icon} tone={priority.tone} size={40} />}
      title={row.title || t("staffComplaints.untitled")}
      subtitle={`${number} · ${complaintStudentLine(row, permissions, t)}`}
      meta={meta}
      trailing={
        <View className="items-end gap-1">
          <StaffComplaintStatusPill status={row.status} />
          {isOpen ? <TonePill tone={sla.tone} icon={sla.icon} label={sla.label} size="sm" /> : null}
          {assign && onAssign ? (
            <Button
              label={assignLabel}
              icon={UserPlus}
              variant="secondary"
              size="sm"
              haptic="impact"
              onPress={() => onAssign(row)}
              accessibilityLabel={
                row.assigned_to ? t("staffComplaints.assign.reassignButton") : t("staffComplaints.assign.button")
              }
            />
          ) : null}
        </View>
      }
      trailingAccessibilityLabel={[
        t("staffComplaints.a11y.priority", { priority: priorityLabel }),
        statusLabel,
        isOpen ? sla.label : null,
      ]
        .filter(Boolean)
        .join(", ")}
      onPress={() => onOpen(row)}
      accessibilityHint={rowHint}
      leadingActions={leading.length > 0 ? leading : undefined}
      trailingActions={resolve ? [resolve] : undefined}
    />
  );
}
