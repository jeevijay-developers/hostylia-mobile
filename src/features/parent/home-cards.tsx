/**
 * Parent Home cards (Phase 5). Solid tonal surfaces, one job and one tap
 * target each; status is always colour + icon + text.
 *
 * - `ChildHeroCard`: photo (signed URL) with the live in/out ring + badge,
 *   name, ID, the live status line, status / KYC / stay pills,
 *   Hostel · Block · Room strip (only with `can_view_room_allocation`), and
 *   the child switch when more than one child is linked.
 * - `AttendanceTodayTile`, `GatePassTile`, `ComplaintsTile`: compact two-up
 *   tiles (an odd last one spans the row, laid out horizontally).
 * - `FeesDueCard`: outstanding (paise → ₹), overdue pill, next due, Pay CTA
 *   (navigates to Fees; paying happens there and is confirmed only by the
 *   Razorpay webhook).
 * - `AlertsStrip`: only what no card on screen already shows (unread chat,
 *   a complaint waiting for the child, leave today), two at most + "N more".
 */
import {
  BedDouble,
  Building2,
  CalendarCheck,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  Clock,
  DoorOpen,
  Hourglass,
  IndianRupee,
  Layers,
  MessageSquareWarning,
  ShieldAlert,
  ShieldCheck,
  ShieldQuestion,
  TimerOff,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react-native";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View, useWindowDimensions } from "react-native";
import Animated from "react-native-reanimated";

import {
  Avatar,
  Banner,
  Button,
  Card,
  cx,
  Eyebrow,
  fadeIn,
  IconWell,
  layoutTransition,
  MetricStrip,
  Skeleton,
  SkeletonText,
  StatusBadge,
  Text,
  TonePill,
  haptics,
  type MetricStripItem,
} from "@/design";
import { attendanceVisual, formatPct, type AttendanceDay, type AttendanceMonthSummary } from "@/features/attendance/model";
import { isActiveComplaint, isComplaintOverdue, type StudentComplaint } from "@/features/complaints/model";
import { PassStatusPill } from "@/features/gate-pass/components";
import { isPendingPass, passVisual, type StudentPass } from "@/features/gate-pass/model";
import { summariseDues, type DuesInvoice } from "@/features/student/home-cards";
import { useAvatarUrl } from "@/lib/avatar";
import { APP_LOCALE, useFormatters } from "@/lib/format";
import type { ParentChild } from "@/lib/parent";
import { toneSpecs, type StatusTone } from "@/theme/status";
import { useCSSColor, useToneColors } from "@/theme/use-theme-colors";

import { ChildSwitchChip } from "./ChildContextBar";
import { childBlockValue, childRoomValue } from "./format";
import type { ChildKycState } from "./queries";

// ─── Shared ─────────────────────────────────────────────────────────────────

function Chevron() {
  const color = useCSSColor("mutedForeground");
  return <ChevronRight size={18} color={color} strokeWidth={2} />;
}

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

// ─── Hero ───────────────────────────────────────────────────────────────────

const KYC_VISUAL: Record<ChildKycState, { tone: StatusTone; icon: LucideIcon; key: string }> = {
  verified: { tone: "success", icon: ShieldCheck, key: "parentHome.hero.kyc.verified" },
  review: { tone: "warning", icon: Hourglass, key: "parentHome.hero.kyc.review" },
  rejected: { tone: "danger", icon: ShieldAlert, key: "parentHome.hero.kyc.rejected" },
  none: { tone: "neutral", icon: ShieldQuestion, key: "parentHome.hero.kyc.none" },
};

/** Stay stage from the open allocation (web allocation statuses). */
function stayVisual(status: string | null): { tone: StatusTone; icon: LucideIcon; key: string } | null {
  switch (status) {
    case "ACTIVE":
      return { tone: "success", icon: BedDouble, key: "parentHome.hero.stay.active" };
    case "NOTICE_GIVEN":
      return { tone: "warning", icon: DoorOpen, key: "parentHome.hero.stay.notice" };
    case "PENDING_AGREEMENT":
    case "PENDING_PAYMENT":
      return { tone: "info", icon: CalendarClock, key: "parentHome.hero.stay.joining" };
    default:
      return null;
  }
}

export type ChildHeroLive = {
  tone: StatusTone;
  icon: LucideIcon;
  /** "Aarav is in the hostel". */
  title: string;
  /** "Since 9:10 pm" / "You'll see when …". */
  detail: string | null;
};

/** Ring + badge colour per live tone (literal classes for the scanner). */
const RING_CLASS: Record<StatusTone, string> = {
  success: "border-tone-success-border",
  warning: "border-tone-warning-border",
  danger: "border-tone-danger-border",
  info: "border-tone-info-border",
  neutral: "border-tone-neutral-border",
  brand: "border-tone-brand-border",
};

/** Photo with the live status as a tone ring and a small icon badge. */
function HeroAvatar({ child, live }: { child: ParentChild; live: ChildHeroLive | null }) {
  const photoUri = useAvatarUrl(child.photo_path);
  const badge = useToneColors(live?.tone ?? "neutral");
  const Icon = live?.icon;
  return (
    <View className="self-start">
      <View
        className={cx("rounded-full border-4", live ? RING_CLASS[live.tone] : "border-card")}
        style={{ borderCurve: "continuous" }}
      >
        <Avatar name={child.student_name} uri={photoUri} cacheKey={child.photo_path} size="xl" isDecorative />
      </View>
      {live && Icon ? (
        <Animated.View
          key={live.tone}
          entering={fadeIn}
          style={{ position: "absolute", bottom: 0, right: 0 }}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <View className={cx("rounded-full border-2 border-card p-1.5", toneSpecs[live.tone].className.bg)}>
            <Icon size={14} color={badge.fg} strokeWidth={2.4} />
          </View>
        </Animated.View>
      ) : null}
    </View>
  );
}

/**
 * The child hero: who, where, and — when gate activity is shared — the live
 * in/out state, shown once here at the top (ring + badge on the photo and a
 * status line under the name). Below 1.3× text the photo sits beside the
 * name; at larger sizes it stacks above it so long names wrap
 * naturally. Switch sits under the name, never squeezing it.
 */
export function ChildHeroCard({
  child,
  kyc,
  live,
  canSwitch,
}: {
  child: ParentChild;
  /** null = not shared (`can_view_documents` off) or still loading. */
  kyc: ChildKycState | null;
  /** Live in/out (null = gate activity not shared, or still loading). */
  live: ChildHeroLive | null;
  canSwitch: boolean;
}) {
  const { t } = useTranslation();
  const { fontScale } = useWindowDimensions();
  const isStacked = fontScale >= 1.3;
  const liveColors = useToneColors(live?.tone ?? "neutral");
  const stay = stayVisual(child.allocation_status);
  const kycVisual = kyc ? KYC_VISUAL[kyc] : null;

  const strip: MetricStripItem[] = child.can_view_room_allocation
    ? [
        { key: "hostel", icon: Building2, label: t("parentHome.hero.hostel"), value: child.property_name || null },
        { key: "block", icon: Layers, label: t("parentHome.hero.block"), value: childBlockValue(child) },
        { key: "room", icon: BedDouble, label: t("parentHome.hero.room"), value: childRoomValue(child, t) },
      ]
    : [{ key: "hostel", icon: Building2, label: t("parentHome.hero.hostel"), value: child.property_name || null }];

  const LiveIcon = live?.icon;

  return (
    <Card className="gap-4 p-5">
      <View className={isStacked ? "gap-3" : "flex-row items-center gap-4"}>
        <HeroAvatar child={child} live={live} />
        <View className={cx("min-w-0 gap-1", !isStacked && "flex-1")}>
          <Text variant="title2" className="tracking-tight" accessibilityRole="header">
            {child.student_name}
          </Text>
          {child.admission_number ? (
            <Text variant="footnote" color="muted" accessibilityLabel={t("parentHome.hero.admissionA11y", { id: child.admission_number })}>
              {t("parentHome.hero.admission", { id: child.admission_number })}
            </Text>
          ) : null}
          {live && LiveIcon ? (
            <Animated.View
              key={`${live.tone}-${live.title}`}
              entering={fadeIn}
              layout={layoutTransition}
              style={{ marginTop: 4, gap: 2 }}
              accessible
              accessibilityLabel={[live.title, live.detail].filter(Boolean).join(", ")}
            >
              <View className="flex-row items-center gap-1.5">
                <LiveIcon size={16} color={liveColors.fg} strokeWidth={2.2} />
                <Text
                  variant="headline"
                  className={cx("min-w-0 flex-1", live.tone === "danger" && toneSpecs.danger.className.text)}
                >
                  {live.title}
                </Text>
              </View>
              {live.detail ? (
                <Text variant="subhead" color="muted">
                  {live.detail}
                </Text>
              ) : null}
            </Animated.View>
          ) : null}
          {canSwitch ? (
            <View className="mt-1 flex-row">
              <ChildSwitchChip child={child} />
            </View>
          ) : null}
        </View>
      </View>

      {child.status || kycVisual || stay ? (
        <View className="flex-row flex-wrap gap-2">
          {child.status ? <StatusBadge status={child.status} size="md" /> : null}
          {stay ? <TonePill tone={stay.tone} icon={stay.icon} label={t(stay.key)} size="md" /> : null}
          {kycVisual ? <TonePill tone={kycVisual.tone} icon={kycVisual.icon} label={t(kycVisual.key)} size="md" /> : null}
        </View>
      ) : null}

      <MetricStrip items={strip} emptyLabel={t("parentHome.hero.notAllocated")} />
    </Card>
  );
}

// ─── Two-up tiles ───────────────────────────────────────────────────────────

/**
 * One Home stat tile. Square-ish in the two-up grid; `isWide` (an odd last
 * tile spanning the row, web ParentHomeStatTiles `col-span-2`) lays the same
 * content out horizontally so a full-width tile never looks empty.
 */
function HomeTile({
  icon,
  tone,
  label,
  isLoading,
  isError,
  onRetry,
  onPress,
  hint,
  a11y,
  isWide = false,
  children,
}: {
  icon: LucideIcon;
  tone: StatusTone;
  label: string;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onPress: () => void;
  hint: string;
  a11y: string;
  isWide?: boolean;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  if (isWide) {
    if (isLoading) {
      return (
        <Card className="flex-row items-center gap-3" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
          <Skeleton className="h-9 w-9 rounded-xl" />
          <View className="flex-1 gap-2">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-5 w-32 rounded-lg" />
          </View>
        </Card>
      );
    }
    if (isError) {
      return (
        <Card className="flex-row items-center gap-3">
          <IconWell icon={icon} tone="neutral" size={36} />
          <View className="min-w-0 flex-1 gap-0.5">
            <Text variant="subhead" className="font-semibold" numberOfLines={2}>
              {label}
            </Text>
            <Text variant="footnote" color="muted">
              {t("parentHome.tileError")}
            </Text>
          </View>
          <Button label={t("common.retry")} variant="ghost" size="sm" onPress={onRetry} />
        </Card>
      );
    }
    return (
      <Card onPress={onPress} accessibilityLabel={a11y} accessibilityHint={hint} className="flex-row items-center gap-3">
        <IconWell icon={icon} tone={tone} size={40} />
        <View className="min-w-0 flex-1 gap-1.5">
          <Text variant="footnote" color="muted" className="font-medium" numberOfLines={1}>
            {label}
          </Text>
          {children}
        </View>
        <Chevron />
      </Card>
    );
  }
  if (isLoading) {
    return (
      <Card className="min-h-36 gap-3">
        <Skeleton className="h-9 w-9 rounded-xl" />
        <Skeleton className="h-5 w-24 rounded-lg" />
        <Skeleton className="h-3.5 w-20" />
      </Card>
    );
  }
  if (isError) {
    return (
      <Card className="min-h-36 gap-2">
        <IconWell icon={icon} tone="neutral" size={36} />
        <Text variant="subhead" className="font-semibold" numberOfLines={2}>
          {label}
        </Text>
        <Text variant="footnote" color="muted">
          {t("parentHome.tileError")}
        </Text>
        <Button label={t("common.retry")} variant="ghost" size="sm" onPress={onRetry} className="self-start" />
      </Card>
    );
  }
  return (
    <Card onPress={onPress} accessibilityLabel={a11y} accessibilityHint={hint} className="min-h-36 gap-2">
      <View className="flex-row items-start justify-between">
        <IconWell icon={icon} tone={tone} size={36} />
        <Chevron />
      </View>
      <Text variant="footnote" color="muted" className="font-medium" numberOfLines={1}>
        {label}
      </Text>
      {children}
    </Card>
  );
}

export function AttendanceTodayTile({
  today,
  month,
  isLoading,
  isError,
  onRetry,
  onPress,
  isWide = false,
}: {
  today: AttendanceDay | undefined;
  month: AttendanceMonthSummary | null | undefined;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onPress: () => void;
  isWide?: boolean;
}) {
  const { t } = useTranslation();
  const visual = today?.status ? attendanceVisual(today.status) : null;
  const statusLabel = visual ? t(visual.labelKey) : t("parentHome.attendance.notMarked");
  const pct =
    month && month.markedDays > 0 && month.attendancePct !== null
      ? t("parentHome.attendance.month", { pct: formatPct(month.attendancePct, APP_LOCALE) })
      : t("parentHome.attendance.monthNone");
  return (
    <HomeTile
      icon={CalendarCheck}
      tone="success"
      label={t("parentHome.attendance.title")}
      isLoading={isLoading}
      isError={isError}
      onRetry={onRetry}
      onPress={onPress}
      hint={t("parentHome.attendance.hint")}
      a11y={`${t("parentHome.attendance.title")}, ${statusLabel}, ${pct}`}
      isWide={isWide}
    >
      <TonePill
        tone={visual?.tone ?? "neutral"}
        icon={visual?.icon ?? CircleDashed}
        label={statusLabel}
        size="md"
        className="self-start"
      />
      <Text variant="caption1" color="muted" numberOfLines={2}>
        {pct}
      </Text>
    </HomeTile>
  );
}

export function GatePassTile({
  pass,
  isLoading,
  isError,
  onRetry,
  onPress,
  timeZone,
  isWide = false,
}: {
  pass: StudentPass | null;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onPress: () => void;
  timeZone: string | null;
  isWide?: boolean;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters(timeZone);
  const caption = !pass
    ? t("parentHome.pass.none")
    : pass.status === "ACTIVE"
      ? t("parentHome.pass.backBy", { time: fmt.dateTime(pass.expected_in_at) })
      : pass.status === "APPROVED"
        ? t("parentHome.pass.leaves", { time: fmt.dateTime(pass.out_at) })
        : isPendingPass(pass.status)
          ? t("parentHome.pass.awaiting")
          : t("parentHome.pass.latest", { time: fmt.dayMonth(pass.out_at) });
  // The pill's words (same source as PassStatusPill), so "Overdue" / "Rejected" is heard.
  const statusLabel = pass ? t(passVisual(pass).labelKey) : t("parentHome.pass.noneShort");
  return (
    <HomeTile
      icon={DoorOpen}
      tone="info"
      label={t("parentHome.pass.title")}
      isLoading={isLoading}
      isError={isError}
      onRetry={onRetry}
      onPress={onPress}
      hint={t("parentHome.pass.hint")}
      a11y={[t("parentHome.pass.title"), statusLabel, caption].join(", ")}
      isWide={isWide}
    >
      {pass ? (
        <View className="flex-row">
          <PassStatusPill pass={pass} size="md" />
        </View>
      ) : (
        <TonePill tone="neutral" icon={CircleCheck} label={t("parentHome.pass.noneShort")} size="md" className="self-start" />
      )}
      <Text variant="caption1" color="muted" numberOfLines={2}>
        {caption}
      </Text>
    </HomeTile>
  );
}

/**
 * Complaints about the child (web ParentHomeStatTiles ComplaintsTile, same
 * read as the Complaints list: `v_complaints_feed`, RLS parent read with
 * `can_view_complaints`). Pill = open + in-progress count (danger with a
 * timer when one is past its target time, warning otherwise, success when
 * none); caption says what that means.
 */
export function ComplaintsTile({
  complaints,
  isLoading,
  isError,
  onRetry,
  onPress,
  now,
  isWide = false,
}: {
  complaints: ReadonlyArray<Pick<StudentComplaint, "status" | "sla_due_at" | "sla_breached_at">>;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onPress: () => void;
  now: number;
  isWide?: boolean;
}) {
  const { t } = useTranslation();
  const open = complaints.filter((c) => isActiveComplaint(c)).length;
  const overdue = complaints.filter((c) => isComplaintOverdue(c, now)).length;
  const pill: { tone: StatusTone; icon: LucideIcon; label: string } =
    open === 0
      ? { tone: "success", icon: CircleCheck, label: t("parentHome.complaints.noneOpen") }
      : { tone: overdue > 0 ? "danger" : "warning", icon: overdue > 0 ? TimerOff : Clock, label: t("parentHome.complaints.open", { count: open }) };
  const caption =
    overdue > 0
      ? t("parentHome.complaints.overdue", { count: overdue })
      : open > 0
        ? t("parentHome.complaints.active")
        : complaints.length > 0
          ? t("parentHome.complaints.clear")
          : t("parentHome.complaints.never");
  return (
    <HomeTile
      icon={MessageSquareWarning}
      tone="warning"
      label={t("parentHome.complaints.title")}
      isLoading={isLoading}
      isError={isError}
      onRetry={onRetry}
      onPress={onPress}
      hint={t("parentHome.complaints.hint")}
      a11y={[t("parentHome.complaints.title"), pill.label, caption].join(", ")}
      isWide={isWide}
    >
      <TonePill tone={pill.tone} icon={pill.icon} label={pill.label} size="md" className="self-start" />
      <Text variant="caption1" color="muted" numberOfLines={2}>
        {caption}
      </Text>
    </HomeTile>
  );
}

// ─── Fees ───────────────────────────────────────────────────────────────────

export function FeesDueCard({
  invoices,
  todayKey,
  canPay,
  isLoading,
  isError,
  onRetry,
  onOpen,
  onPay,
}: {
  invoices: readonly DuesInvoice[];
  todayKey: string;
  canPay: boolean;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onOpen: () => void;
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
        <CardHeading icon={IndianRupee} title={t("parentHome.fees.title")} />
        <Text variant="subhead" color="muted">
          {t("parentHome.fees.error")}
        </Text>
        <Button label={t("common.retry")} variant="outline" size="sm" onPress={onRetry} className="self-start" />
      </Card>
    );
  }
  if (dues.count === 0) {
    return (
      <Card onPress={onOpen} accessibilityHint={t("parentHome.fees.openHint")} className="gap-3">
        <CardHeading icon={IndianRupee} tone="success" title={t("parentHome.fees.title")} trailing={<Chevron />} />
        <View className="flex-row">
          <TonePill tone="success" icon={CircleCheck} label={t("parentHome.fees.allClear")} size="md" />
        </View>
        <Text variant="subhead" color="muted">
          {t("parentHome.fees.allClearBody")}
        </Text>
      </Card>
    );
  }
  return (
    <Card className="gap-4">
      <Pressable onPress={onOpen} accessibilityRole="button" accessibilityHint={t("parentHome.fees.openHint")}>
        <CardHeading
          icon={IndianRupee}
          tone={dues.overdue > 0 ? "danger" : "warning"}
          title={t("parentHome.fees.title")}
          trailing={
            dues.overdue > 0 ? (
              <TonePill tone="danger" icon={TriangleAlert} label={t("parentHome.fees.overdue", { count: dues.overdue })} />
            ) : (
              <Chevron />
            )
          }
        />
      </Pressable>
      <View className="gap-1">
        <Eyebrow>{t("parentHome.fees.outstanding")}</Eyebrow>
        <Text
          variant="largeTitle"
          className="tracking-tight"
          style={{ fontVariant: ["tabular-nums"] }}
          numberOfLines={1}
          adjustsFontSizeToFit
          accessibilityLabel={t("parentHome.fees.a11yTotal", { amount: fmt.money(dues.total) })}
        >
          {fmt.money(dues.total)}
        </Text>
        <View className="flex-row flex-wrap items-center gap-x-3 gap-y-1">
          <Text variant="footnote" color="muted">
            {t("parentHome.fees.invoices", { count: dues.count })}
          </Text>
          {dues.nextDue ? (
            <View className="flex-row items-center gap-1">
              <CalendarClock size={13} color={muted} strokeWidth={2} />
              <Text variant="footnote" color="muted">
                {t("parentHome.fees.nextDue", { date: fmt.dayMonth(dues.nextDue) })}
              </Text>
            </View>
          ) : null}
        </View>
      </View>
      {canPay ? (
        <Button
          label={t("parentHome.fees.pay")}
          icon={IndianRupee}
          size="lg"
          isFullWidth
          haptic="impact"
          onPress={onPay}
          accessibilityHint={t("parentHome.fees.payHint")}
        />
      ) : (
        <Button label={t("parentHome.fees.view")} variant="secondary" size="md" isFullWidth onPress={onOpen} />
      )}
    </Card>
  );
}

// ─── Alerts ─────────────────────────────────────────────────────────────────

export type HomeAlert = {
  key: string;
  tone: StatusTone;
  icon: LucideIcon;
  title: string;
  description?: string;
  onPress: () => void;
  hint: string;
};

/** Alerts shown before "N more" (the rest open with one tap). */
const ALERTS_SHOWN = 2;

export function AlertsStrip({ alerts }: { alerts: readonly HomeAlert[] }) {
  const { t } = useTranslation();
  const [isExpanded, setExpanded] = useState(false);
  if (alerts.length === 0) return null;
  const shown = isExpanded ? alerts : alerts.slice(0, ALERTS_SHOWN);
  const hidden = alerts.length - shown.length;
  return (
    <View className="gap-2">
      {shown.map((a) => (
        <Animated.View key={a.key} entering={fadeIn} layout={layoutTransition}>
          <Banner
            tone={a.tone}
            icon={a.icon}
            title={a.title}
            description={a.description}
            onPress={a.onPress}
            accessibilityHint={a.hint}
          />
        </Animated.View>
      ))}
      {hidden > 0 ? (
        <Button
          label={t("parentHome.alerts.more", { count: hidden })}
          icon={ChevronDown}
          variant="ghost"
          size="sm"
          className="self-start"
          onPress={() => {
            haptics.selection();
            setExpanded(true);
          }}
        />
      ) : null}
    </View>
  );
}

/** Two-line skeleton row used while the notices load. */
export function NoticeSkeletons() {
  const { t } = useTranslation();
  return (
    <View className="gap-2" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      {[0, 1].map((i) => (
        <Card key={i} className="flex-row gap-3">
          <Skeleton className="h-10 w-10 rounded-full" />
          <View className="flex-1 gap-2">
            <Skeleton className="h-4 w-2/5" />
            <SkeletonText lines={2} />
          </View>
        </Card>
      ))}
    </View>
  );
}
