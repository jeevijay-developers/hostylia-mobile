/**
 * One meal slot of the planner (web MealSlotCard):
 *
 * - `EmptyMealSlot`: a meal with no menu on the day, with Add.
 * - `PlannedMealCard`: meal (tone + icon), status (Published, or the stored
 *   status), title (the "special"), serve time, the warden's notes, the items
 *   as chips, the lock notice once rated, the day's headcount (expected /
 *   served / skipped), and Feedback · Headcount · Edit · Delete. Edit and
 *   Delete are disabled once students rated the menu (DB triggers) and while
 *   the feedback is still loading (lock state unknown).
 *
 * Every action is shown only with `canManage` (mess_menus; the module guard
 * already requires it, so this is defence in depth).
 */
import {
  CircleCheck,
  CircleMinus,
  Clock,
  FilePen,
  Lock,
  Pencil,
  Plus,
  RotateCw,
  Star,
  StickyNote,
  Trash2,
  Users,
} from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import { Button, Card, IconButton, IconWell, Text, TonePill } from "@/design";
import { formatServeTime, mealVisual, menuItemNames, menuNotes, menuTitle } from "@/features/mess/model";
import { useFormatters } from "@/lib/format";
import { useCSSColor } from "@/theme/use-theme-colors";

import { averageRating, headcountStats, type StaffFeedbackRow, type StaffMenu, type MealSlot } from "../model";

export function EmptyMealSlot({ meal, canManage, onAdd }: { meal: MealSlot; canManage: boolean; onAdd: () => void }) {
  const { t } = useTranslation();
  const visual = mealVisual(meal);
  const label = t(`mess.meal.${visual.key}`);
  return (
    <View
      className="flex-row items-center gap-3 rounded-2xl border border-dashed border-border bg-card p-4"
      style={{ borderCurve: "continuous" }}
    >
      <IconWell icon={visual.icon} tone="neutral" size={40} />
      <View className="min-w-0 flex-1">
        <Text variant="headline">{label}</Text>
        <Text variant="footnote" color="muted">
          {t("staffMess.card.notPlanned")}
        </Text>
      </View>
      {canManage ? (
        <Button
          label={t("staffMess.card.add")}
          icon={Plus}
          variant="outline"
          size="sm"
          haptic="selection"
          accessibilityLabel={t("staffMess.card.addA11y", { meal: label })}
          onPress={onAdd}
        />
      ) : null}
    </View>
  );
}

function HeadcountStat({ label, value }: { label: string; value: number | null }) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  return (
    <View
      className="min-w-0 flex-1 items-center py-1"
      accessible
      accessibilityLabel={`${label}: ${value === null ? t("staffMess.card.notRecorded") : fmt.count(value)}`}
    >
      <Text variant="caption1" color="muted">
        {label}
      </Text>
      <Text variant="title3" color={value === null ? "muted" : "default"} style={{ fontVariant: ["tabular-nums"] }}>
        {value === null ? "—" : fmt.count(value)}
      </Text>
    </View>
  );
}

