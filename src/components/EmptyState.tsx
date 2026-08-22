/**
 * Shared empty-state shell used across all placeholder tabs.
 * Shows an illustration, title, optional description, and optional CTA.
 */
import { Pressable, Text, View } from "react-native";
import type React from "react";

interface EmptyStateProps {
  illustration?: React.ReactNode;
  title: string;
  description?: string;
  action?: {
    label: string;
    onPress: () => void;
  };
}

export function EmptyState({ illustration, title, description, action }: EmptyStateProps) {
  return (
    <View className="flex-1 items-center justify-center px-8 py-12">
      {illustration ? <View className="mb-6 opacity-90">{illustration}</View> : null}

      <Text className="text-center text-lg font-semibold text-foreground">{title}</Text>

      {description ? (
        <Text className="mt-2 text-center text-sm leading-5 text-muted-foreground">
          {description}
        </Text>
      ) : null}

      {action ? (
        <Pressable
          accessibilityRole="button"
          className="mt-6 rounded-lg bg-primary px-6 py-3"
          onPress={action.onPress}
        >
          <Text className="font-medium text-primary-foreground">{action.label}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
