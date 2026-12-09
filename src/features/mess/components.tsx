/**
 * Student Mess UI (web `src/components/student/mess/*`, native-first):
 *
 * - `MessHeroCard`: today's meal count + the served / next summary pill.
 * - `TodayMenuCard`: one row per published meal (meal tone + icon, title,
 *   serve time, items, warden note, Served / Upcoming / Later + your rating),
 *   with a Rate action on meals inside the rating window.
 * - `MealFeedbackCard`: "How was today's food?" — the web target meal with
 *   the four faces (tapping one opens `RateMealSheet`), or thanks + the next
 *   meal to rate; Raise a complaint when complaints are on.
 * - `RateMealSheet`: faces + optional comment (≤ 500) + Send.
 * - `WeeklySpecialCard`, `MealTimingsCard`, `MenuDayList` (Week / History),
 *   `RatingAside`, `MessHomeCard` (Home tile).
 *
 * Status is always colour + icon. Solid content cards only (no glass).
 */
import type { TFunction } from "i18next";
import {
  CalendarClock,
  CalendarX,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  CircleMinus,
  Clock,
  Eye,
  Hourglass,
  MessageSquareWarning,
  Send,
  Star,
  UtensilsCrossed,
  type LucideIcon,
} from "lucide-react-native";
import { useEffect, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, View } from "react-native";

