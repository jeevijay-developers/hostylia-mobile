/**
 * Hostel Admin Operations hub (`/admin/operations`, V2-PLAN §4 tab 3, V4):
 * the full warden toolset for the admin's active property, one segment at a
 * time: Brief · Complaints · Gate · Attendance · Mess · Visitors.
 *
 * - Each segment mounts the role-agnostic staff module (src/features/staff)
 *   with the admin StaffScope: the active property and all-true permissions.
 *   Complaints is the web admin Complaints page (triage, assign / edit via
 *   B22, reopen override). Gate shows Approvals · Scan · Feed; Visitors is
 *   the Gate module's visitor log on its own, so the two never duplicate.
 *   Notices, Reports, Staff, Vacancy and Activity open from the Brief's
 *   Quick access and Profile & Settings (pushed inside this tab).
 * - Six segments do not fit a phone segmented control at large text, so
 *   the selector is a horizontally scrolling single-choice bar
 *   (radio chips with icons and live counts: unresolved complaints, pending
 *   gate passes); the active chip is scrolled into view.
 * - URL state: `?segment=`, the gate's `?tab=` (`tab=visitors` or
 *   `view=visitors-today` lands on the Visitors segment; `view=late-today`
 *   stays on Gate and opens the feed's late returns of today), Attendance's
 *   `?status=`, and Complaints' `?complaintStatus=` / `?complaintId=` (their
 *   own names, so they never collide with Attendance's `status`).
 * - Segments mount on first visit and stay mounted while hidden, so switching
 *   never drops work in progress (an unsaved attendance roster).
 * - A property switch remounts the whole body (keyed by property), so no
 *   segment keeps another property's filters, open sheets or drafts.
 */
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  CalendarCheck,
  ClipboardList,
  DoorOpen,
  MessageSquareWarning,
  Users,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react-native";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, View, type LayoutChangeEvent } from "react-native";

import { ChoiceChip } from "@/design";
import { useOperationsComplaintCounts } from "@/features/admin/operations/counts";
import { AttendanceScreen } from "@/features/staff/attendance/AttendanceScreen";
import { BriefScreen } from "@/features/staff/brief/BriefScreen";
import { useBriefPendingPasses } from "@/features/staff/brief/queries";
import { ComplaintsScreen, type ComplaintsParamKeys } from "@/features/staff/complaints/ComplaintsScreen";
import { StaffModuleGuard, StaffNoProperty } from "@/features/staff/components/StaffModuleGuard";
import { GateScreen } from "@/features/staff/gate/GateScreen";
import type { GateTab } from "@/features/staff/gate/model";
import { MessScreen } from "@/features/staff/mess/MessScreen";
import {
  OperationsHubProvider,
  useStaffModuleProps,
  type GateTabParam,
  type OperationsHub,
  type OperationsSegment,
  type OperationsSegmentParams,
  type StaffModuleProps,
} from "@/features/staff/staff-scope";

export const OPERATIONS_SEGMENTS: readonly OperationsSegment[] = [
  "brief",
  "complaints",
  "gate",
  "attendance",
  "mess",
  "visitors",
];

const SEGMENT_ICONS: Readonly<Record<OperationsSegment, LucideIcon>> = {
  brief: ClipboardList,
  complaints: MessageSquareWarning,
  gate: DoorOpen,
  attendance: CalendarCheck,
  mess: UtensilsCrossed,
  visitors: Users,
};

/** The hub's Gate segment: everything but the visitor log (its own segment). */
const GATE_SEGMENT_TABS: readonly GateTab[] = ["approvals", "scan", "feed"];
const VISITOR_SEGMENT_TABS: readonly GateTab[] = ["visitors"];

/** Complaints deep links inside the hub (never the Attendance `status`). */
const COMPLAINT_PARAM_KEYS: ComplaintsParamKeys = { status: "complaintStatus", complaintId: "complaintId" };

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** `?segment=` plus the gate deep links that belong to the Visitors segment. */
export function resolveOperationsSegment(params: {
  segment?: string | string[];
  tab?: string | string[];
  view?: string | string[];
}): OperationsSegment {
  const raw = first(params.segment);
  const segment = OPERATIONS_SEGMENTS.find((s) => s === raw) ?? "brief";
  if (segment === "gate" && (first(params.tab) === "visitors" || first(params.view) === "visitors-today")) {
    return "visitors";
  }
  return segment;
}

/** Each segment is a staff module behind its web guard (admin: every key true). */
function renderSegment(segment: OperationsSegment, props: StaffModuleProps): ReactNode {
  switch (segment) {
    case "brief":
      return <BriefScreen {...props} />;
    case "complaints":
      return (
        <StaffModuleGuard module="complaints">
          <ComplaintsScreen {...props} paramKeys={COMPLAINT_PARAM_KEYS} />
        </StaffModuleGuard>
      );
    case "gate":
      return (
        <StaffModuleGuard module="gate">
          <GateScreen {...props} tabs={GATE_SEGMENT_TABS} />
        </StaffModuleGuard>
      );
    case "attendance":
      return (
        <StaffModuleGuard module="attendance">
          <AttendanceScreen {...props} />
        </StaffModuleGuard>
      );
    case "mess":
      return (
        <StaffModuleGuard module="mess">
          <MessScreen {...props} />
        </StaffModuleGuard>
      );
    case "visitors":
      return (
        <StaffModuleGuard module="gate">
          <GateScreen {...props} initialTab="visitors" tabs={VISITOR_SEGMENT_TABS} />
        </StaffModuleGuard>
      );
  }
}

