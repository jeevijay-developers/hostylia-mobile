/**
 * ChildContextBar: the compact "whose data is this" strip at the top of the
 * child-scoped parent tabs (Attendance, Gate Pass). Photo, name, hostel /
 * room line (room only with `can_view_room_allocation`), an optional live
 * pill, and Switch when another linked child can be picked.
 *
 * A parent with two children must never wonder whose attendance they are
 * reading, so every child-scoped tab starts with it (web ChildHeaderCard).
 * Pushed details use the lighter `ChildContextCaption`.
 * `ChildSwitchChip` is the one Switch control (also on the Home hero).
 */
import { useRouter } from "expo-router";
import { ArrowLeftRight } from "lucide-react-native";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import { Card, StorageAvatar, Text, haptics } from "@/design";
import type { ParentChild } from "@/lib/parent";
import { parentStack } from "@/lib/routes";
import { useCSSColor } from "@/theme/use-theme-colors";

import { childPlacementLine } from "./format";
import type { ParentScope } from "./scope";

export function canSwitchChild(scope: ParentScope): boolean {
  return scope.children.length > 1 || scope.otherHostels.some((o) => o.workspaceKey !== null);
}

/**
 * The one "Switch child" chip (Home hero, ChildContextBar, not-shared
 * states): 44pt target, selection haptic, opens the switch sheet.
 */
export function ChildSwitchChip({ child }: { child: Pick<ParentChild, "student_name"> }) {
  const { t } = useTranslation();
  const router = useRouter();
  const primary = useCSSColor("primary");
  return (
    <Pressable
      onPress={() => {
        haptics.selection();
        router.push(parentStack.switchChild);
      }}
      accessibilityRole="button"
      accessibilityLabel={t("parentScope.switcher.openA11y", { name: child.student_name })}
      className="flex-row items-center gap-1 self-start rounded-full border border-tone-brand-border bg-tone-brand-bg px-3 active:opacity-70"
      style={{ minHeight: 44 }}
    >
      <ArrowLeftRight size={14} color={primary} strokeWidth={2.2} />
      <Text variant="footnote" color="primary" className="font-semibold">
        {t("parentScope.switcher.switch")}
      </Text>
    </Pressable>
  );
}

export function ChildContextBar({
  child,
  scope,
  trailing,
  trailingAccessibilityLabel,
}: {
  child: ParentChild;
  scope: ParentScope;
  /** Optional status pill under the name (e.g. "Out now"); colour + icon. */
  trailing?: ReactNode;
  /** The words of `trailing`, joined into the spoken label (the pill sits inside it). */
  trailingAccessibilityLabel?: string;
}) {
  const { t } = useTranslation();
  const placement = childPlacementLine(child, t);
  const isSwitchable = canSwitchChild(scope);

  return (
    <Card className="flex-row items-center gap-3 py-3">
      <StorageAvatar path={child.photo_path} name={child.student_name} size="md" isDecorative />
      <View
        className="min-w-0 flex-1 gap-0.5"
        accessible
        accessibilityLabel={[child.student_name, placement, trailingAccessibilityLabel].filter(Boolean).join(", ")}
      >
        <Text variant="headline" numberOfLines={1}>
          {child.student_name}
        </Text>
        {placement ? (
          <Text variant="footnote" color="muted" numberOfLines={1}>
            {placement}
          </Text>
        ) : null}
        {trailing ? <View className="mt-1 flex-row">{trailing}</View> : null}
      </View>
      {isSwitchable ? <ChildSwitchChip child={child} /> : null}
    </Card>
  );
}

/**
 * ChildContextCaption: the quiet one-line "whose record is this" caption at
 * the top of a pushed parent detail (an invoice, a receipt). No Switch
 * there: switching child under an open record shows "not found" for the new
 * child (the record's owner is switched to only once, for the notification
 * link that opened it; see owner-link.ts).
 */
export function ChildContextCaption({ child, label }: { child: ParentChild; label: string }) {
  return (
    <View className="flex-row items-center gap-2 px-1" accessible accessibilityLabel={label}>
      <StorageAvatar path={child.photo_path} name={child.student_name} size="sm" isDecorative />
      <Text variant="subhead" color="muted" className="min-w-0 flex-1" numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}
