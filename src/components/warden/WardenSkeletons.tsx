import { Skeleton } from "heroui-native";
import { ScrollView, View } from "react-native";

import { useWardenTabBarInset } from "@/hooks/use-warden-tab-bar-inset";

function Shimmer({ className }: { className: string }) {
  return <Skeleton variant="shimmer" className={className} />;
}

export function WardenKpiCardSkeleton() {
  return (
    <View className="min-h-23 w-full justify-between rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-start justify-between gap-2">
        <Shimmer className="h-4 w-24 rounded-md" />
        <Shimmer className="size-4 rounded-md" />
      </View>
      <Shimmer className="mt-3 h-8 w-14 rounded-lg" />
    </View>
  );
}

export function WardenKpiGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <View className="-mx-1.5 flex-row flex-wrap">
      {Array.from({ length: count }).map((_, i) => (
        <View key={i} className="w-1/2 px-1.5 pb-3">
          <WardenKpiCardSkeleton />
        </View>
      ))}
    </View>
  );
}

export function WardenActivityRowSkeleton() {
  return (
    <View className="flex-row items-start gap-3 py-2">
      <Shimmer className="size-8 shrink-0 rounded-full" />
      <View className="min-w-0 flex-1 gap-2">
        <Shimmer className="h-4 w-28 rounded-md" />
        <Shimmer className="h-3 w-full rounded-md" />
        <Shimmer className="h-3 w-36 rounded-md" />
      </View>
    </View>
  );
}

export function WardenActivityListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <WardenActivityRowSkeleton key={i} />
      ))}
    </>
  );
}

export function WardenSearchBarSkeleton() {
  return <Shimmer className="h-11 w-full rounded-xl" />;
}

export function WardenListRowSkeleton() {
  return (
    <View className="flex-row items-center gap-3 border-b border-border bg-card px-4 py-3.5">
      <Shimmer className="size-10 shrink-0 rounded-full" />
      <View className="min-w-0 flex-1 gap-2">
        <Shimmer className="h-4 w-36 rounded-md" />
        <Shimmer className="h-3 w-52 rounded-md" />
      </View>
      <Shimmer className="h-4 w-3 rounded-md" />
    </View>
  );
}

export function WardenListRowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <WardenListRowSkeleton key={i} />
      ))}
    </>
  );
}

export function WardenSearchListSkeleton({
  rows = 6,
  showSearch = true,
}: {
  rows?: number;
  showSearch?: boolean;
}) {
  const tabBarInset = useWardenTabBarInset();

  return (
    <ScrollView
      className="flex-1"
      contentContainerStyle={{ paddingBottom: tabBarInset }}
      showsVerticalScrollIndicator={false}
    >
      {showSearch ? (
        <View className="px-4 pb-3 pt-3">
          <WardenSearchBarSkeleton />
        </View>
      ) : null}
      <View className="px-4 py-2">
        <Shimmer className="h-3 w-24 rounded-md" />
      </View>
      <WardenListRowsSkeleton rows={rows} />
    </ScrollView>
  );
}

export function WardenComplaintCardSkeleton() {
  return (
    <View className="mx-4 mb-3 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-start justify-between gap-3">
        <View className="min-w-0 flex-1 gap-2">
          <Shimmer className="h-4 w-40 rounded-md" />
          <Shimmer className="h-3 w-full rounded-md" />
          <Shimmer className="h-3 w-56 rounded-md" />
        </View>
        <Shimmer className="h-6 w-16 shrink-0 rounded-full" />
      </View>
      <View className="mt-3 flex-row gap-2">
        <Shimmer className="h-5 w-20 rounded-full" />
        <Shimmer className="h-5 w-24 rounded-full" />
      </View>
    </View>
  );
}

export function WardenComplaintListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <WardenComplaintCardSkeleton key={i} />
      ))}
    </>
  );
}

