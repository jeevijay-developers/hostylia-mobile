/**
 * Parent complaints (V2-PLAN Phase 5 step 6; web /parent/complaints =
 * ParentComplaintsScreen + ParentRaiseComplaintCard +
 * ParentComplaintDetailsSheet), built on the student complaint modules
 * (`@/features/complaints`) with the parent audience.
 *
 * Web rules kept exactly:
 * - The whole module needs the link's `can_view_complaints` (the same flag
 *   `complaints parent read` checks); raising needs `can_create_complaints`
 *   (`complaints parent insert`), otherwise a view-only note.
 * - A parent's complaint is never anonymous and carries no block / room /
 *   bed (web sends none); `created_by` is the parent, so the hostel sees who
 *   raised it.
 * - Parents have no conversation access (no `complaint_comments` parent
 *   policy): the detail explains that and offers the warden chat instead.
 * - Parents never reopen or rate (web offers neither; the guard trigger only
 *   lets the student reopen); a rating the child gave is shown read-only.
 * - Room / block only with `can_view_room_allocation`.
 *
 * Photos (B14): the picker and the detail photos exist only while the B14
 * capability is deployed (contract §5.2: hidden otherwise, so a parent
 * complaint is text-only). Uploads use the student pipeline unchanged
 * (JPEG ≤ 2 MB, `{tenant}/{property}/{complaint}/…`, `documents` row
 * PHOTO / AVAILABLE / NOT_REQUIRED without `.select()`), which is exactly the
 * shape `documents parent complaint insert` accepts.
 */
import { useRouter } from "expo-router";
import {
  CalendarDays,
  CircleCheck,
  CircleCheckBig,
  Clock,
  LayoutGrid,
  MapPin,
  MessageCircle,
  MessageCircleQuestion,
  MessageSquare,
  MessageSquareWarning,
  Star,
  TimerOff,
  type LucideIcon,
} from "lucide-react-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { View } from "react-native";

import { Button, Card, KeyValueRow, Skeleton, SkeletonCard, SkeletonListRow, Text, TonePill } from "@/design";
import { StarRow } from "@/features/complaints/components";
import {
  complaintPriorityVisual,
  isActiveComplaint,
  isComplaintOverdue,
  type ComplaintWording,
  type StudentComplaint,
} from "@/features/complaints/model";
import { isValidComplaintId, useComplaintOwner } from "@/features/complaints/queries";
import type { Formatters } from "@/lib/format";
import type { ParentChild } from "@/lib/parent";
import { parentTab } from "@/lib/routes";
import { useShellNavigate } from "@/lib/shell-navigation";
import type { StatusTone } from "@/theme/status";
import { useCSSColor, useToneColors } from "@/theme/use-theme-colors";

import { firstNameOf } from "./format";
import { useApplyOwnerSwitch, useOwnerLink } from "./owner-link";
import type { ParentScope } from "./scope";

/** The child's first name for parent wording ("Aarav's complaints"). */
export function childFirstName(child: ParentChild): string {
  return firstNameOf(child.student_name) || child.student_name;
}

export function parentComplaintWording(child: ParentChild): ComplaintWording {
  return { audience: "parent", childName: childFirstName(child) };
}

// ─── Hero state (pure) ──────────────────────────────────────────────────────

export interface ComplaintsHeroState {
  key: string;
  tone: StatusTone;
  icon: LucideIcon;
  title: string;
  description: string;
}

/**
 * The one-glance summary for a parent, most urgent first: the hostel is
 * waiting on the child → something is past its target time → being worked
 * on → all sorted → nothing raised yet.
 */
export function complaintsHeroState(
  rows: ReadonlyArray<Pick<StudentComplaint, "status" | "sla_due_at" | "sla_breached_at">>,
  name: string,
  t: TFunction,
  now: number = Date.now(),
): ComplaintsHeroState {
  const waiting = rows.filter((c) => c.status === "WAITING_FOR_STUDENT").length;
  const overdue = rows.filter((c) => isComplaintOverdue(c, now)).length;
  const active = rows.filter((c) => isActiveComplaint(c)).length;
  if (waiting > 0) {
    return {
      key: "waiting",
      tone: "warning",
      icon: MessageCircleQuestion,
      title: t("parentComplaints.summary.waitingTitle", { name }),
      description: t("parentComplaints.summary.waitingBody", { count: waiting, name }),
    };
  }
  if (overdue > 0) {
    return {
      key: "overdue",
      tone: "danger",
      icon: TimerOff,
      title: t("parentComplaints.summary.overdueTitle", { count: overdue }),
      description: t("parentComplaints.summary.overdueBody"),
    };
  }
  if (active > 0) {
    return {
      key: "active",
      tone: "info",
      icon: Clock,
      title: t("parentComplaints.summary.activeTitle", { count: active }),
      description: t("parentComplaints.summary.activeBody"),
    };
  }
  if (rows.length > 0) {
    return {
      key: "sorted",
      tone: "success",
      icon: CircleCheckBig,
      title: t("parentComplaints.summary.sortedTitle", { name }),
      description: t("parentComplaints.summary.sortedBody"),
    };
  }
  return {
    key: "empty",
    tone: "brand",
    icon: MessageSquareWarning,
    title: t("parentComplaints.summary.emptyTitle"),
    description: t("parentComplaints.summary.emptyBody", { name }),
  };
}

