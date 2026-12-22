/**
 * Mess food feedback (mockup 13):
 * - `MealFeedbackCard`: "How was today's food?" with the web target meal and
 *   five stars (tapping one opens `RateMealSheet` with that rating), or the
 *   thanks state with today's ratings and the next meal to rate; view-only
 *   note without the `mess` edit permission; "Raise a complaint" link when
 *   complaints are on.
 * - `RateMealSheet`: "Rate your meal": the meal (photo, name, date · serve
 *   time), "How was your lunch?" stars with a caption, an optional comment
 *   (≤ 500, counter) and Submit feedback. Ratings are stored 1..5 as stars.
 */
import { CircleCheck, Clock, Eye, MessageSquareText, Star } from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, Text, View } from "react-native";

import {
  FrostCard,
  GlassCardTitle,
  GlassChip,
  GlassFieldMessage,
  GlassLink,
  GlassMediaCard,
  GlassNote,
  GlassTextField,
  GlowButton,
  haptics,
  Sheet,
  SheetScrollView,
  Skeleton,
  StarRating,
  useGlassInk,
  useNotify,
} from "@/design";
import { InlineError, useMealLabel } from "@/features/mess/glass-bits";
import { MEAL_PHOTO } from "@/features/mess/meal-photo";
import {
  feedbackProgress,
  FEEDBACK_COMMENT_MAX,
  formatServeTime,
  pickFeedbackTarget,
  RATING_MAX,
  starCaptionKey,
  type MessMenuLike,
  type ScheduledMeal,
} from "@/features/mess/model";
import {
  MessFeedbackError,
  messFeedbackErrorKey,
  useSubmitMessFeedback,
  type MessFeedbackStudent,
} from "@/features/mess/queries";
import { APP_LOCALE } from "@/lib/format";
import { formatInProperty } from "@/lib/property-time";
import { messFeedbackSchema } from "@/schemas/mess";
import { useGlassUi } from "@/theme/use-theme-colors";

// ─── Inline card ────────────────────────────────────────────────────────────

