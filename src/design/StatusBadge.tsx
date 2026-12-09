/**
 * StatusBadge: a domain status (invoice, payment, gate pass, complaint,
 * attendance, bed, account) shown as colour + icon + translated label.
 *
 * Tone and icon come from `statusVisual()` (src/theme/status.ts). The label
 * defaults to `design.status.<status>` in i18n; pass `label` when the screen
 * has its own wording, and `tone` when a status means something different
 * in that context (e.g. `out` on a gate pass that is now late).
 */
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";

import { TonePill, type PillSize } from "@/design/TonePill";
import { normaliseStatus, statusVisual, type StatusTone } from "@/theme/status";

export type StatusBadgeProps = {
  status: string | null | undefined;
  label?: string;
  tone?: StatusTone;
  size?: PillSize;
  className?: string;
};

function humanise(key: string): string {
  const spaced = key.replace(/_/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * The translated label StatusBadge shows for `status`. Use it for the
 * accessibility label of a row whose StatusBadge sits in `trailing`.
 */
export function statusBadgeLabel(t: TFunction, status: string | null | undefined): string {
  const key = status ? normaliseStatus(status) : "unknown";
  return t(`design.status.${key}`, { defaultValue: humanise(key) });
}

export function StatusBadge({ status, label, tone, size = "sm", className }: StatusBadgeProps) {
  const { t } = useTranslation();
  const visual = statusVisual(status);
  const text = label ?? statusBadgeLabel(t, status);
  return (
    <TonePill
      tone={tone ?? visual.tone}
      icon={visual.icon}
      label={text}
      size={size}
      className={className}
    />
  );
}