export function WardenAttendanceSummarySkeleton() {
  return (
    <View className="flex-row gap-2 px-4 pt-3 pb-1">
      {Array.from({ length: 4 }).map((_, i) => (
        <View key={i} className="flex-1 items-center rounded-xl bg-default-soft-hover py-2">
          <Shimmer className="h-6 w-8 rounded-md" />
          <Shimmer className="mt-1 h-3 w-12 rounded-md" />
        </View>
      ))}
    </View>
  );
}

export function WardenAttendanceCardSkeleton() {
  return (
    <View className="mx-4 mb-3 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-center justify-between gap-3">
        <View className="min-w-0 flex-1 gap-2">
          <Shimmer className="h-4 w-32 rounded-md" />
          <Shimmer className="h-3 w-24 rounded-md" />
        </View>
        <Shimmer className="h-8 w-20 rounded-full" />
      </View>
    </View>
  );
}

export function WardenAttendanceScreenSkeleton() {
  const tabBarInset = useWardenTabBarInset();

  return (
    <ScrollView
      className="flex-1"
      contentContainerStyle={{ paddingBottom: tabBarInset + 72 }}
      showsVerticalScrollIndicator={false}
    >
      <View className="flex-row items-center justify-between px-4 py-3">
        <Shimmer className="size-11 rounded-full" />
        <Shimmer className="h-5 w-32 rounded-md" />
        <Shimmer className="size-11 rounded-full" />
      </View>
      <WardenAttendanceSummarySkeleton />
      <View className="gap-3 px-4 py-3">
        <WardenSearchBarSkeleton />
        <Shimmer className="h-3 w-20 rounded-md" />
        <View className="flex-row gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Shimmer key={i} className="h-11 w-16 rounded-full" />
          ))}
        </View>
        <Shimmer className="h-3 w-24 rounded-md" />
        <View className="flex-row flex-wrap gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Shimmer key={i} className="h-11 w-20 rounded-full" />
          ))}
        </View>
      </View>
      {Array.from({ length: 5 }).map((_, i) => (
        <WardenAttendanceCardSkeleton key={i} />
      ))}
    </ScrollView>
  );
}

export function WardenGateCardSkeleton() {
  return (
    <View className="mx-4 mb-3 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-start gap-3">
        <Shimmer className="size-10 shrink-0 rounded-full" />
        <View className="min-w-0 flex-1 gap-2">
          <Shimmer className="h-4 w-36 rounded-md" />
          <Shimmer className="h-3 w-48 rounded-md" />
          <Shimmer className="h-3 w-full rounded-md" />
        </View>
        <Shimmer className="h-6 w-16 shrink-0 rounded-full" />
      </View>
      <View className="mt-3 flex-row gap-2">
        <Shimmer className="h-10 flex-1 rounded-xl" />
        <Shimmer className="h-10 flex-1 rounded-xl" />
      </View>
    </View>
  );
}

export function WardenGateListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <WardenGateCardSkeleton key={i} />
      ))}
    </>
  );
}

export function WardenNotificationRowSkeleton() {
  return (
    <View className="border-b border-border px-4 py-3.5">
      <View className="flex-row items-start justify-between gap-2">
        <Shimmer className="h-4 w-48 rounded-md" />
        <Shimmer className="mt-1.5 size-2 shrink-0 rounded-full" />
      </View>
      <Shimmer className="mt-2 h-3 w-full rounded-md" />
      <Shimmer className="mt-2 h-3 w-32 rounded-md" />
    </View>
  );
}

export function WardenNotificationsSkeleton({ rows = 8 }: { rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <WardenNotificationRowSkeleton key={i} />
      ))}
    </>
  );
}