export function MealFeedbackCard({
  schedule,
  ratings,
  nowMinutes,
  isLoading,
  isError,
  onRetry,
  canWrite,
  isPermissionLoading,
  canRaiseComplaint,
  onPickRating,
  onRaiseComplaint,
}: {
  schedule: ReadonlyArray<ScheduledMeal>;
  ratings: ReadonlyMap<string, number>;
  nowMinutes: number;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  /** Student `mess` edit (web canWrite); RLS `can_student_edit_mess` agrees. */
  canWrite: boolean;
  isPermissionLoading: boolean;
  canRaiseComplaint: boolean;
  onPickRating: (menuId: string, rating: number) => void;
  onRaiseComplaint: () => void;
}) {
  const { t } = useTranslation();
  const c = useGlassUi();
  const ink = useGlassInk();
  const label = useMealLabel();
  const target = pickFeedbackTarget(schedule, ratings, nowMinutes);

  let body: ReactNode;
  if (isPermissionLoading || isLoading) {
    body = (
      <View style={styles.loading} accessibilityLabel={t("common.loading")}>
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-12 w-64 self-center rounded-xl" />
      </View>
    );
  } else if (!canWrite) {
    body = <GlassNote icon={Eye}>{t("mess.feedback.viewOnly")}</GlassNote>;
  } else if (isError) {
    body = <InlineError label={t("mess.feedback.loadError")} onRetry={onRetry} />;
  } else if (schedule.length === 0) {
    body = (
      <Text style={[styles.body, ink.muted]} maxFontSizeMultiplier={1.4}>
        {t("mess.feedback.noMenu")}
      </Text>
    );
  } else if (target) {
    const meal = label(target.menu.meal);
    const time = formatServeTime(target.menu.serve_time, APP_LOCALE);
    body = (
      <View style={styles.targetBlock}>
        <Text style={[styles.body, ink.body, styles.semibold]} maxFontSizeMultiplier={1.4}>
          {t("mess.feedback.ratingFor", { meal })}
          <Text style={[ink.muted, styles.regular]}>
            {time ? ` · ${t("mess.feedback.servedAt", { time })}` : ` · ${t("mess.feedback.today")}`}
          </Text>
        </Text>
        <StarRating
          label={t("mess.feedback.groupA11y", { meal })}
          value={0}
          size={36}
          caption={t("mess.feedback.tapToRate")}
          onChange={(rating) => onPickRating(target.menu.id, rating)}
        />
      </View>
    );
  } else {
    const { rated, next } = feedbackProgress(schedule, ratings);
    const nextAt = next ? formatServeTime(next.menu.serve_time, APP_LOCALE) : null;
    body =
      rated.length === 0 ? (
        <View style={styles.noteRow}>
          <Clock size={16} color={c.inkSecondary} strokeWidth={2} />
          <Text style={[styles.body, ink.muted, styles.flex]} maxFontSizeMultiplier={1.4}>
            {t("mess.feedback.opensAfterFirst")}
            {next && nextAt ? ` ${t("mess.feedback.nextAt", { meal: label(next.menu.meal), time: nextAt })}` : ""}
          </Text>
        </View>
      ) : (
        <View style={styles.thanks}>
          <View style={styles.noteRow}>
            <CircleCheck size={18} color={c.wellMintInk} strokeWidth={2.25} />
            <Text style={[styles.body, ink.title]} maxFontSizeMultiplier={1.4}>
              {t("mess.feedback.thanks")}
            </Text>
          </View>
          <View style={styles.chips} accessibilityLabel={t("mess.feedback.yourRatingsA11y")}>
            {rated.map((s) => {
              const value = ratings.get(s.menu.id) ?? 0;
              return (
                <GlassChip
                  key={s.menu.id}
                  tone="warning"
                  size="sm"
                  icon={Star}
                  label={t("mess.feedback.ratedPill", { meal: label(s.menu.meal), face: t(starCaptionKey(value)), rating: value })}
                />
              );
            })}
          </View>
          {next ? (
            <Text style={[styles.meta, ink.muted]} maxFontSizeMultiplier={1.4}>
              {nextAt
                ? t("mess.feedback.nextToRateAt", { meal: label(next.menu.meal), time: nextAt })
                : t("mess.feedback.nextToRate", { meal: label(next.menu.meal) })}
            </Text>
          ) : null}
        </View>
      );
  }

  return (
    <FrostCard radius={22} style={styles.card}>
      <GlassCardTitle title={t("mess.feedback.title")} hint={t("mess.feedback.subtitle")} />
      {body}
      {canRaiseComplaint ? (
        <View style={styles.link}>
          <GlassLink
            label={t("mess.feedback.raiseComplaint")}
            onPress={onRaiseComplaint}
            accessibilityHint={t("mess.feedback.raiseComplaintHint")}
          />
        </View>
      ) : null}
    </FrostCard>
  );
}

// ─── Rating sheet ───────────────────────────────────────────────────────────

/**
 * Rating sheet for one of today's meals. The stars can be changed here; the
 * comment is optional (≤ 500). `isStillRateable` re-checks the rating window
 * on the property clock at send time (the sheet may have been open a while).
 */
