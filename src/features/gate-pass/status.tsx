/**
 * Gate-pass status pieces:
 * - `PassStatusPill`: classic tone pill (parent screens, classic cards).
 * - `PassStatusChip`: the glass status capsule (student Gate Pass screens;
 *   pair with `useGlassToneGlyph` from `@/design` for the icon well).
 * - `PassAlerts`: overdue / leave-window-over / late-return banners.
 */
import { Clock, TimerOff, TriangleAlert } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { Banner, GlassChip, glassChipTone, TonePill } from "@/design";
import type { Formatters } from "@/lib/format";

import { isLateReturn, isLeaveWindowOver, isOverduePass, passVisual, type StudentPass } from "./model";

export function PassStatusPill({ pass, size = "sm" }: { pass: StudentPass; size?: "sm" | "md" }) {
  const { t } = useTranslation();
  const visual = passVisual(pass);
  return <TonePill tone={visual.tone} icon={visual.icon} label={t(visual.labelKey)} size={size} />;
}

/** Glass status capsule for a pass (overdue-aware): "Approved", "Pending", "Overdue". */
export function PassStatusChip({ pass, size = "md" }: { pass: StudentPass; size?: "sm" | "md" }) {
  const { t } = useTranslation();
  const visual = passVisual(pass);
  return <GlassChip tone={glassChipTone(visual.tone)} label={t(visual.labelKey)} size={size} />;
}

/** Overdue (out past the return time), leave window over (approved, unusable), late return. */
export function PassAlerts({ pass, fmt }: { pass: StudentPass; fmt: Formatters }) {
  const { t } = useTranslation();
  if (isOverduePass(pass)) {
    return (
      <Banner
        tone="danger"
        icon={TriangleAlert}
        title={t("gatePass.alerts.overdueTitle")}
        description={t("gatePass.alerts.overdueBody", { time: fmt.dateTime(pass.expected_in_at) })}
      />
    );
  }
  if (isLeaveWindowOver(pass)) {
    return (
      <Banner
        tone="warning"
        icon={TimerOff}
        title={t("gatePass.alerts.windowOverTitle")}
        description={t("gatePass.alerts.windowOverBody")}
      />
    );
  }
  if (pass.status === "COMPLETED" && isLateReturn(pass)) {
    return (
      <Banner
        tone="warning"
        icon={Clock}
        title={t("gatePass.alerts.lateTitle")}
        description={t("gatePass.alerts.lateBody", { time: fmt.dateTime(pass.expected_in_at) })}
      />
    );
  }
  return null;
}