export function PlannedMealCard({
  menu,
  feedback,
  isFeedbackLoading,
  isFeedbackError,
  onRetryFeedback,
  activeStudentCount,
  canManage,
  onOpenFeedback,
  onOpenHeadcount,
  onEdit,
  onDelete,
}: {
  menu: StaffMenu;
  feedback: ReadonlyArray<StaffFeedbackRow>;
  isFeedbackLoading: boolean;
  isFeedbackError: boolean;
  onRetryFeedback: () => void;
  activeStudentCount: number;
  canManage: boolean;
  onOpenFeedback: () => void;
  onOpenHeadcount: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters();
  const muted = useCSSColor("mutedForeground");
  const warning = useCSSColor("toneWarning");
  const visual = mealVisual(menu.meal);
  const meal = t(`mess.meal.${visual.key}`);
  const items = menuItemNames(menu);
  const title = menuTitle(menu);
  const notes = menuNotes(menu);
  const serve = formatServeTime(menu.serve_time, fmt.locale);
  const avg = averageRating(feedback);
  const isLocked = feedback.length > 0;
  const isPublished = menu.status === "PUBLISHED";
  const stats = headcountStats(menu.mess_headcounts[0], activeStudentCount);
  // Until feedback is known the lock state is unknown: keep Edit / Delete off.
  const isLockUnknown = isFeedbackLoading || isFeedbackError;

  return (
    <Card className="gap-3">
      <View className="flex-row items-start gap-3">
        <IconWell icon={visual.icon} tone={visual.tone} size={40} />
        <View className="min-w-0 flex-1 gap-1">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text variant="headline">{meal}</Text>
            {isPublished ? (
              <TonePill tone="success" icon={CircleCheck} label={t("staffMess.status.PUBLISHED")} />
            ) : (
              <TonePill
                tone="neutral"
                icon={menu.status === "CANCELLED" ? CircleMinus : FilePen}
                label={t(`staffMess.status.${menu.status === "CANCELLED" ? "CANCELLED" : "DRAFT"}`)}
              />
            )}
          </View>
          {title ? (
            <Text variant="subhead" color="muted" numberOfLines={2}>
              {title}
            </Text>
          ) : null}
          <View className="flex-row items-center gap-1.5">
            <Clock size={13} color={muted} />
            <Text variant="footnote" color="muted">
              {serve ?? t("staffMess.card.timeNotSet")}
            </Text>
          </View>
        </View>
      </View>

      {items.length > 0 ? (
        <View className="flex-row flex-wrap gap-1.5" accessible accessibilityLabel={t("staffMess.card.itemsA11y", { meal, items: items.join(", ") })}>
          {items.map((item, i) => (
            <View key={`${item}-${i}`} className="rounded-full bg-default px-2.5 py-1">
              <Text variant="footnote" className="font-medium">
                {item}
              </Text>
            </View>
          ))}
        </View>
      ) : (
        <Text variant="subhead" color="muted">
          {t("staffMess.card.noItems")}
        </Text>
      )}

      {notes ? (
        <View className="flex-row items-start gap-1.5">
          <StickyNote size={14} color={muted} />
          <Text variant="footnote" color="muted" className="flex-1">
            {notes}
          </Text>
        </View>
      ) : null}

      {isLocked ? (
        <View className="flex-row items-start gap-1.5" accessibilityRole="text">
          <Lock size={13} color={warning} />
          <Text variant="footnote" className="flex-1 text-tone-warning">
            {t("staffMess.card.locked")}
          </Text>
        </View>
      ) : null}

      <View className="flex-row rounded-xl bg-surface-secondary px-1 py-1" style={{ borderCurve: "continuous" }}>
        <HeadcountStat label={t("staffMess.headcount.expected")} value={stats.expected} />
        <HeadcountStat label={t("staffMess.headcount.served")} value={stats.served} />
        <HeadcountStat label={t("staffMess.headcount.skipped")} value={stats.skipped} />
      </View>

      <View className="flex-row flex-wrap items-center gap-2 border-t border-border pt-3">
        {isFeedbackError ? (
          <Button label={t("staffMess.card.retryFeedback")} icon={RotateCw} variant="outline" size="sm" onPress={onRetryFeedback} />
        ) : (
          <Button
            label={
              isFeedbackLoading
                ? t("staffMess.card.feedback")
                : avg
                  ? t("staffMess.card.feedbackAvg", { avg, count: feedback.length })
                  : t("staffMess.card.noRatings")
            }
            icon={Star}
            variant="outline"
            size="sm"
            isLoading={isFeedbackLoading}
            haptic="selection"
            accessibilityLabel={
              avg ? t("staffMess.card.feedbackA11y", { avg, count: feedback.length }) : t("staffMess.card.noRatingsA11y")
            }
            onPress={onOpenFeedback}
          />
        )}
        {canManage ? (
          <Button
            label={t("staffMess.card.headcount")}
            icon={Users}
            variant="outline"
            size="sm"
            haptic="selection"
            onPress={onOpenHeadcount}
          />
        ) : null}
        {canManage ? (
          <View className="ml-auto flex-row items-center gap-1">
            <IconButton
              icon={Pencil}
              variant="outline"
              accessibilityLabel={isLocked ? t("staffMess.card.lockedA11y", { meal }) : t("staffMess.card.editA11y", { meal })}
              isDisabled={isLocked || isLockUnknown}
              onPress={onEdit}
            />
            <IconButton
              icon={Trash2}
              variant="outline"
              accessibilityLabel={isLocked ? t("staffMess.card.lockedA11y", { meal }) : t("staffMess.card.deleteA11y", { meal })}
              isDisabled={isLocked || isLockUnknown}
              onPress={onDelete}
            />
          </View>
        ) : null}
      </View>
    </Card>
  );
}
