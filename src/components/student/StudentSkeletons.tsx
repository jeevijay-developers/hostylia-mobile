import { Card, Skeleton } from "heroui-native";
import { ScrollView, View } from "react-native";

import { useStudentTabBarInset } from "@/hooks/use-student-tab-bar-inset";

function Shimmer({ className }: { className: string }) {
  return <Skeleton variant="shimmer" className={className} />;
}

export function StudentScreenHeaderSkeleton() {
  return (
    <View className="mb-4 flex-row items-start justify-between gap-3 px-4 pt-2">
      <View className="min-w-0 flex-1 gap-2">
        <Shimmer className="h-8 w-36 rounded-lg" />
        <Shimmer className="h-4 w-52 rounded-md" />
      </View>
      <Shimmer className="size-10 shrink-0 rounded-full" />
    </View>
  );
}

export function StudentCardSkeleton({ tall = false }: { tall?: boolean }) {
  return (
    <Card className="mx-4 mb-3 overflow-hidden">
      <Card.Body className="gap-3 p-4">
        <View className="flex-row items-center justify-between gap-3">
          <View className="min-w-0 flex-1 gap-2">
            <Shimmer className="h-4 w-32 rounded-md" />
            <Shimmer className="h-3 w-48 rounded-md" />
          </View>
          <Shimmer className="h-6 w-16 rounded-full" />
        </View>
        <View className="flex-row gap-6">
          <Shimmer className="h-10 w-20 rounded-md" />
          <Shimmer className="h-10 w-20 rounded-md" />
        </View>
        {tall ? <Shimmer className="mt-1 h-24 w-full rounded-lg" /> : null}
      </Card.Body>
    </Card>
  );
}

export function StudentCardListSkeleton({
  rows = 3,
  tall,
}: {
  rows?: number;
  tall?: boolean;
}) {
  return (
    <>
      {Array.from({ length: rows }).map((_, i) => (
        <StudentCardSkeleton key={i} tall={tall} />
      ))}
    </>
  );
}

export function StudentListScreenSkeleton({
  rows = 3,
  tall,
}: {
  rows?: number;
  tall?: boolean;
}) {
  const tabBarInset = useStudentTabBarInset();

  return (
    <ScrollView
      className="flex-1 bg-background"
      contentContainerStyle={{ paddingBottom: tabBarInset }}
      showsVerticalScrollIndicator={false}
    >
      <StudentScreenHeaderSkeleton />
      <StudentCardListSkeleton rows={rows} tall={tall} />
    </ScrollView>
  );
}

export function HomeGreetingLineSkeleton() {
  return <Shimmer className="mt-1 h-4 w-40 rounded-md" />;
}

export function HomeQuickTileSkeleton() {
  return (
    <Card className="flex-1 overflow-hidden">
      <Card.Body className="gap-2 p-4">
        <Shimmer className="h-9 w-9 rounded-lg" />
        <Shimmer className="h-3 w-16 rounded-md" />
        <Shimmer className="h-5 w-24 rounded-md" />
        <Shimmer className="h-3 w-20 rounded-md" />
      </Card.Body>
    </Card>
  );
}

export function HomeNoticesSkeleton() {
  return (
    <Card>
      <Card.Body className="gap-4 p-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <View key={i} className="flex-row items-start gap-3">
            <Shimmer className="size-8 shrink-0 rounded-full" />
            <View className="min-w-0 flex-1 gap-2">
              <Shimmer className="h-4 w-48 rounded-md" />
              <Shimmer className="h-3 w-full rounded-md" />
              <Shimmer className="h-3 w-56 rounded-md" />
            </View>
          </View>
        ))}
      </Card.Body>
    </Card>
  );
}

export function GatePassQrSkeleton() {
  return (
    <View className="items-center gap-2 py-2">
      <Shimmer className="size-40 rounded-xl" />
      <Shimmer className="h-3 w-32 rounded-md" />
    </View>
  );
}

export function CommentsSkeleton() {
  return (
    <View className="mt-2 gap-2">
      {Array.from({ length: 2 }).map((_, i) => (
        <Card key={i} variant="secondary">
          <Card.Body className="gap-2 p-3">
            <View className="flex-row items-center justify-between">
              <Shimmer className="h-3 w-24 rounded-md" />
              <Shimmer className="h-3 w-16 rounded-md" />
            </View>
            <Shimmer className="h-3 w-full rounded-md" />
            <Shimmer className="h-3 w-52 rounded-md" />
          </Card.Body>
        </Card>
      ))}
    </View>
  );
}
