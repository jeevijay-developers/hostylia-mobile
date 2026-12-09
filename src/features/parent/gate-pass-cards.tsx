/**
 * Parent gate-pass pieces (Phase 5; web ParentGatePassScreen /
 * ParentGatePassRow, plus the mobile pass detail). Read-only: no approve,
 * reject, cancel or QR (see gate-pass.ts).
 *
 * - `ParentPassHero`: where things stand for the child right now: out on a
 *   pass (expected back; overdue in danger), an approved pass about to be
 *   used, requests waiting for the warden, or nothing in use. Colour + icon.
 * - `ParentPassRow`: one pass in a grouped list (number, status pill,
 *   destination / reason, the planned window) → detail.
 * - `ParentPassStatusCard`, `ParentPassAlerts`, `ParentPassFactsCard`: the
 *   detail screen's status, third-person alerts and facts.
 *
 * Times are on the property's clock (the caller passes property formatters).
 */
import * as Clipboard from "expo-clipboard";
import type { TFunction } from "i18next";
import {
  ArrowRightLeft,
  CalendarDays,
  CircleCheck,
  Clock,
  Copy,
  DoorOpen,
  FileText,
  Hourglass,
  LogIn,
  LogOut,
  MapPin,
  ShieldCheck,
  TimerOff,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Eyebrow,
  Banner,
  Card,
  IconButton,
  IconWell,
  KeyValueRow,
  ListRow,
  StatusHero,
  Text,
  TonePill,
  useNotify,
} from "@/design";
import { PassStatusPill } from "@/features/gate-pass/components";
import {
  isLateReturn,
  isLeaveWindowOver,
  isOverduePass,
  passVisual,
  type StudentPass,
} from "@/features/gate-pass/model";
import type { Formatters } from "@/lib/format";
import type { StatusTone } from "@/theme/status";
import { useCSSColor } from "@/theme/use-theme-colors";

import { splitMinutes } from "./live-status";
import { parentPassDescription, parentPassTitle } from "./gate-pass";

/** "Late by 25 min" / "Late by 1 h 5 min" for an ACTIVE pass past its return time, else null. */
export function overdueLabel(pass: StudentPass, now: number, t: TFunction): string | null {
  if (!isOverduePass(pass, now)) return null;
  const minutes = Math.floor((now - new Date(pass.expected_in_at).getTime()) / 60_000);
  const parts = splitMinutes(minutes);
  return parts.hours > 0
    ? t("parentHome.live.lateByHours", { hours: parts.hours, minutes: parts.minutes })
    : t("parentHome.live.lateByMinutes", { count: Math.max(1, parts.minutes) });
}

// ─── Hero ───────────────────────────────────────────────────────────────────