export function WardenProfileSkeleton() {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      <View className="mb-4 rounded-3xl border border-border bg-card p-4">
        <View className="flex-row items-start gap-3">
          <Shimmer className="size-20 rounded-full" />
          <View className="min-w-0 flex-1 gap-2">
            <View className="flex-row items-start justify-between gap-2">
              <View className="min-w-0 flex-1 gap-2">
                <Shimmer className="h-6 w-36 rounded-md" />
                <Shimmer className="h-4 w-20 rounded-md" />
                <Shimmer className="h-3 w-44 rounded-md" />
              </View>
              <Shimmer className="h-9 w-16 rounded-full" />
            </View>
          </View>
        </View>
      </View>
      {Array.from({ length: 3 }).map((_, i) => (
        <View key={i} className="mb-3 flex-row items-center gap-3 rounded-2xl border border-border bg-card px-4 py-3.5">
          <Shimmer className="size-11 rounded-xl" />
          <View className="min-w-0 flex-1 gap-2">
            <Shimmer className="h-4 w-36 rounded-md" />
            <Shimmer className="h-3 w-52 rounded-md" />
          </View>
          <Shimmer className="size-4 rounded-md" />
        </View>
      ))}
      <Shimmer className="mt-2 h-11 w-28 self-center rounded-md" />
    </ScrollView>
  );
}

export function WardenProfileEditSkeleton() {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      <View className="gap-4 rounded-2xl border border-border bg-card p-4">
        {Array.from({ length: 8 }).map((_, i) => (
          <View key={i} className="gap-1.5">
            <Shimmer className="h-3 w-20 rounded-md" />
            <Shimmer className="h-11 w-full rounded-xl" />
          </View>
        ))}
      </View>
      <Shimmer className="mt-4 h-11 w-full rounded-xl" />
    </ScrollView>
  );
}

export function WardenReportsSkeleton() {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      <View className="gap-4">
        {Array.from({ length: 3 }).map((_, section) => (
          <View key={section} className="gap-3 rounded-2xl border border-border bg-card p-4">
            <Shimmer className="h-5 w-36 rounded-md" />
            <View className="flex-row gap-3">
              <WardenKpiCardSkeleton />
              <WardenKpiCardSkeleton />
            </View>
            {section === 1 ? (
              <View className="flex-row flex-wrap gap-2">
                {Array.from({ length: 4 }).map((_, i) => (
                  <View key={i} className="min-w-[45%] flex-1 rounded-xl bg-default-soft-hover p-3">
                    <Shimmer className="h-3 w-16 rounded-md" />
                    <Shimmer className="mt-2 h-6 w-10 rounded-md" />
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

export function WardenStudentDetailSkeleton() {
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
      <View className="mx-4 mt-5 rounded-2xl border border-border bg-card px-5 pb-4 pt-5">
        <Shimmer className="h-7 w-48 rounded-md" />
        <Shimmer className="mt-2 h-4 w-32 rounded-md" />
        <Shimmer className="mt-3 h-6 w-20 rounded-full" />
        {Array.from({ length: 3 }).map((_, i) => (
          <View key={i} className="mt-4">
            <Shimmer className="mb-2 h-3 w-28 rounded-md" />
            {Array.from({ length: 3 }).map((_, j) => (
              <View key={j} className="flex-row justify-between border-b border-border py-3">
                <Shimmer className="h-4 w-24 rounded-md" />
                <Shimmer className="h-4 w-32 rounded-md" />
              </View>
            ))}
          </View>
        ))}
      </View>
      <View className="mx-4 mt-4 rounded-2xl border border-border bg-card p-4">
        <Shimmer className="h-5 w-40 rounded-md" />
        <Shimmer className="mt-2 h-3 w-56 rounded-md" />
        <Shimmer className="mt-4 h-16 w-full rounded-xl" />
      </View>
    </ScrollView>
  );
}

export function WardenMessMenuSkeleton() {
  return (
    <View className="gap-3 rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-1 gap-2">
          <Shimmer className="h-4 w-36 rounded-md" />
          <Shimmer className="h-3 w-24 rounded-md" />
        </View>
        <Shimmer className="size-11 rounded-xl" />
      </View>
      <Shimmer className="h-3 w-full rounded-md" />
      <Shimmer className="h-3 w-40 rounded-md" />
      <View className="border-t border-border pt-3">
        <Shimmer className="mb-2 h-3 w-20 rounded-md" />
        <View className="flex-row gap-2">
          <Shimmer className="h-11 flex-1 rounded-xl" />
          <Shimmer className="h-11 flex-1 rounded-xl" />
          <Shimmer className="h-11 w-16 rounded-xl" />
        </View>
      </View>
    </View>
  );
}

export function WardenMessScreenSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <>
      <Shimmer className="mb-4 h-14 w-full rounded-2xl" />
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} className="mb-3">
          <WardenMessMenuSkeleton />
        </View>
      ))}
    </>
  );
}

export function WardenNoticeCardSkeleton() {
  return (
    <View className="rounded-2xl border border-border bg-card p-4">
      <View className="flex-row items-start gap-3">
        <Shimmer className="size-9 shrink-0 rounded-xl" />
        <View className="flex-1 gap-2">
          <Shimmer className="h-4 w-40 rounded-md" />
          <Shimmer className="h-3 w-full rounded-md" />
          <Shimmer className="h-3 w-56 rounded-md" />
          <Shimmer className="h-3 w-32 rounded-md" />
        </View>
      </View>
    </View>
  );
}

export function WardenNoticesListSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <View className="gap-3">
      {Array.from({ length: rows }).map((_, i) => (
        <WardenNoticeCardSkeleton key={i} />
      ))}
    </View>
  );
}