export function RateMealSheet({
  isOpen,
  onOpenChange,
  menu,
  initialRating,
  student,
  isStillRateable,
}: {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  menu: MessMenuLike | null;
  initialRating: number | null;
  student: MessFeedbackStudent | null;
  isStillRateable: (menuId: string) => boolean;
}) {
  const { t } = useTranslation();
  const ink = useGlassInk();
  const label = useMealLabel();
  const notify = useNotify();
  const submit = useSubmitMessFeedback(student);

  const [rating, setRating] = useState<number | null>(initialRating);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);

  // A fresh form for each meal / rating the sheet is opened with.
  useEffect(() => {
    if (!isOpen) return;
    setRating(initialRating);
    setComment("");
    setError(null);
  }, [isOpen, initialRating, menu?.id]);

  const meal = menu ? label(menu.meal) : "";
  const time = menu ? formatServeTime(menu.serve_time, APP_LOCALE) : null;
  const date = menu ? formatInProperty(menu.menu_date, null, { day: "numeric", month: "short", year: "numeric" }, APP_LOCALE) : "";

  function onSend() {
    if (!menu || submit.isPending) return;
    if (!isStillRateable(menu.id)) {
      haptics.warning();
      setError(t("mess.feedback.errors.closed"));
      return;
    }
    const parsed = messFeedbackSchema.safeParse({ mess_menu_id: menu.id, rating: rating ?? 0, comment });
    if (!parsed.success) {
      haptics.warning();
      setError(t(parsed.error.issues[0]?.message ?? "mess.feedback.errors.generic"));
      return;
    }
    setError(null);
    submit.mutate(parsed.data, {
      onSuccess: () => {
        notify.success(t("mess.feedback.sentTitle"), t("mess.feedback.sentBody", { meal }));
        onOpenChange(false);
      },
      onError: (e) => {
        if (e instanceof MessFeedbackError && e.code === "alreadyRated") {
          notify.warning(t("mess.feedback.errors.alreadyRated"));
          onOpenChange(false);
          return;
        }
        haptics.error();
        setError(t(messFeedbackErrorKey(e)));
      },
    });
  }

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(next) => {
        if (!submit.isPending) onOpenChange(next);
      }}
      title={t("mess.feedback.sheetTitle")}
      snapPoints={["85%"]}
    >
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.form}>
        {menu ? (
          <GlassMediaCard image={MEAL_PHOTO} title={meal} subtitle={[date, time].filter(Boolean).join(" · ")} />
        ) : null}

        <View style={styles.question}>
          <Text style={[styles.questionText, ink.title]} maxFontSizeMultiplier={1.4}>
            {t("mess.feedback.howWas", { meal: meal.toLocaleLowerCase(APP_LOCALE) })}
          </Text>
          <StarRating
            label={t("mess.feedback.groupA11y", { meal })}
            value={rating ?? 0}
            max={RATING_MAX}
            caption={rating ? t(starCaptionKey(rating)) : undefined}
            isDisabled={submit.isPending}
            onChange={(next) => {
              setRating(next);
              if (error) setError(null);
            }}
          />
        </View>

        <GlassTextField
          label={t("mess.feedback.commentLabel")}
          labelIcon={MessageSquareText}
          isOptional
          placeholder={t("mess.feedback.commentPlaceholder")}
          value={comment}
          onChangeText={(v) => {
            setComment(v);
            if (error) setError(null);
          }}
          maxLength={FEEDBACK_COMMENT_MAX}
          showCount
          minLines={3}
          isDisabled={submit.isPending}
        />

        <GlassFieldMessage errorMessage={error} />

        <GlowButton
          label={t("mess.feedback.send")}
          isLoading={submit.isPending}
          isDisabled={rating === null || submit.isPending}
          onPress={onSend}
        />
      </SheetScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  semibold: { fontWeight: "600" },
  regular: { fontWeight: "400" },
  card: { gap: 14, padding: 16 },
  body: { fontSize: 12.4, lineHeight: 16.8 },
  meta: { fontSize: 11.6, lineHeight: 15.2 },
  loading: { gap: 12 },
  targetBlock: { gap: 10 },
  noteRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  thanks: { gap: 10 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  link: { alignItems: "center", paddingVertical: 4 },

  form: { gap: 18, paddingBottom: 24 },
  question: { alignItems: "center", gap: 10 },
  questionText: { fontSize: 16, lineHeight: 20.8, textAlign: "center" },
});
