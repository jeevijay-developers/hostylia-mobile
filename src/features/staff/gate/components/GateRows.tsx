/**
 * Gate list rows (web GateApprovalsTab cards, GateVisitorsTab, GateFeedTab and
 * the "Currently out" list), as grouped native rows. Every status is colour +
 * icon (TonePill) and is read out through `trailingAccessibilityLabel`.
 * Swipe actions are also exposed as screen-reader actions by ListRow.
 */
import { Check, LogIn, LogOut, TriangleAlert, UserRound, X } from "lucide-react-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Avatar, cx, IconWell, ListRow, ListSeparator, SkeletonListRow, TonePill, type SwipeAction } from "@/design";
import type { Formatters } from "@/lib/format";

import {
  canCheckInVisitor,
  canCheckOutVisitor,
  formatOverdue,
  isDecidablePass,
  overdueMinutes,
  passVisual,
  visitorVisual,
} from "../model";
import type { FeedRow, GatePassRow, OutRow, VisitorRow } from "../queries";

/** One row of a grouped list rendered by FlashList (rounded first / last cell). */
export function GroupedCell({ index, count, children }: { index: number; count: number; children: ReactNode }) {
  return (
    <View
      className={cx(
        "mx-4 overflow-hidden bg-card",
        index === 0 && "rounded-t-2xl",
        index === count - 1 && "rounded-b-2xl",
      )}
    >
      {index > 0 ? <ListSeparator isInset /> : null}
      {children}
    </View>
  );
}

export function SkeletonRows({ rows }: { rows: number }) {
  const { t } = useTranslation();
  return (
    <View accessible accessibilityLabel={t("common.loading")}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i}>
          {i > 0 ? <ListSeparator isInset /> : null}
          <SkeletonListRow />
        </View>
      ))}
    </View>
  );
}

function roomLine(t: ReturnType<typeof useTranslation>["t"], room: string | null): string | null {
  return room ? t("staffGate.room", { room }) : null;
}

// ─── Gate pass ──────────────────────────────────────────────────────────────

export function GatePassListRow({
  row,
  fmt,
  now,
  canDecide,
  onOpen,
  onDecide,
}: {
  row: GatePassRow;
  fmt: Formatters;
  now: number;
  canDecide: boolean;
  onOpen: (row: GatePassRow) => void;
  onDecide: (row: GatePassRow, decision: "APPROVED" | "REJECTED") => void;
}) {
  const { t } = useTranslation();
  const visual = passVisual({ status: row.status, expected_in_at: row.expectedInAt }, now);
  const label = t(visual.labelKey);
  const name = row.studentName ?? t("staffGate.student");
  const decidable = canDecide && isDecidablePass(row.status);
  const approve: SwipeAction | null = decidable
    ? {
        key: "approve",
        label: t("staffGate.actions.approve"),
        icon: Check,
        tone: "success",
        onPress: (close) => {
          close();
          onDecide(row, "APPROVED");
        },
      }
    : null;
  const reject: SwipeAction | null = decidable
    ? {
        key: "reject",
        label: t("staffGate.actions.reject"),
        icon: X,
        tone: "danger",
        onPress: (close) => {
          close();
          onDecide(row, "REJECTED");
        },
      }
    : null;
  return (
    <ListRow
      leading={<Avatar name={name} size="md" isDecorative />}
      title={name}
      subtitle={[row.passNumber, roomLine(t, row.room), row.destination ?? row.reason].filter(Boolean).join(" · ")}
      meta={t("staffGate.window", { out: fmt.dateTime(row.outAt), back: fmt.dateTime(row.expectedInAt) })}
      trailing={<TonePill tone={visual.tone} icon={visual.icon} label={label} />}
      trailingAccessibilityLabel={label}
      onPress={() => onOpen(row)}
      accessibilityHint={decidable ? t("staffGate.approvals.rowHintDecide") : t("staffGate.approvals.rowHint")}
      leadingActions={approve ? [approve] : undefined}
      trailingActions={reject ? [reject] : undefined}
    />
  );
}

// ─── Currently out ──────────────────────────────────────────────────────────

export function OutListRow({
  row,
  fmt,
  now,
  onOpen,
}: {
  row: OutRow;
  fmt: Formatters;
  now: number;
  onOpen: (row: OutRow) => void;
}) {
  const { t } = useTranslation();
  const minutes = overdueMinutes(row.expectedInAt, now);
  const overdue = row.isOverdue || minutes > 0;
  const label = overdue
    ? t("staffGate.out.overdueBy", { duration: formatOverdue(minutes, t) })
    : t("staffGate.passStatus.ACTIVE");
  const place = row.room
    ? row.bed
      ? t("staffGate.roomBed", { room: row.room, bed: row.bed })
      : t("staffGate.room", { room: row.room })
    : null;
  return (
    <ListRow
      leading={
        overdue ? (
          <IconWell icon={TriangleAlert} tone="danger" size={40} shape="circle" />
        ) : (
          <Avatar name={row.name ?? row.passNumber} size="md" isDecorative />
        )
      }
      title={row.name ?? t("staffGate.student")}
      subtitle={[row.passNumber, place].filter(Boolean).join(" · ")}
      meta={t("staffGate.out.since", { out: fmt.dateTime(row.outAt), back: fmt.dateTime(row.expectedInAt) })}
      trailing={<TonePill tone={overdue ? "danger" : "warning"} icon={overdue ? TriangleAlert : LogOut} label={label} />}
      trailingAccessibilityLabel={label}
      onPress={() => onOpen(row)}
      accessibilityHint={t("staffGate.approvals.rowHint")}
    />
  );
}