export function WardenSectionCardSkeleton({
  rows = 3,
  titleWidth = "w-32",
}: {
  rows?: number;
  titleWidth?: string;
}) {
  return (
    <View className="rounded-2xl border border-border bg-card px-4 py-3.5">
      <Shimmer className={`mb-3 h-5 ${titleWidth} rounded-md`} />
      <WardenActivityListSkeleton rows={rows} />
    </View>
  );
}

export function WardenKycQueueSkeleton({ rows = 2 }: { rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} className="mb-3 rounded-xl border border-border bg-default p-3">
          <View className="flex-row items-center gap-3">
            <Shimmer className="size-9 rounded-full" />
            <View className="min-w-0 flex-1 gap-2">
              <Shimmer className="h-4 w-32 rounded-md" />
              <Shimmer className="h-3 w-48 rounded-md" />
            </View>
          </View>
          <View className="mt-3 flex-row gap-2">
            <Shimmer className="h-10 flex-1 rounded-xl" />
            <Shimmer className="h-10 flex-1 rounded-xl" />
          </View>
        </View>
      ))}
    </>
  );
}

export function WardenActivityFeedSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <View className="gap-3 p-4">
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} className="flex-row gap-3 rounded-2xl border border-border bg-card p-4">
          <Shimmer className="size-9 shrink-0 rounded-full" />
          <View className="min-w-0 flex-1 gap-2">
            <Shimmer className="h-4 w-28 rounded-md" />
            <Shimmer className="h-3 w-full rounded-md" />
            <Shimmer className="h-3 w-36 rounded-md" />
          </View>
        </View>
      ))}
    </View>
  );
}

export function WardenCommentsSkeleton() {
  return (
    <View className="mt-2 gap-2">
      {Array.from({ length: 2 }).map((_, i) => (
        <View key={i} className="rounded-xl bg-default p-3">
          <View className="mb-2 flex-row items-center justify-between">
            <Shimmer className="h-3 w-24 rounded-md" />
            <Shimmer className="h-3 w-16 rounded-md" />
          </View>
          <Shimmer className="h-3 w-full rounded-md" />
          <Shimmer className="h-3 w-52 rounded-md" />
        </View>
      ))}
    </View>
  );
}

export function WardenChipRowSkeleton({ count = 4 }: { count?: number }) {
  return (
    <View className="flex-row flex-wrap gap-2 px-4 py-2">
      {Array.from({ length: count }).map((_, i) => (
        <Shimmer key={i} className="h-11 w-20 rounded-full" />
      ))}
    </View>
  );
}
