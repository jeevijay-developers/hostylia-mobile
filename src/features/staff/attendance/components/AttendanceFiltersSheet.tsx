/**
 * Block / floor / room filters of the roster (web AttendanceRosterCard selects
 * + RoomSelector). Options come from the visible roster, so a block-scoped
 * Warden only sees their blocks and no option is ever empty. Choosing a block
 * resets floor and room; choosing a floor resets the room (web).
 */
import { Building2, DoorClosed, Layers, X } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, ChoiceChip, Sheet, SheetScrollView, Text } from "@/design";

import type { FilterOption } from "../model";

export interface PlaceFilters {
  blockId: string | null;
  floorId: string | null;
  roomId: string | null;
}

function Group({
  title,
  options,
  value,
  allLabel,
  icon,
  onChange,
}: {
  title: string;
  options: readonly FilterOption[];
  value: string | null;
  allLabel: string;
  icon: typeof Building2;
  onChange: (id: string | null) => void;
}) {
  const { t } = useTranslation();
  if (options.length === 0) return null;
  return (
    <View className="gap-2">
      <Text variant="footnote" color="muted" className="font-semibold uppercase" accessibilityRole="header">
        {title}
      </Text>
      <View className="flex-row flex-wrap gap-2">
        <ChoiceChip label={allLabel} isSelected={value === null} onPress={() => onChange(null)} />
        {options.map((o) => (
          <ChoiceChip
            key={o.id}
            label={t("staffAttendance.filters.withCount", { label: o.label, count: o.count })}
            icon={icon}
            isSelected={value === o.id}
            onPress={() => onChange(o.id)}
          />
        ))}
      </View>
    </View>
  );
}

export function AttendanceFiltersSheet({
  isOpen,
  onOpenChange,
  value,
  onChange,
  blocks,
  floors,
  rooms,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  value: PlaceFilters;
  onChange: (next: PlaceFilters) => void;
  blocks: readonly FilterOption[];
  floors: readonly FilterOption[];
  rooms: readonly FilterOption[];
}) {
  const { t } = useTranslation();
  const floorOptions = value.blockId ? floors.filter((f) => f.parentId === value.blockId) : floors;
  const floorIds = new Set(floorOptions.map((f) => f.id));
  const roomOptions = value.floorId
    ? rooms.filter((r) => r.parentId === value.floorId)
    : value.blockId
      ? rooms.filter((r) => r.parentId !== null && floorIds.has(r.parentId))
      : rooms;
  const isFiltered = value.blockId !== null || value.floorId !== null || value.roomId !== null;

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("staffAttendance.filters.title")}
      snapPoints={["70%"]}
      footer={
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button
              label={t("staffAttendance.filters.clear")}
              icon={X}
              variant="secondary"
              isFullWidth
              isDisabled={!isFiltered}
              onPress={() => onChange({ blockId: null, floorId: null, roomId: null })}
            />
          </View>
          <View className="flex-1">
            <Button label={t("common.done")} isFullWidth onPress={() => onOpenChange(false)} />
          </View>
        </View>
      }
    >
      <SheetScrollView contentContainerStyle={{ gap: 20, paddingBottom: 12 }}>
        <Group
          title={t("staffAttendance.filters.block")}
          options={blocks}
          value={value.blockId}
          allLabel={t("staffAttendance.filters.allBlocks")}
          icon={Building2}
          onChange={(blockId) => onChange({ blockId, floorId: null, roomId: null })}
        />
        <Group
          title={t("staffAttendance.filters.floor")}
          options={floorOptions}
          value={value.floorId}
          allLabel={t("staffAttendance.filters.allFloors")}
          icon={Layers}
          onChange={(floorId) => onChange({ ...value, floorId, roomId: null })}
        />
        <Group
          title={t("staffAttendance.filters.room")}
          options={roomOptions}
          value={value.roomId}
          allLabel={t("staffAttendance.filters.allRooms")}
          icon={DoorClosed}
          onChange={(roomId) => onChange({ ...value, roomId })}
        />
        {blocks.length === 0 && floors.length === 0 && rooms.length === 0 ? (
          <Text variant="subhead" color="muted">
            {t("staffAttendance.filters.none")}
          </Text>
        ) : null}
      </SheetScrollView>
    </Sheet>
  );
}
