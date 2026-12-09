/**
 * ParentScopeGate: the loading / error / "access pending" frame every
 * parent screen renders before its content (web `ParentPageFrame`).
 *
 * - loading: skeletons shaped like the screen that follows (default: the
 *   child strip + a card; Home passes the hero variant, Chat its thread), no
 *   spinner flash; also while a notification link is switching to another
 *   linked child, so the previous child's data never flashes under it.
 * - error: the linked-children read failed on first load; Retry.
 * - empty: no linked child in this hostel. Friendly "waiting for the hostel"
 *   copy with "Check again" and, when the parent has a child at another
 *   hostel, a row per child that switches workspace.
 * - ready: `children(child)`.
 *
 * Pass `requireFlag` to show a "not shared with you" state when the
 * hostel turned that permission off for the selected child. That state keeps
 * the child strip (Switch to a sibling right there, web ParentPageFrame) and
 * pull-to-refresh (picks up a flag the hostel just turned on).
 */
import { CircleAlert, Lock, RefreshCw, Users } from "lucide-react-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Button,
  Card,
  EmptyState,
  Eyebrow,
  ListRow,
  ListSeparator,
  Reveal,
  Screen,
  Skeleton,
  SkeletonCard,
  SkeletonCircle,
  StorageAvatar,
  Text,
} from "@/design";
import { useWorkspace } from "@/features/auth/use-workspace";
import type { ParentChild } from "@/lib/parent";

import { ChildContextBar } from "./ChildContextBar";
import { useParentScope, type ParentScope } from "./scope";

export type ParentFlag = keyof Pick<
  ParentChild,
  | "can_view_attendance"
  | "can_view_complaints"
  | "can_view_gate_events"
  | "can_pay_fees"
  | "can_view_child_profile"
  | "can_view_finance"
  | "can_view_notices"
  | "can_view_room_allocation"
  | "can_view_documents"
>;

/** Default frame skeleton: the child strip + a card (most parent screens). */
export function ParentStripSkeleton() {
  const { t } = useTranslation();
  return (
    <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <View
        className="flex-row items-center gap-3 rounded-card border border-border bg-card px-4 py-3"
        style={{ borderCurve: "continuous" }}
      >
        <SkeletonCircle size={40} />
        <View className="flex-1 gap-2">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="h-3 w-24" />
        </View>
      </View>
      <SkeletonCard lines={3} />
      <SkeletonCard lines={2} />
    </View>
  );
}

/** Home-shaped skeleton (greeting + hero + cards). */
export function ParentLoadingSkeleton() {
  const { t } = useTranslation();
  return (
    <View className="gap-4" accessibilityRole="progressbar" accessibilityLabel={t("common.loading")}>
      <View className="gap-2 px-1">
        <Skeleton className="h-3.5 w-32" />
        <Skeleton className="h-7 w-56 rounded-lg" />
      </View>
      <View className="gap-4 rounded-card border border-border bg-card p-4" style={{ borderCurve: "continuous" }}>
        <View className="flex-row items-center gap-4">
          <SkeletonCircle size={72} />
          <View className="flex-1 gap-2">
            <Skeleton className="h-6 w-40 rounded-lg" />
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </View>
        </View>
        <Skeleton className="h-14 w-full rounded-2xl" />
      </View>
      <SkeletonCard lines={2} />
      <View className="flex-row gap-3">
        <View className="flex-1">
          <SkeletonCard lines={1} />
        </View>
        <View className="flex-1">
          <SkeletonCard lines={1} />
        </View>
      </View>
    </View>
  );
}

function AccessPending({ scope }: { scope: ParentScope }) {
  const { t } = useTranslation();
  const { switchWorkspace } = useWorkspace();
  const switchable = scope.otherHostels.filter((o) => o.workspaceKey !== null);
  return (
    <View className="gap-4">
      <Reveal index={0}>
        <Card className="items-center gap-3 py-8">
          <EmptyState
            icon={Users}
            tone="brand"
            title={t("parentScope.pending.title")}
            description={t("parentScope.pending.body")}
            isCompact
          />
          <Button
            label={t("parentScope.pending.checkAgain")}
            icon={RefreshCw}
            variant="secondary"
            size="md"
            isLoading={scope.isRefetching}
            onPress={scope.refetch}
          />
        </Card>
      </Reveal>
      {switchable.length > 0 ? (
        <Reveal index={1}>
          <View className="gap-2">
            <Eyebrow variant="footnote" className="px-4" accessibilityRole="header">
              {t("parentScope.otherHostels")}
            </Eyebrow>
            <Card padded={false}>
              {switchable.map((o, index) => (
                <View key={o.child.student_id}>
                  {index > 0 ? <ListSeparator /> : null}
                  <ListRow
                    title={o.child.student_name}
                    subtitle={o.child.property_name || undefined}
                    leading={<StorageAvatar path={o.child.photo_path} name={o.child.student_name} size="md" isDecorative />}
                    accessibilityHint={t("parentScope.switchHostelHint")}
                    onPress={() => {
                      if (o.workspaceKey) void switchWorkspace(o.workspaceKey);
                    }}
                  />
                </View>
              ))}
            </Card>
          </View>
        </Reveal>
      ) : null}
      <Text variant="footnote" color="muted" className="px-2 text-center">
        {t("parentScope.pending.footer")}
      </Text>
    </View>
  );
}

/** "Not shared with you" for a flag the hostel turned off for this child. */
export function ParentNotShared({ childName }: { childName: string }) {
  const { t } = useTranslation();
  return (
    <Card>
      <EmptyState
        icon={Lock}
        title={t("parentScope.notShared.title")}
        description={t("parentScope.notShared.body", { name: childName })}
        isCompact
      />
    </Card>
  );
}

/**
 * The full "not shared" screen: the child strip (Switch to a sibling where
 * the parent is), the card, and pull-to-refresh for a flag just turned on.
 */
export function ParentNotSharedScreen({ child, scope }: { child: ParentChild; scope: ParentScope }) {
  return (
    <Screen refreshing={scope.isRefetching} onRefresh={scope.refetch}>
      <Reveal index={0}>
        <ChildContextBar child={child} scope={scope} />
      </Reveal>
      <Reveal index={1}>
        <ParentNotShared childName={child.student_name} />
      </Reveal>
    </Screen>
  );
}

export function ParentScopeGate({
  requireFlag,
  skeleton,
  children,
}: {
  requireFlag?: ParentFlag;
  /** Loading frame shaped like the screen (default `ParentStripSkeleton`). */
  skeleton?: ReactNode;
  children: (child: ParentChild, scope: ParentScope) => ReactNode;
}) {
  const { t } = useTranslation();
  const scope = useParentScope();

  if (scope.status === "loading" || (scope.status === "ready" && scope.isApplyingLink)) {
    return <Screen scrollEnabled={false}>{skeleton ?? <ParentStripSkeleton />}</Screen>;
  }
  if (scope.status === "error") {
    return (
      <Screen>
        <EmptyState
          icon={CircleAlert}
          tone="danger"
          title={t("parentScope.error.title")}
          description={t("parentScope.error.body")}
          action={{ label: t("common.retry"), onPress: scope.refetch }}
        />
      </Screen>
    );
  }
  if (scope.status === "empty" || !scope.child) {
    return (
      <Screen refreshing={scope.isRefetching} onRefresh={scope.refetch}>
        <AccessPending scope={scope} />
      </Screen>
    );
  }
  if (requireFlag && !scope.child[requireFlag]) {
    return <ParentNotSharedScreen child={scope.child} scope={scope} />;
  }
  return <>{children(scope.child, scope)}</>;
}