/** Live counts on the segment chips (same keys as the modules, so no extra reads once open). */
function useSegmentCounts(props: StaffModuleProps): Partial<Record<OperationsSegment, number>> {
  const { tenantId, propertyId } = props;
  // Same hook (and key) as the Operations tab badge.
  const complaintsQ = useOperationsComplaintCounts({ tenantId, propertyId });
  const passesQ = useBriefPendingPasses({ tenantId, propertyId, enabled: props.permissions.can("gate_passes_view") });
  return {
    complaints: complaintsQ.data?.unresolved,
    gate: passesQ.data?.total,
  };
}

function HubBody({ props }: { props: StaffModuleProps }) {
  const { t } = useTranslation();
  const router = useRouter();
  const params = useLocalSearchParams<{
    segment?: string | string[];
    tab?: string | string[];
    view?: string | string[];
  }>();
  const segment = resolveOperationsSegment(params);
  const counts = useSegmentCounts(props);
  const [visited, setVisited] = useState<ReadonlySet<OperationsSegment>>(() => new Set([segment]));
  // Mount a segment the first time it is shown (also when opened by URL).
  if (!visited.has(segment)) setVisited(new Set([...visited, segment]));

  // A gate link that belongs to Visitors: move the URL there (drop the gate params).
  const rawSegment = first(params.segment);
  useEffect(() => {
    if (segment === "visitors" && rawSegment === "gate") {
      router.setParams({ segment: "visitors", tab: undefined, view: undefined });
    }
  }, [segment, rawSegment, router]);

  const hub = useMemo<OperationsHub>(
    () => ({
      select: (next: OperationsSegment, gateTab?: GateTabParam, extra?: OperationsSegmentParams) => {
        const target: OperationsSegment = next === "gate" && gateTab === "visitors" ? "visitors" : next;
        // setParams merges: only the keys given here change (other segments keep their URL state).
        const patch: Record<string, string | undefined> = { segment: target };
        if (target === "gate" && gateTab) patch.tab = gateTab;
        if (extra?.status) patch.status = extra.status;
        if (extra?.complaintStatus) patch.complaintStatus = extra.complaintStatus;
        if (extra?.complaintId) patch.complaintId = extra.complaintId;
        if (target === "gate" && extra?.gateView) patch.view = extra.gateView;
        router.setParams(patch);
      },
    }),
    [router],
  );

  // Keep the active chip in view (deep links can open a segment off-screen).
  const scrollRef = useRef<ScrollView>(null);
  const chipX = useRef(new Map<OperationsSegment, number>());
  useEffect(() => {
    const x = chipX.current.get(segment);
    if (x !== undefined) scrollRef.current?.scrollTo({ x: Math.max(0, x - 16), animated: false });
  }, [segment]);

  return (
    <OperationsHubProvider value={hub}>
      <View className="flex-1 bg-background">
        <View className="border-b border-border bg-background pb-3 pt-2">
          <ScrollView
            ref={scrollRef}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-2 px-4"
            accessibilityRole="radiogroup"
            accessibilityLabel={t("shell.ops.segmentsLabel")}
          >
            {OPERATIONS_SEGMENTS.map((s) => {
              const label = t(`shell.ops.${s}`);
              const n = counts[s];
              return (
                <View
                  key={s}
                  onLayout={(e: LayoutChangeEvent) => {
                    chipX.current.set(s, e.nativeEvent.layout.x);
                  }}
                >
                  <ChoiceChip
                    label={n !== undefined && n > 0 ? t("shell.ops.withCount", { label, count: n }) : label}
                    icon={SEGMENT_ICONS[s]}
                    isSelected={s === segment}
                    accessibilityLabel={
                      n !== undefined && n > 0 ? t(`shell.ops.a11yCount.${s}`, { label, count: n }) : label
                    }
                    onPress={() => {
                      if (s !== segment) hub.select(s);
                    }}
                  />
                </View>
              );
            })}
          </ScrollView>
        </View>
        <View className="flex-1">
          {OPERATIONS_SEGMENTS.filter((s) => visited.has(s)).map((s) => {
            const isActive = s === segment;
            return (
              <View
                key={s}
                className="absolute inset-0"
                style={{ display: isActive ? "flex" : "none" }}
                accessibilityElementsHidden={!isActive}
                importantForAccessibility={isActive ? "auto" : "no-hide-descendants"}
              >
                {renderSegment(s, props)}
              </View>
            );
          })}
        </View>
      </View>
    </OperationsHubProvider>
  );
}

export function OperationsHubScreen() {
  const props = useStaffModuleProps();
  if (!props.propertyId) return <StaffNoProperty />;
  // Remount per property: no segment keeps another property's state.
  return <HubBody key={props.propertyId} props={props} />;
}