export function ParentPassHero({
  firstName,
  active,
  approved,
  pendingCount,
  isLoading,
  now,
  fmt,
  onOpen,
}: {
  firstName: string;
  /** The ACTIVE pass (out right now), if any. */
  active: StudentPass | null;
  /** The next APPROVED pass not used yet, if any. */
  approved: StudentPass | null;
  pendingCount: number;
  isLoading: boolean;
  now: number;
  fmt: Formatters;
  onOpen: (passId: string) => void;
}) {
  const { t } = useTranslation();
  const muted = useCSSColor("mutedForeground");
  const overdueText = active ? overdueLabel(active, now, t) : null;

  if (isLoading) {
    return <StatusHero tone="neutral" icon={CircleCheck} title="" isLoading loadingLabel={t("common.loading")} />;
  }

  let tone: StatusTone = "neutral";
  let icon: LucideIcon = CircleCheck;
  let title = t("parentGatePass.hero.idleTitle", { name: firstName });
  let body = t("parentGatePass.hero.idleBody");
  let target: StudentPass | null = null;
  if (active) {
    target = active;
    tone = overdueText ? "danger" : "info";
    icon = overdueText ? TriangleAlert : DoorOpen;
    title = overdueText
      ? t("parentGatePass.hero.overdueTitle", { name: firstName })
      : t("parentGatePass.hero.outTitle", { name: firstName });
    body = t("parentGatePass.hero.outBody", { time: fmt.dateTime(active.expected_in_at) });
  } else if (approved) {
    target = approved;
    tone = "success";
    icon = CircleCheck;
    title = t("parentGatePass.hero.approvedTitle");
    body = t("parentGatePass.hero.approvedBody", {
      name: firstName,
      out: fmt.dateTime(approved.out_at),
      back: fmt.dateTime(approved.expected_in_at),
    });
  } else if (pendingCount > 0) {
    tone = "warning";
    icon = Hourglass;
    title = t("parentGatePass.hero.pendingTitle", { count: pendingCount });
    body = t("parentGatePass.hero.pendingBody");
  }

  return (
    <StatusHero
      tone={tone}
      icon={icon}
      title={title}
      description={body}
      stateKey={`${tone}-${target?.id ?? "none"}`}
      isCritical={!!overdueText}
      onPress={
        target
          ? () => {
              if (target) onOpen(target.id);
            }
          : undefined
      }
      accessibilityHint={target ? t("parentGatePass.openHint") : undefined}
      accessibilityExtra={overdueText ?? undefined}
    >
      {overdueText ? (
        <View className="flex-row">
          <TonePill tone="danger" icon={TriangleAlert} label={overdueText} size="md" />
        </View>
      ) : null}
      <View className="flex-row items-start gap-2 border-t border-border pt-3">
        <ShieldCheck size={15} color={muted} strokeWidth={2} style={{ marginTop: 2 }} />
        <Text variant="footnote" color="muted" className="min-w-0 flex-1">
          {t("parentGatePass.hero.wardenNote", { name: firstName })}
        </Text>
      </View>
    </StatusHero>
  );
}

// ─── List row ───────────────────────────────────────────────────────────────

