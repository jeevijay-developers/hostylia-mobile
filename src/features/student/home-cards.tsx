/**
 * Student Home cards (Phase 1 reference screen 2). Each card is a solid
 * tonal surface with one job and one tap target:
 *
 * - `RoomCard`: room · bed · block/floor, opens the allocation sheet.
 * - `DuesCard`: outstanding total (paise → ₹), invoices due, overdue pill,
 *   next due date and the Pay CTA (navigates to Fees; never pays here).
 * - `GatePassStatusCard`: the pass that matters now, or a request action.
 * - `QuickActions`: permission-gated shortcuts, two per row.
 */
import {
  BedDouble,
  CalendarClock,
  ChevronRight,
  CircleCheck,
  IndianRupee,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Button,
  Card,
  IconWell,
  Skeleton,
  SkeletonText,
  Text,
  TonePill,
} from "@/design";
import { PassStatusPill } from "@/features/gate-pass/components";
import { isOverduePass, type StudentPass } from "@/features/gate-pass/model";
import { useFormatters } from "@/lib/format";
import type { StudentSelf } from "@/lib/student-queries";
import type { StatusTone } from "@/theme/status";
import { useCSSColor } from "@/theme/use-theme-colors";

// ─── Shared bits ────────────────────────────────────────────────────────────

function CardHeading({
  icon,
  tone = "brand",
  title,
  trailing,
}: {
  icon: LucideIcon;
  tone?: StatusTone;
  title: string;
  trailing?: ReactNode;
}) {
  return (
    <View className="flex-row items-center gap-3">
      <IconWell icon={icon} tone={tone} size={36} />
      <Text variant="headline" className="min-w-0 flex-1" numberOfLines={2}>
        {title}
      </Text>
      {trailing}
    </View>
  );
}

function Chevron() {
  const color = useCSSColor("mutedForeground");
  return <ChevronRight size={18} color={color} strokeWidth={2} />;
}

// ─── Room ───────────────────────────────────────────────────────────────────