import { MessIllustration } from "@/components/illustrations";
import {
  Banner,
  Button,
  Card,
  cx,
  EmptyState,
  haptics,
  IconWell,
  ListSeparator,
  Sheet,
  SheetScrollView,
  Skeleton,
  SkeletonText,
  Text,
  TextInputField,
  TonePill,
  useNotify,
} from "@/design";
import {
  feedbackProgress,
  FEEDBACK_COMMENT_MAX,
  formatServeTime,
  groupByDate,
  heroSummary,
  mealVisual,
  menuItemNames,
  menuNotes,
  menuTitle,
  pickFeedbackTarget,
  RATING_OPTIONS,
  ratingFace,
  relativeDay,
  type HeroSummary,
  type MealStatus,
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
import type { StatusTone } from "@/theme/status";
import { useCSSColor, useToneColors } from "@/theme/use-theme-colors";

// ─── Shared bits ────────────────────────────────────────────────────────────

/** Translated meal name ("Lunch"). */
export function useMealLabel(): (meal: string) => string {
  const { t } = useTranslation();
  return (meal) => t(`mess.meal.${mealVisual(meal).key}`);
}

function CardTitle({ title, subtitle, trailing }: { title: string; subtitle?: string; trailing?: ReactNode }) {
  return (
    <View className="flex-row items-start gap-3">
      <View className="min-w-0 flex-1 gap-0.5">
        <Text variant="headline" accessibilityRole="header">
          {title}
        </Text>
        {subtitle ? (
          <Text variant="footnote" color="muted">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {trailing}
    </View>
  );
}

function InlineError({ label, onRetry }: { label: string; onRetry: () => void }) {
  const { t } = useTranslation();
  return (
    <EmptyState
      icon={CircleAlert}
      tone="danger"
      title={label}
      action={{ label: t("common.retry"), onPress: onRetry }}
      isCompact
    />
  );
}

const STATUS_PILL: Partial<Record<MealStatus, { key: string; tone: StatusTone; icon: LucideIcon }>> = {
  served: { key: "mess.status.served", tone: "success", icon: CircleCheck },
  upcoming: { key: "mess.status.upcoming", tone: "warning", icon: Clock },
  later: { key: "mess.status.later", tone: "neutral", icon: Hourglass },
};

/** "4/5" with a star (warning tone, as web), spoken as "Your rating: Good, 4 out of 5". */
export function RatingPill({ rating }: { rating: number }) {
  const { t } = useTranslation();
  const face = ratingFace(rating);
  return (
    <TonePill
      tone="warning"
      icon={Star}
      label={t("mess.rating.short", { rating })}
      accessibilityLabel={t("mess.rating.a11y", { face: t(`mess.rating.faces.${face.face}`), rating })}
    />
  );
}

function ServeTime({ time, isMuted = true }: { time: string | null; isMuted?: boolean }) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const muted = useCSSColor("mutedForeground");
  const label = formatServeTime(time, locale) ?? t("mess.timeNotSet");
  return (
    <View className="flex-row items-center gap-1.5">
      <CalendarClock size={14} color={muted} strokeWidth={2} />
      <Text variant="footnote" color={isMuted ? "muted" : "default"}>
        {label}
      </Text>
    </View>
  );
}

// ─── Hero ───────────────────────────────────────────────────────────────────

function heroPill(summary: HeroSummary, label: (meal: string) => string, locale: string, t: TFunction) {
  switch (summary.kind) {
    case "none":
      return { tone: "neutral" as const, icon: CalendarX, text: t("mess.hero.none") };
    case "servedNext":
      return {
        tone: "brand" as const,
        icon: Clock,
        text: t("mess.hero.servedNext", { served: label(summary.served), next: label(summary.next) }),
      };
    case "nextAt":
      return {
        tone: "brand" as const,
        icon: Clock,
        text: t("mess.hero.nextAt", { next: label(summary.next), time: formatServeTime(summary.time, locale) ?? "" }),
      };
    case "allServed":
      return { tone: "success" as const, icon: CircleCheck, text: t("mess.hero.allServed") };
    case "lastServed":
      return { tone: "success" as const, icon: CircleCheck, text: t("mess.hero.lastServed", { served: label(summary.served) }) };
    case "noTimes":
      return { tone: "neutral" as const, icon: Clock, text: t("mess.hero.noTimes") };
  }
}

export function MessHeroCard({
  schedule,
  isLoading,
  isError,
}: {
  schedule: ReadonlyArray<ScheduledMeal>;
  isLoading: boolean;
  isError: boolean;
}) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const label = useMealLabel();
  const pill = isError
    ? { tone: "danger" as const, icon: CircleAlert, text: t("mess.hero.error") }
    : heroPill(heroSummary(schedule), label, locale, t);

  return (
    <Card className="flex-row items-center gap-3 overflow-hidden">
      <View className="min-w-0 flex-1 gap-2">
        <Text variant="footnote" color="muted" className="font-semibold uppercase">
          {t("mess.hero.eyebrow")}
        </Text>
        {isLoading ? (
          <View accessibilityLabel={t("common.loading")} className="gap-2">
            <Skeleton className="h-9 w-32 rounded-lg" />
            <Skeleton className="h-5 w-44 rounded-full" />
          </View>
        ) : (
          <>
            {/* Never "0 meals" for a failed load. */}
            <Text variant="title1" className="font-bold" accessibilityLabel={isError ? t("mess.hero.unavailable") : undefined}>
              {isError ? "—" : t("mess.hero.count", { count: schedule.length })}
            </Text>
            <TonePill tone={pill.tone} icon={pill.icon} label={pill.text} size="md" className="max-w-full" />
          </>
        )}
      </View>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <MessIllustration width={104} height={92} />
      </View>
    </Card>
  );
}

// ─── Today's menu ───────────────────────────────────────────────────────────

function MealRow({
  meal: { menu, status },
  rating,
  canRate,
  onRate,
}: {
  meal: ScheduledMeal;
  rating: number | undefined;
  canRate: boolean;
  onRate: () => void;
}) {
  const { t } = useTranslation();
  const label = useMealLabel();
  const visual = mealVisual(menu.meal);
  const title = menuTitle(menu);
  const notes = menuNotes(menu);
  const items = menuItemNames(menu);
  const pill = STATUS_PILL[status];

  return (
    <View className="gap-2 px-4 py-3.5">
      <View className="flex-row items-start gap-3">
        <IconWell icon={visual.icon} tone={visual.tone} size={40} />
        <View className="min-w-0 flex-1 gap-0.5">
          <View className="flex-row flex-wrap items-center gap-x-2 gap-y-1">
            <Text variant="headline">{label(menu.meal)}</Text>
            {pill ? <TonePill tone={pill.tone} icon={pill.icon} label={t(pill.key)} /> : null}
            {rating !== undefined ? <RatingPill rating={rating} /> : null}
          </View>
          {title ? (
            <Text variant="footnote" color="muted" className="font-medium" numberOfLines={2}>
              {title}
            </Text>
          ) : null}
          <ServeTime time={menu.serve_time} />
        </View>
      </View>
      <Text variant="subhead" color={items.length > 0 ? "default" : "muted"} accessibilityLabel={items.length > 0 ? t("mess.itemsA11y", { items: items.join(", ") }) : undefined}>
        {items.length > 0 ? items.join(", ") : t("mess.itemsNotListed")}
      </Text>
      {notes ? (
        <Text variant="footnote" color="muted">
          {notes}
        </Text>
      ) : null}
      {canRate ? (
        <Button
          label={t("mess.feedback.rateMeal", { meal: label(menu.meal) })}
          icon={Star}
          variant="secondary"
          size="sm"
          className="self-start"
          haptic="impact"
          onPress={onRate}
        />
      ) : null}
    </View>
  );
}

export function TodayMenuCard({
  schedule,
  ratings,
  rateableIds,
  isLoading,
  isError,
  onRetry,
  onRate,
}: {
  schedule: ReadonlyArray<ScheduledMeal>;
  ratings: ReadonlyMap<string, number>;
  /** Meals the student may rate right now (in the window, not rated, can write). */
  rateableIds: ReadonlySet<string>;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onRate: (menuId: string) => void;
}) {
  const { t } = useTranslation();
  let body: ReactNode;
  if (isLoading) {
    body = (
      <View className="gap-3 p-4" accessibilityLabel={t("common.loading")}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 w-full rounded-xl" />
        ))}
      </View>
    );
  } else if (isError) {
    body = <InlineError label={t("mess.today.loadError")} onRetry={onRetry} />;
  } else if (schedule.length === 0) {
    body = (
      <EmptyState
        icon={UtensilsCrossed}
        tone="brand"
        title={t("mess.today.emptyTitle")}
        description={t("mess.today.emptyBody")}
        isCompact
      />
    );
  } else {
    body = schedule.map((s, i) => (
      <View key={s.menu.id}>
        {i > 0 ? <ListSeparator isInset /> : null}
        <MealRow
          meal={s}
          rating={ratings.get(s.menu.id)}
          canRate={rateableIds.has(s.menu.id)}
          onRate={() => onRate(s.menu.id)}
        />
      </View>
    ));
  }

  return (
    <View className="gap-2">
      <Text variant="title3" accessibilityRole="header" className="px-1">
        {t("mess.today.title")}
      </Text>
      <Card padded={false}>{body}</Card>
    </View>
  );
}

