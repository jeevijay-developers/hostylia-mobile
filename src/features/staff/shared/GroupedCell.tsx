/**
 * One cell of an inset-grouped FlashList (iOS Settings style): solid card
 * surface, rounded first / last cell, inset separator inside the cell. The
 * pattern the Students, Attendance, Leave and Notices lists repeat; new staff
 * lists (Messages, Staff roster, Vacancy, Reports) use this one.
 */
import type { ReactNode } from "react";
import { View } from "react-native";

import { cx, ListSeparator, SkeletonListRow } from "@/design";

export function GroupedCell({ index, count, children }: { index: number; count: number; children: ReactNode }) {
  return (
    <View
      className={cx(
        "mx-4 overflow-hidden bg-card",
        index === 0 && "rounded-t-2xl",
        index === count - 1 && "rounded-b-2xl",
      )}
    >
      {index > 0 ? <ListSeparator isInset /> : null}
      {children}
    </View>
  );
}

export function SkeletonRows({ rows, label }: { rows: number; label: string }) {
  return (
    <View accessible accessibilityLabel={label}>
      {Array.from({ length: rows }, (_, i) => (
        <View key={i}>
          {i > 0 ? <ListSeparator isInset /> : null}
          <SkeletonListRow />
        </View>
      ))}
    </View>
  );
}
