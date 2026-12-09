/**
 * Timeline: a vertical list of lifecycle steps (gate pass, complaint,
 * refund…): a tone icon node per step joined by a rail, the step title and
 * an optional time/detail line.
 *
 * Step states, each colour + icon (never colour alone):
 * - `done`: tone fill with the step's icon (default check).
 * - `current`: tone ring + icon (the step the item is waiting on).
 * - `upcoming`: hollow neutral ring, muted title.
 * - `failed`: danger fill with a cross (rejected, cancelled…).
 *
 * The whole timeline reads as one list; every step is announced as
 * "<title>, <state>, <detail>".
 */
import { Check, Circle, X, type LucideIcon } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { cx } from "@/design/cx";
import { Text } from "@/design/Text";
import { toneSpecs, type StatusTone } from "@/theme/status";
import { useToneColors } from "@/theme/use-theme-colors";

export type TimelineStepState = "done" | "current" | "upcoming" | "failed";

export type TimelineStep = {
  key: string;
  /** Already-translated. */
  title: string;
  /** e.g. a formatted time, or the rejection reason. */
  detail?: string;
  state: TimelineStepState;
  /** Tone for done/current steps. Default `success` (done) / `brand` (current). */
  tone?: StatusTone;
  icon?: LucideIcon;
};

const NODE = 28;

function Node({ step }: { step: TimelineStep }) {
  const tone: StatusTone =
    step.state === "failed"
      ? "danger"
      : step.state === "upcoming"
        ? "neutral"
        : (step.tone ?? (step.state === "done" ? "success" : "brand"));
  const colors = useToneColors(tone);
  const spec = toneSpecs[tone];
  const Icon =
    step.state === "failed" ? X : step.state === "upcoming" ? Circle : (step.icon ?? (step.state === "done" ? Check : Circle));
  const isFilled = step.state === "done" || step.state === "failed";
  return (
    <View
      className={cx(
        "items-center justify-center rounded-full border-2",
        isFilled ? spec.className.solid : spec.className.bg,
        isFilled ? "border-transparent" : spec.className.border,
      )}
      style={{ width: NODE, height: NODE }}
    >
      <Icon
        size={step.state === "upcoming" ? 8 : 14}
        color={isFilled ? colors.onSolid : colors.fg}
        strokeWidth={step.state === "upcoming" ? 3 : 2.6}
        fill={step.state === "upcoming" ? colors.fg : "none"}
      />
    </View>
  );
}

export function Timeline({ steps, className }: { steps: readonly TimelineStep[]; className?: string }) {
  const { t } = useTranslation();
  return (
    <View className={cx("gap-0", className)} accessibilityRole="list">
      {steps.map((step, index) => {
        const isLast = index === steps.length - 1;
        const stateLabel = t(`timeline.state.${step.state}`);
        return (
          <View
            key={step.key}
            className="flex-row gap-3"
            accessible
            accessibilityLabel={[step.title, stateLabel, step.detail].filter(Boolean).join(", ")}
          >
            <View className="items-center" style={{ width: NODE }}>
              <Node step={step} />
              {!isLast ? (
                <View
                  className={cx(
                    "flex-1",
                    step.state === "done" ? "bg-tone-success-border" : "bg-separator",
                  )}
                  style={{ width: 2, minHeight: 18, marginVertical: 2 }}
                />
              ) : null}
            </View>
            <View className={cx("min-w-0 flex-1", !isLast && "pb-4")} style={{ paddingTop: 3 }}>
              <Text
                variant="subhead"
                className={cx("font-semibold", step.state === "upcoming" && "text-muted-foreground")}
              >
                {step.title}
              </Text>
              {step.detail ? (
                <Text variant="footnote" color="muted" style={{ marginTop: StyleSheet.hairlineWidth }}>
                  {step.detail}
                </Text>
              ) : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}
