/**
 * Skeleton: shimmer placeholders (HeroUI Skeleton, Reanimated-driven).
 * With the OS "Reduce Motion" setting on, the shimmer becomes a static
 * block. Shape with classes: `<Skeleton className="h-4 w-24 rounded-md" />`.
 *
 * Presets keep loading states consistent across screens:
 * `SkeletonText` (lines), `SkeletonCircle` (avatar), `SkeletonCard`
 * (title + lines inside a card), `GlassSkeletonCard` (the same on a
 * frosted Liquid Glass card), `SkeletonListRow`, `SkeletonStatTile`.
 * Mark a loading region with `accessibilityLabel={t("common.loading")}`
 * on its container; the blocks themselves are hidden from screen readers.
 */
import { Skeleton as HeroSkeleton } from "heroui-native";
import { View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

import { cx } from "@/design/cx";
import { FrostCard } from "@/design/LiquidGlass";

export type SkeletonProps = { className?: string };

export function Skeleton({ className }: SkeletonProps) {
  const reduceMotion = useReducedMotion();
  return (
    <HeroSkeleton
      variant={reduceMotion ? "none" : "shimmer"}
      className={cx("rounded-md", className)}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    />
  );
}

/** Text block: `lines` bars, the last one shorter. */
export function SkeletonText({ lines = 2, className }: { lines?: number; className?: string }) {
  return (
    <View className={cx("gap-2", className)}>
      {Array.from({ length: lines }, (_, i) => (
        <Skeleton key={i} className={i === lines - 1 && lines > 1 ? "h-3.5 w-2/3" : "h-3.5 w-full"} />
      ))}
    </View>
  );
}

/** Circle for avatars and icon wells. `size` in dp (default 40). */
export function SkeletonCircle({ size = 40 }: { size?: number }) {
  return (
    <View style={{ width: size, height: size }}>
      <Skeleton className="h-full w-full rounded-full" />
    </View>
  );
}

export function SkeletonCard({ lines = 2, className }: { lines?: number; className?: string }) {
  return (
    <View
      className={cx("gap-3 rounded-card border border-border bg-card p-4", className)}
      style={{ borderCurve: "continuous" }}
    >
      <Skeleton className="h-4 w-1/3" />
      <SkeletonText lines={lines} />
    </View>
  );
}

/** `SkeletonCard` for glass screens: title + lines on a `FrostCard`. */
export function GlassSkeletonCard({ lines = 2, minHeight }: { lines?: number; minHeight?: number }) {
  return (
    <FrostCard radius={22} style={{ padding: 16, gap: 12, minHeight }}>
      <Skeleton className="h-4 w-1/3" />
      <SkeletonText lines={lines} />
    </FrostCard>
  );
}

export function SkeletonListRow() {
  return (
    <View className="flex-row items-center gap-3 px-4 py-3">
      <SkeletonCircle size={36} />
      <View className="flex-1 gap-2">
        <Skeleton className="h-3.5 w-1/2" />
        <Skeleton className="h-3 w-1/3" />
      </View>
    </View>
  );
}

export function SkeletonStatTile() {
  return (
    <View
      className="min-h-24 justify-between rounded-card border border-border bg-card p-4"
      style={{ borderCurve: "continuous" }}
    >
      <View className="flex-row items-start justify-between">
        <Skeleton className="h-3.5 w-20" />
        <Skeleton className="h-9 w-9 rounded-xl" />
      </View>
      <Skeleton className="mt-3 h-7 w-16 rounded-lg" />
    </View>
  );
}