// ─── Feedback ───────────────────────────────────────────────────────────────

function FaceButton({
  icon: Icon,
  label,
  isSelected,
  isDisabled,
  role,
  accessibilityLabel,
  onPress,
}: {
  icon: LucideIcon;
  label: string;
  isSelected: boolean;
  isDisabled?: boolean;
  role: "button" | "radio";
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const brand = useToneColors("brand");
  const muted = useCSSColor("mutedForeground");
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={
        role === "radio" ? { selected: isSelected, checked: isSelected, disabled: isDisabled } : { disabled: isDisabled }
      }
      disabled={isDisabled}
      onPress={onPress}
      className={cx(
        "min-h-14 min-w-[45%] flex-1 flex-row items-center justify-center gap-2 rounded-xl border px-3 py-2 active:opacity-70",
        isSelected ? "border-tone-brand-border bg-tone-brand-bg" : "border-border bg-card",
        isDisabled && "opacity-60",
      )}
      style={{ borderCurve: "continuous" }}
    >
      <Icon size={24} color={isSelected ? brand.fg : muted} strokeWidth={2} />
      <Text variant="subhead" className={cx("font-semibold", isSelected ? "text-tone-brand" : "text-foreground")}>
        {label}
      </Text>
    </Pressable>
  );
}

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
  const locale = APP_LOCALE;
  const label = useMealLabel();
  const success = useToneColors("success");
  const muted = useCSSColor("mutedForeground");
  const target = pickFeedbackTarget(schedule, ratings, nowMinutes);

  let body: ReactNode;
  if (isPermissionLoading || isLoading) {
    body = (
      <View className="gap-3" accessibilityLabel={t("common.loading")}>
        <Skeleton className="h-4 w-40" />
        <View className="flex-row flex-wrap gap-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 min-w-[45%] flex-1 rounded-xl" />
          ))}
        </View>
      </View>
    );
  } else if (!canWrite) {
    body = <Banner tone="neutral" icon={Eye} description={t("mess.feedback.viewOnly")} />;
  } else if (isError) {
    body = <InlineError label={t("mess.feedback.loadError")} onRetry={onRetry} />;
  } else if (schedule.length === 0) {
    body = (
      <Text variant="subhead" color="muted">
        {t("mess.feedback.noMenu")}
      </Text>
    );
  } else if (target) {
    const meal = label(target.menu.meal);
    const time = formatServeTime(target.menu.serve_time, locale);
    body = (
      <View className="gap-3">
        <Text variant="subhead" className="font-semibold">
          {t("mess.feedback.ratingFor", { meal })}
          <Text variant="subhead" color="muted">
            {time ? ` · ${t("mess.feedback.servedAt", { time })}` : ` · ${t("mess.feedback.today")}`}
          </Text>
        </Text>
        <View className="flex-row flex-wrap gap-2" accessibilityLabel={t("mess.feedback.groupA11y", { meal })}>
          {RATING_OPTIONS.map((o) => (
            <FaceButton
              key={o.rating}
              icon={o.icon}
              label={t(`mess.rating.faces.${o.face}`)}
              isSelected={false}
              role="button"
              accessibilityLabel={t("mess.feedback.faceA11y", { meal, face: t(`mess.rating.faces.${o.face}`) })}
              onPress={() => {
                haptics.selection();
                onPickRating(target.menu.id, o.rating);
              }}
            />
          ))}
        </View>
      </View>
    );
  } else {
    const { rated, next } = feedbackProgress(schedule, ratings);
    const nextAt = next ? formatServeTime(next.menu.serve_time, locale) : null;
    body =
      rated.length === 0 ? (
        <View className="flex-row items-start gap-2">
          <Clock size={16} color={muted} strokeWidth={2} />
          <Text variant="subhead" color="muted" className="flex-1">
            {t("mess.feedback.opensAfterFirst")}
            {next && nextAt ? ` ${t("mess.feedback.nextAt", { meal: label(next.menu.meal), time: nextAt })}` : ""}
          </Text>
        </View>
      ) : (
        <View className="gap-3">
          <View className="flex-row items-center gap-2">
            <CircleCheck size={16} color={success.fg} strokeWidth={2.25} />
            <Text variant="subhead" className="font-semibold text-tone-success">
              {t("mess.feedback.thanks")}
            </Text>
          </View>
          <View className="flex-row flex-wrap gap-2" accessibilityLabel={t("mess.feedback.yourRatingsA11y")}>
            {rated.map((s) => {
              const value = ratings.get(s.menu.id) ?? 0;
              const face = ratingFace(value);
              const faceLabel = t(`mess.rating.faces.${face.face}`);
              return (
                <TonePill
                  key={s.menu.id}
                  tone="brand"
                  icon={face.icon}
                  size="md"
                  label={t("mess.feedback.ratedPill", { meal: label(s.menu.meal), face: faceLabel, rating: value })}
                />
              );
            })}
          </View>
          {next ? (
            <Text variant="footnote" color="muted">
              {nextAt
                ? t("mess.feedback.nextToRateAt", { meal: label(next.menu.meal), time: nextAt })
                : t("mess.feedback.nextToRate", { meal: label(next.menu.meal) })}
            </Text>
          ) : null}
        </View>
      );
  }

  return (
    <Card className="gap-4">
      <CardTitle title={t("mess.feedback.title")} subtitle={t("mess.feedback.subtitle")} />
      {body}
      {canRaiseComplaint ? (
        <Button
          label={t("mess.feedback.raiseComplaint")}
          icon={MessageSquareWarning}
          variant="outline"
          isFullWidth
          onPress={onRaiseComplaint}
          accessibilityHint={t("mess.feedback.raiseComplaintHint")}
        />
      ) : null}
    </Card>
  );
}