export function ParentPassRow({
  pass,
  fmt,
  onPress,
}: {
  pass: StudentPass;
  fmt: Formatters;
  onPress: () => void;
}) {
  const { t } = useTranslation();
  const visual = passVisual(pass);
  const destination = pass.destination?.trim();
  const reason = pass.reason?.trim();
  const leftAt = pass.actual_out_at ?? null;
  const backAt = pass.actual_in_at ?? null;
  const meta =
    leftAt || backAt
      ? [
          leftAt ? t("parentGatePass.row.left", { time: fmt.dateTime(leftAt) }) : null,
          backAt ? t("parentGatePass.row.back", { time: fmt.dateTime(backAt) }) : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : `${fmt.dateTime(pass.out_at)} – ${fmt.dateTime(pass.expected_in_at)}`;
  return (
    <ListRow
      leading={<IconWell icon={visual.icon} tone={visual.tone} size={40} />}
      title={pass.pass_number || t("gatePass.passFallback")}
      subtitle={destination || reason || undefined}
      meta={meta}
      trailing={<PassStatusPill pass={pass} />}
      trailingAccessibilityLabel={t(visual.labelKey)}
      onPress={onPress}
      accessibilityHint={t("parentGatePass.openHint")}
    />
  );
}

// ─── Detail ─────────────────────────────────────────────────────────────────

export function ParentPassStatusCard({ pass, firstName, now }: { pass: StudentPass; firstName: string; now: number }) {
  const { t } = useTranslation();
  const visual = passVisual(pass, now);
  return (
    <Card className="flex-row items-start gap-4 p-5">
      <IconWell icon={visual.icon} tone={visual.tone} size={52} shape="circle" />
      <View className="min-w-0 flex-1 gap-1.5">
        <Text variant="headline" accessibilityRole="header">
          {parentPassTitle(pass, firstName, t, now)}
        </Text>
        <View className="flex-row">
          <PassStatusPill pass={pass} size="md" />
        </View>
        <Text variant="subhead" color="muted">
          {parentPassDescription(pass, firstName, t)}
        </Text>
      </View>
    </Card>
  );
}

/** Overdue / unusable / late return, in the parent's voice. */
export function ParentPassAlerts({
  pass,
  firstName,
  fmt,
  now,
  isLateEntry,
}: {
  pass: StudentPass;
  firstName: string;
  fmt: Formatters;
  now: number;
  isLateEntry: boolean;
}) {
  const { t } = useTranslation();
  const overdueText = overdueLabel(pass, now, t);
  if (overdueText) {
    return (
      <Banner
        tone="danger"
        icon={TriangleAlert}
        title={t("parentGatePass.alerts.overdueTitle", { name: firstName, late: overdueText })}
        description={t("parentGatePass.alerts.overdueBody", { time: fmt.dateTime(pass.expected_in_at) })}
      />
    );
  }
  if (isLeaveWindowOver(pass, now)) {
    return (
      <Banner
        tone="warning"
        icon={TimerOff}
        title={t("parentGatePass.alerts.windowOverTitle")}
        description={t("parentGatePass.alerts.windowOverBody", { name: firstName })}
      />
    );
  }
  if (pass.status === "COMPLETED" && (isLateReturn(pass) || isLateEntry)) {
    return (
      <Banner
        tone="warning"
        icon={Clock}
        title={t("parentGatePass.alerts.lateTitle", { name: firstName })}
        description={t("parentGatePass.alerts.lateBody", { time: fmt.dateTime(pass.expected_in_at) })}
      />
    );
  }
  return null;
}

export function ParentPassFactsCard({ pass, fmt }: { pass: StudentPass; fmt: Formatters }) {
  const { t } = useTranslation();
  const notify = useNotify();
  const rows: Array<{ key: string; icon: LucideIcon; label: string; value: string }> = [
    {
      key: "destination",
      icon: MapPin,
      label: t("gatePass.detail.destination"),
      value: pass.destination?.trim() || t("gatePass.detail.notGiven"),
    },
    { key: "out", icon: CalendarDays, label: t("parentGatePass.facts.plannedOut"), value: fmt.dateTime(pass.out_at) },
    { key: "back", icon: ArrowRightLeft, label: t("gatePass.detail.expectedBack"), value: fmt.dateTime(pass.expected_in_at) },
    { key: "reason", icon: FileText, label: t("gatePass.detail.reason"), value: pass.reason },
  ];
  if (pass.actual_out_at) {
    rows.push({ key: "actualOut", icon: LogOut, label: t("parentGatePass.facts.leftAt"), value: fmt.dateTime(pass.actual_out_at) });
  }
  if (pass.actual_in_at) {
    rows.push({ key: "actualIn", icon: LogIn, label: t("parentGatePass.facts.backAt"), value: fmt.dateTime(pass.actual_in_at) });
  }

  const copy = async () => {
    try {
      await Clipboard.setStringAsync(pass.pass_number);
      notify.success(t("gatePass.detail.copied"));
    } catch {
      notify.error(t("gatePass.detail.copyFailed"));
    }
  };

  return (
    <Card className="gap-1 p-5">
      <View className="flex-row items-center gap-2">
        <View className="min-w-0 flex-1">
          <Eyebrow>{t("parentGatePass.facts.passNumber")}</Eyebrow>
          <Text variant="title3" numberOfLines={1} style={{ fontVariant: ["tabular-nums"] }}>
            {pass.pass_number || t("gatePass.passFallback")}
          </Text>
        </View>
        {pass.pass_number ? (
          <IconButton icon={Copy} accessibilityLabel={t("gatePass.detail.copy")} haptic="selection" onPress={() => void copy()} />
        ) : null}
      </View>
      <View>
        {rows.map((row, i) => (
          <KeyValueRow key={row.key} icon={row.icon} label={row.label} value={row.value} hasDivider={i > 0} />
        ))}
      </View>
    </Card>
  );
}