/** "Block A · Room 204" only with `can_view_room_allocation` (web); null otherwise. */
export function parentComplaintPlace(
  complaint: Pick<StudentComplaint, "block_name" | "room_number">,
  child: ParentChild,
  t: TFunction,
): string | null {
  if (!child.can_view_room_allocation) return null;
  const parts = [
    complaint.block_name?.trim() || null,
    complaint.room_number?.trim() ? t("parentComplaints.detail.room", { room: complaint.room_number.trim() }) : null,
  ].filter((p): p is string => !!p);
  return parts.length > 0 ? parts.join(" · ") : null;
}

// ─── Deep link: switch to the linked child that owns the complaint ─────────

/**
 * A complaint link (notification) may name a complaint of ANOTHER linked
 * child: COMPLAINT_RESOLVED_SUBMITTER has no `student_id`. Only for such a
 * link (`?owner=` token, owner-link.ts) and only once: when the read for the
 * current child came back empty (or the flag is off), the owner is read under
 * RLS (a row only comes back for a child whose complaints the parent may view)
 * and the scope switches only to a child in the linked list. An in-app push,
 * or a detail left open while the parent switches child, never switches.
 * Returns true while that lookup / switch is in flight (keep the skeleton,
 * never flash "not found").
 */
export function useSwitchToComplaintOwner({
  scope,
  child,
  complaintId,
  isMissing,
  isSettled,
}: {
  scope: ParentScope;
  child: ParentChild;
  complaintId: string | null;
  isMissing: boolean;
  /** The current child's read has finished (or was not needed). */
  isSettled: boolean;
}): boolean {
  const link = useOwnerLink();
  const canLookup = isValidComplaintId(complaintId);
  const lookupEnabled = !!link.token && isMissing && canLookup;
  const owner = useComplaintOwner(child.student_id, complaintId, lookupEnabled);
  const ownerId = lookupEnabled ? (owner.data ?? null) : null;
  const target =
    ownerId && ownerId !== child.student_id && scope.children.some((c) => c.student_id === ownerId) ? ownerId : null;
  useApplyOwnerSwitch({
    link,
    scope,
    target,
    isDone: (isSettled && !isMissing) || (isMissing && !canLookup) || owner.isSuccess || owner.isError,
  });
  return lookupEnabled && (owner.isLoading || target !== null);
}

// ─── Cards ──────────────────────────────────────────────────────────────────

export function ParentComplaintsSkeleton() {
  const { t } = useTranslation();
  return (
    <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <View className="flex-row gap-3">
        <View className="flex-1">
          <SkeletonCard lines={1} />
        </View>
        <View className="flex-1">
          <SkeletonCard lines={1} />
        </View>
        <View className="flex-1">
          <SkeletonCard lines={1} />
        </View>
      </View>
      <Skeleton className="h-10 w-full rounded-xl" />
      <View className="overflow-hidden rounded-card border border-border bg-card">
        <SkeletonListRow />
        <SkeletonListRow />
        <SkeletonListRow />
      </View>
    </View>
  );
}

function CardTitle({ icon: Icon, title, trailing }: { icon: LucideIcon; title: string; trailing?: ReactNode }) {
  const brand = useCSSColor("primary");
  return (
    <View className="flex-row items-center gap-2">
      <Icon size={18} color={brand} strokeWidth={2} />
      <Text variant="headline" className="min-w-0 flex-1">
        {title}
      </Text>
      {trailing}
    </View>
  );
}