/**
 * Rating sheet for one of today's meals. The face can be changed here; the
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
  const locale = APP_LOCALE;
  const label = useMealLabel();
  const notify = useNotify();
  const submit = useSubmitMessFeedback(student);

  const [rating, setRating] = useState<number | null>(initialRating);
  const [comment, setComment] = useState("");
  const [error, setError] = useState<string | null>(null);

  // A fresh form for each meal / face the sheet is opened with.
  useEffect(() => {
    if (!isOpen) return;
    setRating(initialRating);
    setComment("");
    setError(null);
  }, [isOpen, initialRating, menu?.id]);

  const meal = menu ? label(menu.meal) : "";
  const time = menu ? formatServeTime(menu.serve_time, locale) : null;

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
      title={t("mess.feedback.sheetTitle", { meal })}
      description={time ? t("mess.feedback.servedAtToday", { time }) : t("mess.feedback.servedToday")}
      snapPoints={["85%"]}
    >
      <SheetScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 16, paddingBottom: 24 }}>
        <View className="gap-2">
          <Text variant="subhead" className="font-semibold">
            {t("mess.feedback.howWas", { meal })}
          </Text>
          <View className="flex-row flex-wrap gap-2" accessibilityRole="radiogroup" accessibilityLabel={t("mess.feedback.groupA11y", { meal })}>
            {RATING_OPTIONS.map((o) => {
              const faceLabel = t(`mess.rating.faces.${o.face}`);
              return (
                <FaceButton
                  key={o.rating}
                  icon={o.icon}
                  label={faceLabel}
                  isSelected={rating === o.rating}
                  isDisabled={submit.isPending}
                  role="radio"
                  accessibilityLabel={faceLabel}
                  onPress={() => {
                    haptics.selection();
                    setRating(o.rating);
                    if (error) setError(null);
                  }}
                />
              );
            })}
          </View>
        </View>

        <TextInputField
          label={t("mess.feedback.commentLabel")}
          placeholder={t("mess.feedback.commentPlaceholder", { meal })}
          value={comment}
          onChangeText={(v) => {
            setComment(v);
            if (error) setError(null);
          }}
          maxLength={FEEDBACK_COMMENT_MAX}
          minLines={3}
          isDisabled={submit.isPending}
          description={t("mess.feedback.commentCount", { count: comment.length, max: FEEDBACK_COMMENT_MAX })}
        />

        {error ? <Banner tone="danger" description={error} /> : null}

        <Button
          label={t("mess.feedback.send")}
          icon={Send}
          size="lg"
          isFullWidth
          haptic="impact"
          isLoading={submit.isPending}
          isDisabled={rating === null || submit.isPending}
          onPress={onSend}
        />
      </SheetScrollView>
    </Sheet>
  );
}

// ─── Week special + timings ─────────────────────────────────────────────────

export function WeeklySpecialCard({ menu }: { menu: MessMenuLike }) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const label = useMealLabel();
  const title = menuTitle(menu) ?? label(menu.meal);
  const notes = menuNotes(menu);
  const items = menuItemNames(menu);
  const text = notes ?? (items.length > 0 ? items.join(", ") : null);
  const weekday = formatInProperty(menu.menu_date, null, { weekday: "long" }, locale);
  const date = formatInProperty(menu.menu_date, null, { weekday: "short", day: "numeric", month: "short" }, locale);
  const time = formatServeTime(menu.serve_time, locale);
  const muted = useCSSColor("mutedForeground");

  return (
    <Card className="gap-3">
      <CardTitle title={t("mess.special.title")} />
      <View className="gap-2 rounded-xl border border-tone-success-border bg-tone-success-bg p-4" style={{ borderCurve: "continuous" }}>
        <TonePill tone="warning" icon={Star} label={t("mess.special.pill", { weekday })} />
        <Text variant="title3" className="font-bold">
          {title}
        </Text>
        {text ? (
          <Text variant="subhead" color="muted" numberOfLines={3}>
            {text}
          </Text>
        ) : null}
        <View className="flex-row items-center gap-1.5">
          <CalendarClock size={14} color={muted} strokeWidth={2} />
          <Text variant="footnote" color="muted" className="flex-1">
            {[label(menu.meal), date, time].filter(Boolean).join(" · ")}
          </Text>
        </View>
      </View>
    </Card>
  );
}

export function MealTimingsCard({
  schedule,
  isLoading,
  isError,
  onRetry,
}: {
  schedule: ReadonlyArray<ScheduledMeal>;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const label = useMealLabel();

  let body: ReactNode;
  if (isLoading) {
    body = <SkeletonText lines={4} />;
  } else if (isError) {
    body = <InlineError label={t("mess.timings.loadError")} onRetry={onRetry} />;
  } else if (schedule.length === 0) {
    body = (
      <Text variant="subhead" color="muted">
        {t("mess.timings.empty")}
      </Text>
    );
  } else {
    body = (
      <View>
        {schedule.map(({ menu }, i) => (
          <View key={menu.id}>
            {i > 0 ? <ListSeparator /> : null}
            <TimingRow meal={label(menu.meal)} visualMeal={menu.meal} time={formatServeTime(menu.serve_time, locale) ?? t("mess.timeNotSet")} />
          </View>
        ))}
      </View>
    );
  }

  return (
    <Card className="gap-3">
      {/* serve_time is ONE time (no end), so never an invented range. */}
      <CardTitle title={t("mess.timings.title")} subtitle={t("mess.timings.hint")} />
      {body}
    </Card>
  );
}

