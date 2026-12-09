/**
 * Semantic status tones: the one place that decides how a status LOOKS.
 *
 * Every status is shown with colour AND an icon (never colour alone), so
 * each tone carries its palette keys, its Uniwind classes, a default Lucide
 * icon (Android + cross-platform) and an SF Symbol (iOS-native views).
 * StatusBadge / TonePill / StatTile read from here.
 *
 * Mirrors the web `toneClasses` (`hostylia-residence-hub/src/lib/utils.ts`):
 * fg = tone colour, bg = tone at 10% (light) / 15% (dark), plus a hairline
 * border. Neutral uses the soft fill + secondary text.
 */
import type { SFSymbol } from "expo-symbols";
import {
  CircleCheck,
  CircleDashed,
  CircleMinus,
  CircleX,
  Clock,
  DoorOpen,
  Info,
  Sparkles,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react-native";

import { palette, type ColorScheme, type PaletteKey } from "@/theme/tokens";

export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral" | "brand";

export const STATUS_TONES: readonly StatusTone[] = [
  "success",
  "warning",
  "danger",
  "info",
  "neutral",
  "brand",
];

export type ToneSpec = {
  /** Text / icon colour on a soft or plain surface. */
  fg: PaletteKey;
  /** Soft fill behind a pill, badge or icon well. */
  bg: PaletteKey;
  /** Hairline border around the soft fill. */
  border: PaletteKey;
  /** Solid fill (banners, filled buttons) … */
  solid: PaletteKey;
  /** … and the text/icon colour on that solid fill. */
  onSolid: PaletteKey;
  /** Literal Uniwind classes (literal so the Tailwind scanner sees them). */
  className: {
    text: string;
    bg: string;
    border: string;
    solid: string;
    onSolid: string;
  };
  icon: LucideIcon;
  sfSymbol: SFSymbol;
};

export const toneSpecs: Readonly<Record<StatusTone, Readonly<ToneSpec>>> = {
  success: {
    fg: "toneSuccess",
    bg: "toneSuccessBg",
    border: "toneSuccessBorder",
    solid: "success",
    onSolid: "successForeground",
    className: {
      text: "text-tone-success",
      bg: "bg-tone-success-bg",
      border: "border-tone-success-border",
      solid: "bg-success",
      onSolid: "text-success-foreground",
    },
    icon: CircleCheck,
    sfSymbol: "checkmark.circle.fill",
  },
  warning: {
    fg: "toneWarning",
    bg: "toneWarningBg",
    border: "toneWarningBorder",
    solid: "warning",
    onSolid: "warningForeground",
    className: {
      text: "text-tone-warning",
      bg: "bg-tone-warning-bg",
      border: "border-tone-warning-border",
      solid: "bg-warning",
      onSolid: "text-warning-foreground",
    },
    icon: TriangleAlert,
    sfSymbol: "exclamationmark.triangle.fill",
  },
  danger: {
    fg: "toneDanger",
    bg: "toneDangerBg",
    border: "toneDangerBorder",
    solid: "destructive",
    onSolid: "destructiveForeground",
    className: {
      text: "text-tone-danger",
      bg: "bg-tone-danger-bg",
      border: "border-tone-danger-border",
      solid: "bg-destructive",
      onSolid: "text-destructive-foreground",
    },
    icon: CircleX,
    sfSymbol: "xmark.circle.fill",
  },
  info: {
    fg: "toneInfo",
    bg: "toneInfoBg",
    border: "toneInfoBorder",
    solid: "info",
    onSolid: "infoForeground",
    className: {
      text: "text-tone-info",
      bg: "bg-tone-info-bg",
      border: "border-tone-info-border",
      solid: "bg-info",
      onSolid: "text-info-foreground",
    },
    icon: Info,
    sfSymbol: "info.circle.fill",
  },
  neutral: {
    fg: "toneNeutral",
    bg: "toneNeutralBg",
    border: "toneNeutralBorder",
    solid: "mutedForeground",
    onSolid: "background",
    className: {
      text: "text-tone-neutral",
      bg: "bg-tone-neutral-bg",
      border: "border-tone-neutral-border",
      solid: "bg-muted-foreground",
      onSolid: "text-background",
    },
    icon: CircleMinus,
    sfSymbol: "minus.circle.fill",
  },
  brand: {
    fg: "toneBrand",
    bg: "toneBrandBg",
    border: "toneBrandBorder",
    solid: "primary",
    onSolid: "primaryForeground",
    className: {
      text: "text-tone-brand",
      bg: "bg-tone-brand-bg",
      border: "border-tone-brand-border",
      solid: "bg-primary",
      onSolid: "text-primary-foreground",
    },
    icon: Sparkles,
    sfSymbol: "sparkles",
  },
};

export type ToneColors = {
  fg: string;
  bg: string;
  border: string;
  solid: string;
  onSolid: string;
};

/** Hex values of a tone for a scheme (for icons, SF Symbol tints, charts). */
export function resolveToneColors(tone: StatusTone, scheme: ColorScheme): ToneColors {
  const spec = toneSpecs[tone];
  const p = palette[scheme];
  return {
    fg: p[spec.fg],
    bg: p[spec.bg],
    border: p[spec.border],
    solid: p[spec.solid],
    onSolid: p[spec.onSolid],
  };
}

/* ─── Domain status → tone ────────────────────────────────────────────── */

/**
 * Lower-case domain status values (invoices, payments, beds, complaints,
 * gate passes, attendance, accounts) → tone. Unknown values fall back to
 * `neutral`. Feature modules may pass an explicit tone instead when a
 * status means something different in their context.
 */
const STATUS_TONE: Readonly<Record<string, StatusTone>> = {
  /* Money */
  paid: "success",
  captured: "success",
  succeeded: "success",
  refunded: "info",
  issued: "info",
  processing: "info",
  partially_paid: "warning",
  partial: "warning",
  unpaid: "warning",
  due: "warning",
  overdue: "danger",
  failed: "danger",
  draft: "neutral",
  void: "neutral",
  voided: "neutral",
  /* Beds (match the bed-* tokens) */
  occupied: "success",
  vacant: "neutral",
  maintenance: "warning",
  blocked: "danger",
  reserved: "info",
  /* Complaints */
  open: "warning",
  reopened: "warning",
  in_progress: "info",
  escalated: "danger",
  resolved: "success",
  closed: "neutral",
  /* Approvals, gate passes, leave */
  pending: "warning",
  approved: "success",
  rejected: "danger",
  verified: "success",
  not_required: "neutral",
  not_submitted: "neutral",
  cancelled: "neutral",
  expired: "neutral",
  out: "info",
  returned: "success",
  completed: "success",
  /* Attendance */
  present: "success",
  late: "warning",
  absent: "danger",
  on_leave: "info",
  leave: "info",
  out_pass: "info",
  not_marked: "neutral",
  /* Accounts */
  active: "success",
  inactive: "neutral",
  suspended: "danger",
};

/** Status-specific icons where the tone default would mislead. */
const STATUS_ICON: Readonly<Record<string, { icon: LucideIcon; sfSymbol: SFSymbol }>> = {
  pending: { icon: Clock, sfSymbol: "clock.fill" },
  processing: { icon: Clock, sfSymbol: "clock.fill" },
  in_progress: { icon: Clock, sfSymbol: "clock.fill" },
  out_pass: { icon: DoorOpen, sfSymbol: "door.left.hand.open" },
  not_marked: { icon: CircleDashed, sfSymbol: "circle.dashed" },
  draft: { icon: CircleDashed, sfSymbol: "circle.dashed" },
  vacant: { icon: CircleDashed, sfSymbol: "circle.dashed" },
  not_submitted: { icon: CircleDashed, sfSymbol: "circle.dashed" },
};

/** Canonical status key: lower-case, spaces and dashes to underscores. */
export function normaliseStatus(status: string): string {
  return status.trim().toLowerCase().replace(/[\s-]+/g, "_");
}

/** Tone for a domain status string (case and separator insensitive). */
export function toneForStatus(status: string | null | undefined): StatusTone {
  if (!status) return "neutral";
  return STATUS_TONE[normaliseStatus(status)] ?? "neutral";
}

export type StatusVisual = {
  tone: StatusTone;
  icon: LucideIcon;
  sfSymbol: SFSymbol;
};

/** Tone + icon for a domain status: everything a badge needs except text. */
export function statusVisual(status: string | null | undefined): StatusVisual {
  const tone = toneForStatus(status);
  const override = status ? STATUS_ICON[normaliseStatus(status)] : undefined;
  const spec = toneSpecs[tone];
  return {
    tone,
    icon: override?.icon ?? spec.icon,
    sfSymbol: override?.sfSymbol ?? spec.sfSymbol,
  };
}
