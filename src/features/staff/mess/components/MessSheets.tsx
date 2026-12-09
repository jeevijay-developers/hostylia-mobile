/**
 * Planner sheets:
 *
 * - `MenuFeedbackSheet` (web MenuFeedbackSheet): the average (★ x / 5, from
 *   n ratings), the four face buckets (tone + icon + count) and every rating,
 *   newest first, with the student's name, face, score, comment and time
 *   (property clock).
 * - `HeadcountSheet` (web HeadcountEditor): expected (defaults to the ACTIVE
 *   residents) and served (blank = not recorded yet); saving updates the
 *   menu's headcount row or inserts one.
 */
import { MessageSquareText, Save, Star } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { View } from "react-native";

import {
  Banner,
  Button,
  Card,
  EmptyState,
  haptics,
  ListSeparator,
  Sheet,
  SheetScrollView,
  SkeletonText,
  Text,
  TextInputField,
  TonePill,
  useNotify,
} from "@/design";
import { mealVisual, ratingFace } from "@/features/mess/model";
import { useFormatters } from "@/lib/format";
import { useCSSColor } from "@/theme/use-theme-colors";

import {
  averageRating,
  headcountStats,
  messErrorKey,
  parseHeadcount,
  ratingBuckets,
  ratingTone,
  sortFeedback,
  type StaffFeedbackRow,
  type StaffMenu,
} from "../model";
import { useSaveHeadcount } from "../mutations";

export function MenuFeedbackSheet({
  menu,
  feedback,
  isLoading,
  isError,
  onRetry,
  tz,
  onClose,
}: {
  menu: StaffMenu | null;
  feedback: ReadonlyArray<StaffFeedbackRow>;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  tz: string;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const fmt = useFormatters(tz);
  const star = useCSSColor("toneWarning");
  const meal = menu ? t(`mess.meal.${mealVisual(menu.meal).key}`) : "";
  const avg = averageRating(feedback);
  const sorted = sortFeedback(feedback);

  let body;
  if (isLoading) {
    body = (
      <Card>
        <SkeletonText lines={4} />
      </Card>
    );
  } else if (isError) {
    body = (
      <EmptyState
        tone="danger"
        title={t("staffMess.feedback.error")}
        action={{ label: t("common.retry"), onPress: onRetry }}
        isCompact
      />
    );
  } else if (feedback.length === 0) {
    body = (
      <EmptyState
        icon={MessageSquareText}
        title={t("staffMess.feedback.emptyTitle")}
        description={t("staffMess.feedback.emptyBody")}
        isCompact
      />
    );
  } else {
    body = (
      <View className="gap-4">
        <Card className="gap-3">
          <View className="flex-row flex-wrap items-center gap-2">
            <Star size={20} color={star} fill={star} />
            <Text variant="title2" style={{ fontVariant: ["tabular-nums"] }}>
              {avg}
            </Text>
            <Text variant="subhead" color="muted">
              {t("staffMess.feedback.outOf")}
            </Text>
            <Text variant="subhead" color="muted">
              {t("staffMess.feedback.from", { count: feedback.length })}
            </Text>
          </View>
          <View className="flex-row flex-wrap gap-1.5" accessible accessibilityLabel={t("staffMess.feedback.bucketsA11y")}>
            {ratingBuckets(feedback).map((b) => (
              <TonePill
                key={b.face}
                tone={b.count > 0 ? ratingTone(b.rating) : "neutral"}
                icon={ratingFace(b.rating).icon}
                label={t("staffMess.feedback.bucket", { face: t(`mess.rating.faces.${b.face}`), count: b.count })}
              />
            ))}
          </View>
        </Card>
        <Card padded={false}>
          {sorted.map((f, i) => {
            const face = ratingFace(f.rating);
            return (
              <View key={`${f.student_id}-${f.created_at}`}>
                {i > 0 ? <ListSeparator /> : null}
                <View className="gap-1.5 px-4 py-3">
                  <View className="flex-row items-start justify-between gap-2">
                    <Text variant="subhead" className="min-w-0 flex-1 font-semibold" numberOfLines={1}>
                      {f.studentName ?? t("staffMess.feedback.student")}
                    </Text>
                    <TonePill
                      tone={ratingTone(f.rating)}
                      icon={face.icon}
                      label={t("staffMess.feedback.ratingPill", { face: t(`mess.rating.faces.${face.face}`), rating: f.rating })}
                    />
                  </View>
                  {f.comment ? <Text variant="subhead">{f.comment}</Text> : null}
                  <Text variant="caption1" color="muted">
                    {fmt.dateTime(f.created_at)}
                  </Text>
                </View>
              </View>
            );
          })}
        </Card>
      </View>
    );
  }

  return (
    <Sheet
      isOpen={menu !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t("staffMess.feedback.title", { meal })}
      description={menu?.title ? t("staffMess.feedback.bodyWithTitle", { title: menu.title }) : t("staffMess.feedback.body")}
      snapPoints={["85%"]}
    >
      <SheetScrollView contentContainerStyle={{ gap: 16, paddingBottom: 32 }}>{body}</SheetScrollView>
    </Sheet>
  );
}

export function HeadcountSheet({
  menu,
  activeStudentCount,
  scope,
  onClose,
}: {
  menu: StaffMenu;
  activeStudentCount: number;
  scope: { tenantId: string | null; propertyId: string | null; userId: string | null };
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const notify = useNotify();
  const save = useSaveHeadcount(scope);
  const headcount = menu.mess_headcounts[0];
  const stats = headcountStats(headcount, activeStudentCount);
  const [expected, setExpected] = useState(String(stats.expected));
  const [served, setServed] = useState(headcount?.actual_count == null ? "" : String(headcount.actual_count));
  const [error, setError] = useState<string | null>(null);
  const meal = t(`mess.meal.${mealVisual(menu.meal).key}`);
  const isBusy = save.isPending;

  const digits = (v: string) => v.replace(/[^0-9]/g, "").slice(0, 6);

  const submit = () => {
    if (isBusy) return;
    setError(null);
    save.mutate(
      { menu, values: parseHeadcount(expected, served) },
      {
        onSuccess: () => {
          notify.success(t("staffMess.headcount.saved"));
          onClose();
        },
        onError: (e) => {
          haptics.error();
          setError(t(messErrorKey(e, "staffMess.errors.headcountFailed")));
        },
      },
    );
  };

  return (
    <Sheet
      isOpen
      onOpenChange={(open) => {
        if (!open && !isBusy) onClose();
      }}
      title={t("staffMess.headcount.title", { meal })}
      description={t("staffMess.headcount.body")}
      hasCloseButton={!isBusy}
    >
      <View className="flex-row gap-3">
        <TextInputField
          className="flex-1"
          label={t("staffMess.headcount.expected")}
          value={expected}
          onChangeText={(v) => setExpected(digits(v))}
          keyboardType="number-pad"
          isDisabled={isBusy}
        />
        <TextInputField
          className="flex-1"
          label={t("staffMess.headcount.served")}
          placeholder={t("staffMess.headcount.notYet")}
          value={served}
          onChangeText={(v) => setServed(digits(v))}
          keyboardType="number-pad"
          isDisabled={isBusy}
        />
      </View>
      {error ? <Banner tone="danger" description={error} /> : null}
      <Button
        label={t("common.save")}
        icon={Save}
        size="lg"
        isFullWidth
        haptic="impact"
        isLoading={isBusy}
        isDisabled={isBusy}
        onPress={submit}
      />
    </Sheet>
  );
}