function TimingRow({ meal, visualMeal, time }: { meal: string; visualMeal: string; time: string }) {
  const visual = mealVisual(visualMeal);
  const colors = useToneColors(visual.tone);
  const Icon = visual.icon;
  return (
    <View className="min-h-11 flex-row items-center gap-3 py-2" accessible accessibilityLabel={`${meal}, ${time}`}>
      <Icon size={20} color={colors.fg} strokeWidth={2} />
      <Text variant="subhead" className="flex-1 font-medium" numberOfLines={1}>
        {meal}
      </Text>
      <Text variant="subhead" color="muted">
        {time}
      </Text>
    </View>
  );
}

// ─── Week / History lists ───────────────────────────────────────────────────

/** The student's own rating for a past meal (History rows). Read-only. */
export function RatingAside({
  rating,
  isLoading,
  isError,
}: {
  rating: number | undefined;
  isLoading: boolean;
  isError: boolean;
}) {
  const { t } = useTranslation();
  if (isLoading) return <Skeleton className="h-5 w-14 rounded-full" />;
  // Never claim "Not rated" when the ratings simply failed to load.
  if (isError) return null;
  if (rating === undefined) return <TonePill tone="neutral" icon={CircleMinus} label={t("mess.rating.notRated")} />;
  return <RatingPill rating={rating} />;
}

