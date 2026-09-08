import { Select, Skeleton } from "heroui-native";
import {
  Pressable,
  Text,
  TextInput,
  View,
} from "react-native";

import { useThemeColors } from "@/theme/use-theme-colors";

export type WardenFilterOption = { value: string; label: string };

/** Compact dropdown used in place of horizontal filter chip carousels. */
export function WardenFilterSelect({
  label,
  value,
  onChange,
  options,
  placeholder,
  className,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: WardenFilterOption[];
  placeholder?: string;
  className?: string;
}) {
  const selected = options.find((o) => o.value === value);

  return (
    <View className={className ?? "min-w-0 flex-1"}>
      <Text className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label}
      </Text>
      <Select
        presentation="bottom-sheet"
        value={selected}
        onValueChange={(option) => {
          if (!option || Array.isArray(option)) return;
          onChange(option.value);
        }}
      >
        <Select.Trigger className="w-full min-h-11 rounded-xl border border-border bg-card px-3">
          <Select.Value placeholder={placeholder ?? label} />
          <Select.TriggerIndicator />
        </Select.Trigger>
        <Select.Portal>
          <Select.Overlay className="bg-default-soft" />
          <Select.Content presentation="bottom-sheet" snapPoints={["40%", "65%"]}>
            <Select.Close />
            <Select.ListLabel>{label}</Select.ListLabel>
            {options.map((option) => (
              <Select.Item
                key={option.value}
                value={option.value}
                label={option.label}
              />
            ))}
          </Select.Content>
        </Select.Portal>
      </Select>
    </View>
  );
}

type IconComp = React.ComponentType<{
  size: number;
  color: string;
  strokeWidth?: number;
}>;

export function WardenKpiCard({
  icon: Icon,
  label,
  value,
  loading,
  tone = "primary",
  onPress,
}: {
  icon: IconComp;
  label: string;
  value: number | string;
  loading?: boolean;
  tone?: "primary" | "success" | "destructive" | "warning" | "info" | "muted";
  onPress?: () => void;
}) {
  const colors = useThemeColors();
  const toneMap = {
    primary: { fg: colors.primary, bg: colors.primarySoft },
    success: { fg: colors.success, bg: colors.successSoft },
    destructive: { fg: colors.destructive, bg: colors.destructiveSoft },
    warning: { fg: colors.warning, bg: colors.warningSoft },
    info: { fg: colors.info, bg: colors.infoSoft },
    muted: { fg: colors.mutedForeground, bg: colors.muted },
  } as const;
  const { fg } = toneMap[tone];

  const inner = (
    <View className="min-h-23 w-full justify-between rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-start justify-between gap-2">
        <Text
          className="min-w-0 flex-1 text-sm font-medium leading-snug text-muted-foreground"
          numberOfLines={2}
        >
          {label}
        </Text>
        <Icon size={16} color={fg} strokeWidth={2} />
      </View>
      <View className="mt-3">
        {loading ? (
          <Skeleton variant="shimmer" className="h-8 w-14 rounded-lg" />
        ) : (
          <Text className="text-3xl font-semibold tracking-tight text-foreground">
            {value}
          </Text>
        )}
      </View>
    </View>
  );

  if (onPress) {
    return (
      <Pressable
        className="w-full"
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
      >
        {inner}
      </Pressable>
    );
  }
  return <View className="w-full">{inner}</View>;
}

export function WardenSectionCard({
  title,
  titleAccessory,
  actionLabel,
  onAction,
  children,
}: {
  title: string;
  titleAccessory?: React.ReactNode;
  actionLabel?: string;
  onAction?: () => void;
  children: React.ReactNode;
}) {
  return (
    <View className="rounded-2xl border border-border bg-card px-4 py-3.5">
      <View className="mb-2 flex-row items-center justify-between">
        <View className="flex-row items-center gap-2">
          {titleAccessory}
          <Text className="text-base font-semibold text-foreground">
            {title}
          </Text>
        </View>
        {actionLabel && onAction ? (
          <Pressable
            onPress={onAction}
            accessibilityRole="button"
            hitSlop={8}
            className="min-h-11 justify-center px-1"
          >
            <Text className="text-sm font-medium text-primary">
              {actionLabel}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

export function WardenStatusChip({
  label,
  tone = "muted",
}: {
  label: string;
  tone?: "primary" | "success" | "destructive" | "warning" | "info" | "muted";
}) {
  const colors = useThemeColors();
  const map = {
    primary: { fg: colors.primary, bg: colors.primarySoft },
    success: { fg: colors.success, bg: colors.successSoft },
    destructive: { fg: colors.destructive, bg: colors.destructiveSoft },
    warning: { fg: colors.warning, bg: colors.warningSoft },
    info: { fg: colors.info, bg: colors.infoSoft },
    muted: { fg: colors.mutedForeground, bg: colors.muted },
  } as const;
  const { fg, bg } = map[tone];
  return (
    <View
      className="self-start rounded-full px-2.5 py-1"
      style={{ backgroundColor: bg }}
    >
      <Text style={{ color: fg, fontSize: 11, fontWeight: "600" }}>
        {label}
      </Text>
    </View>
  );
}

export function WardenSearchBar({
  value,
  onChangeText,
  placeholder,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder: string;
}) {
  const colors = useThemeColors();
  return (
    <View className="flex-row items-center gap-2 rounded-xl border border-border bg-card px-3">
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.mutedForeground}
        className="min-h-11 flex-1 text-sm text-foreground"
        accessibilityLabel={placeholder}
      />
    </View>
  );
}

export function WardenFilterChips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onPress={() => onChange(opt.value)}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            className={`min-h-11 items-center justify-center rounded-full border px-3 ${
              active ? "border-primary bg-primary/15" : "border-border bg-card"
            }`}
          >
            <Text
              className={`text-xs font-medium ${active ? "text-primary" : "text-muted-foreground"}`}
            >
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function WardenEmptyState({
  title,
  description,
}: {
  title: string;
  description?: string;
}) {
  return (
    <View className="items-center px-4 py-8">
      <Text className="text-center text-sm font-medium text-foreground">
        {title}
      </Text>
      {description ? (
        <Text className="mt-1 text-center text-xs text-muted-foreground">
          {description}
        </Text>
      ) : null}
    </View>
  );
}

export function WardenErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <View className="items-center px-4 py-8">
      <Text className="text-center text-sm text-destructive">{message}</Text>
      {onRetry ? (
        <Pressable
          onPress={onRetry}
          accessibilityRole="button"
          className="mt-3 min-h-11 justify-center px-4"
        >
          <Text className="text-sm font-medium text-primary">Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export { WardenListRowsSkeleton as WardenListSkeleton } from "@/components/warden/WardenSkeletons";