/** Category, priority, place (flag-gated), raised, expected by / past the target time (web DataStrip + SLA pill). */
export function ParentComplaintInfoCard({
  complaint,
  child,
  fmt,
}: {
  complaint: StudentComplaint;
  child: ParentChild;
  fmt: Formatters;
}) {
  const { t } = useTranslation();
  const success = useToneColors("success");
  const priority = complaintPriorityVisual(complaint.priority);
  const place = parentComplaintPlace(complaint, child, t);
  const isOverdue = isComplaintOverdue(complaint);
  const long = (iso: string) => `${fmt.date(iso)}, ${fmt.time(iso)}`;
  const rows: Array<{
    key: string;
    icon: LucideIcon;
    label: string;
    value: string;
    trailing?: ReactNode;
    trailingA11y?: string;
  }> = [
    {
      key: "category",
      icon: LayoutGrid,
      label: t("complaints.detail.category"),
      value: complaint.category_name ?? t("complaints.filters.uncategorised"),
    },
    { key: "priority", icon: priority.icon, label: t("complaints.detail.priority"), value: t(priority.labelKey) },
  ];
  if (place) rows.push({ key: "place", icon: MapPin, label: t("complaints.detail.location"), value: place });
  rows.push({ key: "raised", icon: CalendarDays, label: t("parentComplaints.detail.raised"), value: long(complaint.created_at) });
  if (complaint.resolved_at) {
    rows.push({
      key: "resolved",
      icon: CircleCheck,
      label: t("parentComplaints.detail.resolvedOn"),
      value: long(complaint.resolved_at),
    });
  }
  if (complaint.sla_due_at && isActiveComplaint(complaint)) {
    rows.push({
      key: "due",
      icon: isOverdue ? TimerOff : Clock,
      label: t("parentComplaints.detail.expectedBy"),
      value: long(complaint.sla_due_at),
      trailingA11y: t(isOverdue ? "parentComplaints.detail.pastTarget" : "complaints.detail.onTrack"),
      trailing: (
        <View className="flex-row">
          {isOverdue ? (
            <TonePill tone="danger" icon={TimerOff} label={t("parentComplaints.detail.pastTarget")} />
          ) : (
            <TonePill tone="success" icon={CircleCheck} label={t("complaints.detail.onTrack")} />
          )}
        </View>
      ),
    });
  }
  return (
    <Card className="gap-1 p-5">
      <Text variant="headline">{t("complaints.detail.infoTitle")}</Text>
      <View>
        {rows.map((row, i) => (
          <KeyValueRow
            key={row.key}
            icon={row.icon}
            label={row.label}
            value={row.value}
            hasDivider={i > 0}
            trailing={row.trailing}
            trailingAccessibilityLabel={row.trailingA11y}
          />
        ))}
      </View>
      <View className="gap-1.5 border-t border-border pt-3">
        <Text variant="subhead" color="muted">
          {t("complaints.detail.description")}
        </Text>
        <Text variant="body" selectable>
          {complaint.description}
        </Text>
      </View>
      {complaint.resolution_summary?.trim() ? (
        <View
          className="mt-3 gap-1 rounded-xl border border-tone-success-border bg-tone-success-bg p-3"
          style={{ borderCurve: "continuous" }}
        >
          <View className="flex-row items-center gap-1.5">
            <CircleCheck size={16} color={success.fg} strokeWidth={2} />
            <Text variant="subhead" className="font-semibold text-tone-success">
              {t("parentComplaints.detail.resolution")}
            </Text>
          </View>
          <Text variant="body" selectable>
            {complaint.resolution_summary.trim()}
          </Text>
        </View>
      ) : null}
    </Card>
  );
}

/**
 * Parents cannot read the complaint conversation (no parent policy on
 * `complaint_comments`, web shows no thread): say so, and offer the warden
 * chat (Chat tab) for anything they want to add.
 */
export function ParentComplaintConversationCard({ complaint, child }: { complaint: StudentComplaint; child: ParentChild }) {
  const { t } = useTranslation();
  const router = useRouter();
  const shellNavigate = useShellNavigate();
  const name = childFirstName(child);
  const isWaiting = complaint.status === "WAITING_FOR_STUDENT";
  return (
    <Card className="gap-3 p-5">
      <CardTitle icon={MessageSquare} title={t("parentComplaints.conversation.title")} />
      <Text variant="subhead" color="muted">
        {isWaiting
          ? t("parentComplaints.conversation.waitingBody", { name })
          : t("parentComplaints.conversation.body", { name })}
      </Text>
      <Button
        label={t("parentComplaints.conversation.chat")}
        icon={MessageCircle}
        variant="secondary"
        isFullWidth
        accessibilityHint={t("parentComplaints.conversation.chatHint")}
        onPress={() => shellNavigate(parentTab.chat)}
      />
    </Card>
  );
}

const RATING_WORD_KEYS = ["", "poor", "fair", "good", "veryGood", "excellent"] as const;

/** The child's rating, read-only (web "Rated N out of 5"); nothing until rated. */
export function ParentComplaintRatingCard({ complaint, child }: { complaint: StudentComplaint; child: ParentChild }) {
  const { t } = useTranslation();
  if (complaint.rating == null) return null;
  const word = RATING_WORD_KEYS[complaint.rating] ?? "";
  return (
    <Card className="gap-2 p-5">
      <CardTitle icon={Star} title={t("parentComplaints.rating.title", { name: childFirstName(child) })} />
      <View className="flex-row flex-wrap items-center gap-2">
        <StarRow value={complaint.rating} size={28} />
        {word ? (
          <Text variant="subhead" className="font-semibold">
            {t(`complaints.rating.words.${word}`)}
          </Text>
        ) : null}
      </View>
    </Card>
  );
}