function MenuListRow({ menu, aside }: { menu: MessMenuLike; aside?: ReactNode }) {
  const { t } = useTranslation();
  const label = useMealLabel();
  const visual = mealVisual(menu.meal);
  const title = menuTitle(menu);
  const items = menuItemNames(menu);
  return (
    <View className="flex-row gap-3 px-4 py-3">
      <IconWell icon={visual.icon} tone={visual.tone} size={36} />
      <View className="min-w-0 flex-1 gap-0.5">
        <View className="flex-row items-start gap-2">
          <Text variant="subhead" className="min-w-0 flex-1 font-semibold">
            {label(menu.meal)}
            {title ? <Text variant="subhead" color="muted">{` · ${title}`}</Text> : null}
          </Text>
          {aside ? <View className="shrink-0">{aside}</View> : null}
        </View>
        <ServeTime time={menu.serve_time} />
        <Text variant="subhead" color={items.length > 0 ? "default" : "muted"} className="mt-0.5">
          {items.length > 0 ? items.join(", ") : t("mess.itemsNotListed")}
        </Text>
      </View>
    </View>
  );
}

export function MenuDayList({
  menus,
  today,
  isLoading,
  isError,
  onRetry,
  emptyIcon,
  emptyTitle,
  emptyBody,
  renderAside,
}: {
  /** Already sorted in the order the days should appear. */
  menus: ReadonlyArray<MessMenuLike>;
  today: string;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  emptyIcon: LucideIcon;
  emptyTitle: string;
  emptyBody?: string;
  renderAside?: (menu: MessMenuLike) => ReactNode;
}) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;

  if (isLoading) {
    return (
      <View className="gap-3" accessibilityLabel={t("common.loading")}>
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-28 w-full rounded-card" />
        ))}
      </View>
    );
  }
  if (isError) {
    return (
      <Card>
        <InlineError label={t("mess.list.loadError")} onRetry={onRetry} />
      </Card>
    );
  }
  const groups = groupByDate(menus);
  if (groups.length === 0) {
    return (
      <Card>
        <EmptyState icon={emptyIcon} tone="brand" title={emptyTitle} description={emptyBody} isCompact />
      </Card>
    );
  }
  return (
    <View className="gap-5">
      {groups.map((g) => {
        const rel = relativeDay(g.date, today);
        const heading = rel
          ? t(`mess.day.${rel}`)
          : formatInProperty(g.date, null, { weekday: "long" }, locale);
        const date = formatInProperty(g.date, null, { weekday: "short", day: "numeric", month: "short" }, locale);
        return (
          <View key={g.date} className="gap-2">
            <View className="flex-row items-baseline gap-2 px-1" accessible accessibilityRole="header" accessibilityLabel={`${heading}, ${date}`}>
              <Text variant="headline">{heading}</Text>
              <Text variant="footnote" color="muted">
                {date}
              </Text>
            </View>
            <Card padded={false}>
              {g.menus.map((m, i) => (
                <View key={m.id}>
                  {i > 0 ? <ListSeparator isInset /> : null}
                  <MenuListRow menu={m} aside={renderAside?.(m)} />
                </View>
              ))}
            </Card>
          </View>
        );
      })}
    </View>
  );
}

