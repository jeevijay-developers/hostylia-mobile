/**
 * Every sort and filter in one sheet (web ComplaintFilterSheet, the warden
 * phone layout): Sort by, Show (everything / not resolved yet / open urgent
 * & high), Priority, Category, Block (when the property has blocks) and,
 * for a warden, Assigned to (everyone's / mine & unassigned); for a Hostel
 * Admin, Triage (unassigned / SLA overdue). The status chips stay on the
 * screen. Changes apply on "Show results".
 */
import { CircleAlert } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Banner, Button, ChoiceChip, Sheet, SheetScrollView, Text } from "@/design";
import { categoryVisual, complaintPriorityVisual } from "@/features/complaints/model";

import {
  ALL,
  DEFAULT_FILTERS,
  NO_BLOCK,
  PRIORITY_OPTIONS,
  SCOPE_CHOICES,
  SORT_PRESETS,
  TRIAGE_VIEWS,
  type ComplaintFilters,
} from "../model";
import type { CategoryOption } from "../queries";

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View className="gap-2">
      <Text variant="subhead" className="font-semibold" accessibilityRole="header">
        {label}
      </Text>
      <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={label}>
        {children}
      </View>
    </View>
  );
}

export function ComplaintFiltersSheet({
  isOpen,
  onOpenChange,
  filters,
  onApply,
  categories,
  isCategoriesError,
  blocks,
  canFilterMine,
  canTriage = false,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  filters: ComplaintFilters;
  onApply: (next: ComplaintFilters) => void;
  categories: readonly CategoryOption[];
  isCategoriesError: boolean;
  blocks: readonly CategoryOption[];
  canFilterMine: boolean;
  /** Hostel Admin triage views. */
  canTriage?: boolean;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(filters);

  useEffect(() => {
    if (isOpen) setDraft(filters);
  }, [filters, isOpen]);

  const set = (patch: Partial<ComplaintFilters>) => setDraft((d) => ({ ...d, ...patch }));

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("staffComplaints.filters.title")}
      snapPoints={["85%"]}
      footer={
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button
              label={t("staffComplaints.filters.clear")}
              variant="secondary"
              isFullWidth
              onPress={() => {
                onApply({ ...DEFAULT_FILTERS, status: filters.status });
                onOpenChange(false);
              }}
            />
          </View>
          <View className="flex-1">
            <Button
              label={t("staffComplaints.filters.apply")}
              isFullWidth
              haptic="selection"
              onPress={() => {
                onApply(draft);
                onOpenChange(false);
              }}
            />
          </View>
        </View>
      }
    >
      <SheetScrollView contentContainerStyle={{ gap: 20, paddingBottom: 24 }}>
        <Group label={t("staffComplaints.filters.sort")}>
          {SORT_PRESETS.map((s) => (
            <ChoiceChip
              key={s}
              label={t(`staffComplaints.sort.${s}`)}
              isSelected={draft.sort === s}
              onPress={() => set({ sort: s })}
            />
          ))}
        </Group>
        <Group label={t("staffComplaints.filters.show")}>
          {SCOPE_CHOICES.map((s) => (
            <ChoiceChip
              key={s}
              label={t(`staffComplaints.scope.${s}`)}
              isSelected={draft.scope === s}
              onPress={() => set({ scope: s })}
            />
          ))}
        </Group>
        {canTriage ? (
          <Group label={t("staffComplaints.filters.triage")}>
            <ChoiceChip
              label={t("staffComplaints.filters.triageNone")}
              isSelected={draft.triage === "NONE"}
              onPress={() => set({ triage: "NONE" })}
            />
            {TRIAGE_VIEWS.map((v) => (
              <ChoiceChip
                key={v}
                label={t(`staffComplaints.triage.${v}`)}
                isSelected={draft.triage === v}
                onPress={() => set({ triage: v })}
              />
            ))}
          </Group>
        ) : null}
        <Group label={t("staffComplaints.filters.priority")}>
          <ChoiceChip
            label={t("staffComplaints.filters.allPriorities")}
            isSelected={draft.priority === ALL}
            onPress={() => set({ priority: ALL })}
          />
          {PRIORITY_OPTIONS.map((p) => {
            const v = complaintPriorityVisual(p);
            return (
              <ChoiceChip
                key={p}
                label={t(v.labelKey)}
                icon={v.icon}
                isSelected={draft.priority === p}
                onPress={() => set({ priority: p })}
              />
            );
          })}
        </Group>
        <Group label={t("staffComplaints.filters.category")}>
          <ChoiceChip
            label={t("staffComplaints.filters.allCategories")}
            isSelected={draft.categoryId === ALL}
            onPress={() => set({ categoryId: ALL })}
          />
          {categories.map((c) => (
            <ChoiceChip
              key={c.id}
              label={c.name}
              icon={categoryVisual(c.name).icon}
              isSelected={draft.categoryId === c.id}
              onPress={() => set({ categoryId: c.id })}
            />
          ))}
        </Group>
        {isCategoriesError ? (
          <Banner tone="warning" icon={CircleAlert} description={t("staffComplaints.errors.loadCategories")} />
        ) : null}
        {blocks.length > 0 ? (
          <Group label={t("staffComplaints.filters.block")}>
            <ChoiceChip
              label={t("staffComplaints.filters.allBlocks")}
              isSelected={draft.blockId === ALL}
              onPress={() => set({ blockId: ALL })}
            />
            {blocks.map((b) => (
              <ChoiceChip key={b.id} label={b.name} isSelected={draft.blockId === b.id} onPress={() => set({ blockId: b.id })} />
            ))}
            <ChoiceChip
              label={t("staffComplaints.filters.noBlock")}
              isSelected={draft.blockId === NO_BLOCK}
              onPress={() => set({ blockId: NO_BLOCK })}
            />
          </Group>
        ) : null}
        {canFilterMine ? (
          <Group label={t("staffComplaints.filters.assigned")}>
            <ChoiceChip
              label={t("staffComplaints.filters.everyone")}
              isSelected={!draft.mineOnly}
              onPress={() => set({ mineOnly: false })}
            />
            <ChoiceChip
              label={t("staffComplaints.filters.mine")}
              isSelected={draft.mineOnly}
              onPress={() => set({ mineOnly: true })}
            />
          </Group>
        ) : null}
      </SheetScrollView>
    </Sheet>
  );
}