export function RoomCard({
  student,
  isLoading,
  onPress,
}: {
  student: StudentSelf | null | undefined;
  isLoading: boolean;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const bed = student?.allocation?.beds ?? null;
  const room = bed?.rooms?.room_number;
  const place = [bed?.blocks?.name, bed?.floors?.name].filter(Boolean).join(" · ");

  if (isLoading) {
    return (
      <Card className="gap-3">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-3.5 w-32" />
      </Card>
    );
  }

  return (
    <Card
      onPress={onPress}
      accessibilityHint={t("studentHome.room.hint")}
      accessibilityLabel={
        bed
          ? t("studentHome.room.a11y", { room: room ?? "—", bed: bed.code })
          : t("student.noAllocation")
      }
      className="gap-3"
    >
      <CardHeading icon={BedDouble} title={t("studentHome.room.title")} trailing={<Chevron />} />
      {bed ? (
        <View className="gap-1">
          <View className="flex-row flex-wrap items-baseline gap-x-2">
            <Text variant="title2" style={{ fontVariant: ["tabular-nums"] }}>
              {room ? t("studentHome.room.room", { room }) : t("studentHome.room.bedOnly")}
            </Text>
            <Text variant="title3" color="muted" style={{ fontVariant: ["tabular-nums"] }}>
              {t("studentHome.room.bed", { bed: bed.code })}
            </Text>
          </View>
          <Text variant="subhead" color="muted" numberOfLines={2}>
            {[student?.property_name, place].filter(Boolean).join(" · ")}
          </Text>
        </View>
      ) : (
        <Text variant="subhead" color="muted">
          {student ? t("student.noAllocation") : t("student.greetingSub")}
        </Text>
      )}
    </Card>
  );
}

// ─── Dues ───────────────────────────────────────────────────────────────────

export type DuesInvoice = {
  id: string;
  status: string;
  due_date: string | null;
  balance_paise: number;
};

export function summariseDues(invoices: readonly DuesInvoice[], todayKey: string) {
  const outstanding = invoices.filter((i) => i.balance_paise > 0 && i.status !== "VOID");
  const total = outstanding.reduce((sum, i) => sum + i.balance_paise, 0);
  const overdue = outstanding.filter(
    (i) => i.status === "OVERDUE" || (i.due_date !== null && i.due_date < todayKey),
  ).length;
  const nextDue =
    outstanding
      .map((i) => i.due_date)
      .filter((d): d is string => d !== null)
      .sort()[0] ?? null;
  return { count: outstanding.length, total, overdue, nextDue };
}

export function DuesCard({
  invoices,
  todayKey,
  isLoading,
  isError,
  onRetry,
  onPay,
}: {
  invoices: readonly DuesInvoice[];
  todayKey: string;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onPay: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const muted = useCSSColor("mutedForeground");
  const dues = summariseDues(invoices, todayKey);

  if (isLoading) {
    return (
      <Card className="gap-3">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-9 w-36 rounded-lg" />
        <Skeleton className="h-12 w-full rounded-full" />
      </Card>
    );
  }

  if (isError) {
    return (
      <Card className="gap-3">
        <CardHeading icon={IndianRupee} title={t("studentHome.dues.title")} />
        <Text variant="subhead" color="muted">
          {t("studentHome.dues.error")}
        </Text>
        <Button label={t("common.retry")} variant="outline" size="sm" onPress={onRetry} className="self-start" />
      </Card>
    );
  }

  if (dues.count === 0) {
    return (
      <Card onPress={onPay} accessibilityHint={t("studentHome.dues.openFeesHint")} className="gap-3">
        <CardHeading icon={IndianRupee} title={t("studentHome.dues.title")} trailing={<Chevron />} />
        <View className="flex-row items-center gap-2">
          <TonePill tone="success" icon={CircleCheck} label={t("studentHome.dues.allClear")} size="md" />
        </View>
        <Text variant="subhead" color="muted">
          {t("studentHome.dues.allClearBody")}
        </Text>
      </Card>
    );
  }

  return (
    <Card className="gap-4">
      <CardHeading
        icon={IndianRupee}
        tone={dues.overdue > 0 ? "danger" : "warning"}
        title={t("studentHome.dues.title")}
        trailing={
          dues.overdue > 0 ? (
            <TonePill tone="danger" icon={TriangleAlert} label={t("studentHome.dues.overdue", { count: dues.overdue })} />
          ) : null
        }
      />
      <View className="gap-1">
        <Text variant="caption1" color="muted" className="font-medium uppercase tracking-wide">
          {t("studentHome.dues.outstanding")}
        </Text>
        <Text
          variant="largeTitle"
          className="tracking-tight"
          style={{ fontVariant: ["tabular-nums"] }}
          numberOfLines={1}
          adjustsFontSizeToFit
          accessibilityLabel={t("studentHome.dues.a11yTotal", { amount: fmt.money(dues.total) })}
        >
          {fmt.money(dues.total)}
        </Text>
        <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
          <Text variant="footnote" color="muted">
            {t("studentHome.dues.invoices", { count: dues.count })}
          </Text>
          {dues.nextDue ? (
            <View className="flex-row items-center gap-1">
              <CalendarClock size={13} color={muted} strokeWidth={2} />
              <Text variant="footnote" color="muted">
                {t("studentHome.dues.nextDue", { date: fmt.dayMonth(dues.nextDue) })}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      <Button
        label={t("studentHome.dues.pay")}
        icon={IndianRupee}
        size="lg"
        isFullWidth
        haptic="impact"
        onPress={onPay}
        accessibilityHint={t("studentHome.dues.payHint")}
      />
    </Card>
  );
}

// ─── Gate pass ──────────────────────────────────────────────────────────────

export function GatePassStatusCard({
  pass,
  isLoading,
  canRequest,
  timeZone,
  onOpen,
  onRequest,
}: {
  pass: StudentPass | null;
  isLoading: boolean;
  canRequest: boolean;
  /** Property timezone: pass times on the hostel's clock. */
  timeZone?: string;
  onOpen: () => void;
  onRequest: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters(timeZone);

  if (isLoading) {
    return (
      <Card className="gap-3">
        <Skeleton className="h-4 w-28" />
        <SkeletonText lines={2} />
      </Card>
    );
  }

  if (!pass) {
    return (
      <Card className="gap-3">
        <CardHeading icon={CalendarClock} title={t("studentHome.pass.title")} />
        <Text variant="subhead" color="muted">
          {t("studentHome.pass.none")}
        </Text>
        {canRequest ? (
          <Button
            label={t("gatePass.requestCta")}
            variant="secondary"
            size="md"
            onPress={onRequest}
            className="self-start"
          />
        ) : null}
      </Card>
    );
  }

  const overdue = isOverduePass(pass);
  const timeLine =
    pass.status === "ACTIVE"
      ? t(overdue ? "studentHome.pass.wasDue" : "studentHome.pass.backBy", { time: fmt.dateTime(pass.expected_in_at) })
      : pass.status === "APPROVED"
        ? t("studentHome.pass.leaveFrom", { time: fmt.dateTime(pass.out_at) })
        : t("studentHome.pass.requestedFor", { time: fmt.dateTime(pass.out_at) });

  return (
    <Card onPress={onOpen} accessibilityHint={t("studentHome.pass.hint")} className="gap-3">
      <CardHeading
        icon={CalendarClock}
        tone={overdue ? "danger" : "brand"}
        title={t("studentHome.pass.title")}
        trailing={<Chevron />}
      />
      <View className="flex-row flex-wrap items-center gap-2">
        <PassStatusPill pass={pass} size="md" />
        <Text variant="subhead" className="font-semibold" numberOfLines={1}>
          {pass.pass_number || pass.reason}
        </Text>
      </View>
      <Text variant="subhead" color="muted">
        {timeLine}
      </Text>
    </Card>
  );
}

// ─── Quick actions ──────────────────────────────────────────────────────────

export type QuickAction = {
  key: string;
  label: string;
  icon: LucideIcon;
  tone: StatusTone;
  onPress: () => void;
};

export function QuickActions({ actions }: { actions: readonly QuickAction[] }) {
  if (actions.length === 0) return null;
  return (
    <View className="flex-row flex-wrap" style={{ marginHorizontal: -6 }}>
      {actions.map((action) => (
        <View key={action.key} className="w-1/2" style={{ padding: 6 }}>
          <Card onPress={action.onPress} className="min-h-24 justify-between gap-3" accessibilityLabel={action.label}>
            <IconWell icon={action.icon} tone={action.tone} size={40} />
            <Text variant="subhead" className="font-semibold" numberOfLines={2}>
              {action.label}
            </Text>
          </Card>
        </View>
      ))}
    </View>
  );
}