// ─── Home tile ──────────────────────────────────────────────────────────────

/**
 * Home "Today's mess": the published meals on the property's clock (same
 * query and cache entry as the Mess tab), "Up next" on the next meal to be
 * served and a check on meals already served.
 */
export function MessHomeCard({
  schedule,
  isLoading,
  isError,
  onRetry,
  onPress,
}: {
  schedule: ReadonlyArray<ScheduledMeal>;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onPress?: () => void;
}) {
  const { t } = useTranslation();
  const locale = APP_LOCALE;
  const label = useMealLabel();
  const muted = useCSSColor("mutedForeground");

  let body: ReactNode;
  if (isLoading) body = <SkeletonText lines={3} />;
  else if (isError) body = <InlineError label={t("mess.today.loadError")} onRetry={onRetry} />;
  else if (schedule.length === 0) {
    body = (
      <Text variant="subhead" color="muted">
        {t("mess.home.empty")}
      </Text>
    );
  } else {
    body = (
      <View className="gap-1">
        {schedule.map(({ menu, status }) => {
          const visual = mealVisual(menu.meal);
          const isNext = status === "upcoming";
          const items = menuItemNames(menu);
          const time = formatServeTime(menu.serve_time, locale);
          return (
            <View
              key={menu.id}
              className={cx("flex-row items-start gap-3 rounded-xl px-2 py-2", isNext && "bg-tone-brand-bg")}
              style={{ borderCurve: "continuous" }}
            >
              <IconWell icon={visual.icon} tone={visual.tone} size={28} />
              <View className="min-w-0 flex-1">
                <View className="flex-row flex-wrap items-center gap-2">
                  <Text variant="subhead" className="font-semibold">
                    {label(menu.meal)}
                  </Text>
                  {time ? (
                    <Text variant="footnote" color="muted">
                      {time}
                    </Text>
                  ) : null}
                  {isNext ? <TonePill tone="brand" icon={Clock} label={t("mess.home.upNext")} /> : null}
                  {status === "served" ? <TonePill tone="success" icon={CircleCheck} label={t("mess.status.served")} /> : null}
                </View>
                <Text variant="footnote" color="muted" numberOfLines={2}>
                  {items.length > 0 ? items.join(", ") : (menuTitle(menu) ?? t("mess.itemsNotListed"))}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    );
  }

  return (
    <Card onPress={onPress} accessibilityHint={onPress ? t("mess.home.hint") : undefined} className="gap-3">
      <View className="flex-row items-center gap-3">
        <IconWell icon={UtensilsCrossed} tone="success" size={32} />
        <Text variant="headline" className="flex-1" accessibilityRole="header">
          {t("mess.home.title")}
        </Text>
        {onPress ? <ChevronRight size={18} color={muted} strokeWidth={2} /> : null}
      </View>
      {body}
    </Card>
  );
}
