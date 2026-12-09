/**
 * Notice filters (web NoticesTableCard toolbar): sort (publish / expiry,
 * newest or oldest first), category and audience. The phase chips and the
 * search stay on the screen.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, ChoiceChip, Sheet, SheetScrollView, Text } from "@/design";
import { NOTICE_AUDIENCES, NOTICE_CATEGORIES } from "@/schemas/notice";

import { CATEGORY_VISUAL, DEFAULT_NOTICE_FILTERS, NOTICE_SORTS, type NoticeListFilters } from "../model";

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

export function NoticeFiltersSheet({
  isOpen,
  onOpenChange,
  filters,
  onApply,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  filters: NoticeListFilters;
  onApply: (next: NoticeListFilters) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(filters);

  useEffect(() => {
    if (isOpen) setDraft(filters);
  }, [filters, isOpen]);

  const set = (patch: Partial<NoticeListFilters>) => setDraft((d) => ({ ...d, ...patch }));

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("staffNotices.filters.title")}
      snapPoints={["80%"]}
      footer={
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button
              label={t("staffNotices.filters.clear")}
              variant="secondary"
              isFullWidth
              onPress={() => {
                onApply({ ...DEFAULT_NOTICE_FILTERS, filter: filters.filter });
                onOpenChange(false);
              }}
            />
          </View>
          <View className="flex-1">
            <Button
              label={t("staffNotices.filters.apply")}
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
        <Group label={t("staffNotices.filters.sort")}>
          {NOTICE_SORTS.map((s) => (
            <ChoiceChip key={s} label={t(`staffNotices.sort.${s}`)} isSelected={draft.sort === s} onPress={() => set({ sort: s })} />
          ))}
        </Group>
        <Group label={t("staffNotices.filters.category")}>
          <ChoiceChip
            label={t("staffNotices.filters.allCategories")}
            isSelected={draft.category === "ALL"}
            onPress={() => set({ category: "ALL" })}
          />
          {NOTICE_CATEGORIES.map((c) => (
            <ChoiceChip
              key={c}
              label={t(`staffNotices.category.${c}`)}
              icon={CATEGORY_VISUAL[c].icon}
              isSelected={draft.category === c}
              onPress={() => set({ category: c })}
            />
          ))}
        </Group>
        <Group label={t("staffNotices.filters.audience")}>
          <ChoiceChip
            label={t("staffNotices.filters.allAudiences")}
            isSelected={draft.audience === null}
            onPress={() => set({ audience: null })}
          />
          {NOTICE_AUDIENCES.map((a) => (
            <ChoiceChip
              key={a}
              label={t(`staffNotices.audience.${a}`)}
              isSelected={draft.audience === a}
              onPress={() => set({ audience: a })}
            />
          ))}
        </Group>
      </SheetScrollView>
    </Sheet>
  );
}
