/**
 * Web PropertyStatusBadge labels and icons (`properties.status`), shared by
 * the Property overview hero and the Properties list. Status is colour + icon.
 */
import { Ban, Building2, CircleCheck, CirclePause, PencilRuler, type LucideIcon } from "lucide-react-native";

import type { StatusTone } from "@/theme/status";

export const PROPERTY_STATUS_VISUAL: Readonly<Record<string, { tone: StatusTone; icon: LucideIcon }>> = {
  ACTIVE: { tone: "success", icon: CircleCheck },
  DRAFT: { tone: "warning", icon: PencilRuler },
  INACTIVE: { tone: "neutral", icon: CirclePause },
  SUSPENDED: { tone: "danger", icon: Ban },
};

export function propertyStatusKey(status: string): string {
  return status in PROPERTY_STATUS_VISUAL ? `propertyOverview.status.${status}` : "propertyOverview.status.unknown";
}

export function propertyStatusVisual(status: string): { tone: StatusTone; icon: LucideIcon } {
  return PROPERTY_STATUS_VISUAL[status] ?? { tone: "neutral", icon: Building2 };
}