// ─── Visitors ───────────────────────────────────────────────────────────────

export function VisitorListRow({
  row,
  fmt,
  canCheck,
  onOpen,
  onCheck,
}: {
  row: VisitorRow;
  fmt: Formatters;
  canCheck: boolean;
  onOpen: (row: VisitorRow) => void;
  onCheck: (row: VisitorRow, direction: "IN" | "OUT") => void;
}) {
  const { t } = useTranslation();
  const visual = visitorVisual(row.status);
  const label = t(visual.labelKey);
  const when = row.checkedOutAt
    ? t("staffGate.visitors.outAt", { time: fmt.dateTime(row.checkedOutAt) })
    : row.checkedInAt
      ? t("staffGate.visitors.inAt", { time: fmt.dateTime(row.checkedInAt) })
      : row.expectedAt
        ? t("staffGate.visitors.expectedAt", { time: fmt.dateTime(row.expectedAt) })
        : t("staffGate.visitors.registeredAt", { time: fmt.dateTime(row.createdAt) });
  const checkIn: SwipeAction | null =
    canCheck && canCheckInVisitor(row.status)
      ? {
          key: "check-in",
          label: t("staffGate.actions.checkIn"),
          icon: LogIn,
          tone: "success",
          onPress: (close) => {
            close();
            onCheck(row, "IN");
          },
        }
      : null;
  const checkOut: SwipeAction | null =
    canCheck && canCheckOutVisitor(row.status)
      ? {
          key: "check-out",
          label: t("staffGate.actions.checkOut"),
          icon: LogOut,
          tone: "info",
          onPress: (close) => {
            close();
            onCheck(row, "OUT");
          },
        }
      : null;
  return (
    <ListRow
      leading={<Avatar name={row.name} size="md" isDecorative />}
      title={row.name}
      subtitle={[t("staffGate.visitors.host", { name: row.hostName ?? "—" }), roomLine(t, row.hostRoom)]
        .filter(Boolean)
        .join(" · ")}
      meta={`${row.purpose} · ${when}`}
      trailing={<TonePill tone={visual.tone} icon={visual.icon} label={label} />}
      trailingAccessibilityLabel={label}
      onPress={() => onOpen(row)}
      accessibilityHint={t("staffGate.visitors.rowHint")}
      leadingActions={checkIn ? [checkIn] : undefined}
      trailingActions={checkOut ? [checkOut] : undefined}
    />
  );
}

// ─── Live feed ──────────────────────────────────────────────────────────────

export function FeedListRow({
  row,
  fmt,
  onOpen,
}: {
  row: FeedRow;
  fmt: Formatters;
  onOpen?: (row: FeedRow) => void;
}) {
  const { t } = useTranslation();
  const isIn = row.direction === "IN";
  const dirLabel = isIn ? t("staffGate.feed.in") : t("staffGate.feed.out");
  const statusLabel = row.isLate ? t("staffGate.feed.late") : dirLabel;
  const name = row.name ?? (row.isVisitor ? t("staffGate.visitor") : t("staffGate.student"));
  const detail = row.isVisitor
    ? [t("staffGate.feed.visitor"), row.hostName ? t("staffGate.visitors.host", { name: row.hostName }) : null, roomLine(t, row.room)]
    : [roomLine(t, row.room), row.passNumber, row.method === "MANUAL" ? t("staffGate.feed.manual") : null];
  return (
    <ListRow
      leading={
        <IconWell
          icon={row.isVisitor ? UserRound : isIn ? LogIn : LogOut}
          tone={isIn ? "success" : "info"}
          size={40}
          shape="circle"
        />
      }
      title={name}
      subtitle={detail.filter(Boolean).join(" · ") || undefined}
      meta={`${dirLabel} · ${fmt.dateTime(row.eventAt)}`}
      trailing={
        <TonePill
          tone={row.isLate ? "danger" : isIn ? "success" : "info"}
          icon={row.isLate ? TriangleAlert : isIn ? LogIn : LogOut}
          label={statusLabel}
        />
      }
      trailingAccessibilityLabel={statusLabel}
      onPress={onOpen && row.gatePassId ? () => onOpen(row) : undefined}
    />
  );
}
