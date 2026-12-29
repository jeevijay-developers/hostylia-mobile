/**
 * KeyValueRow: one label/value line of a detail card (complaint info, gate
 * pass details, invoice amounts, receipt and refund details).
 *
 * - One accessibility element: "label: value", plus `trailingAccessibilityLabel`
 *   when `trailing` (a TonePill, badge…) carries meaning. Without it a screen
 *   reader never hears the trailing content (same rule as ListRow).
 * - The label column is flexible, never a fixed width: it takes about a third
 *   of the row (at most 40%) and the whole row stacks label-over-value once the
 *   system font scale passes 1.3, so Dynamic Type / Android font scaling and
 *   long labels never wrap letter by letter.
 * - `layout="stacked"` always puts the label above the value.
 * - `valueAlign="right"` right-aligns the value (money columns).
 */
import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { useWindowDimensions, View } from "react-native";

import { cx } from "@/design/cx";
import { Text } from "@/design/Text";
import { useCSSColor } from "@/theme/use-theme-colors";

/** Font scale above which an inline row stacks its label over its value. */
const STACK_FONT_SCALE = 1.3;
const TABULAR = { fontVariant: ["tabular-nums" as const] };

export interface KeyValueRowProps {
  label: string;
  value: string;
  icon?: LucideIcon;
  hasDivider?: boolean;
  /** Rendered under the value (e.g. a status pill). */
  trailing?: ReactNode;
  /** What `trailing` says, already translated; appended to the row label. */
  trailingAccessibilityLabel?: string;
  layout?: "inline" | "stacked";
  valueAlign?: "left" | "right";
  /** Bold label + value (totals). */
  isStrong?: boolean;
  /** Extra classes for the value text, e.g. a tone colour paired with an icon elsewhere. */
  valueClassName?: string;
  /** "compact" for dense money tables. */
  density?: "regular" | "compact";
  className?: string;
}

export function KeyValueRow({
  label,
  value,
  icon: Icon,
  hasDivider = false,
  trailing,
  trailingAccessibilityLabel,
  layout = "inline",
  valueAlign = "left",
  isStrong = false,
  valueClassName,
  density = "regular",
  className,
}: KeyValueRowProps) {
  const brand = useCSSColor("primary");
  const line = useCSSColor("border");
  const { fontScale } = useWindowDimensions();
  const isStacked = layout === "stacked" || fontScale > STACK_FONT_SCALE;
  const alignRight = valueAlign === "right" && !isStacked;
  const a11yLabel = [`${label}: ${value}`, trailingAccessibilityLabel].filter(Boolean).join(", ");

  const labelText = (
    <Text
      variant={isStacked ? "footnote" : "subhead"}
      color={isStrong ? "default" : "muted"}
      className={cx(isStrong && "font-semibold")}
      style={isStacked ? undefined : { flexShrink: 1, flexBasis: "34%", maxWidth: "40%" }}
    >
      {label}
    </Text>
  );
  const valueBlock = (
    <View className={cx("min-w-0 gap-1", !isStacked && "flex-1", alignRight && "items-end")}>
      <Text
        variant="subhead"
        className={cx(isStrong ? "font-semibold" : "font-medium", alignRight && "text-right", valueClassName)}
        style={TABULAR}
      >
        {value}
      </Text>
      {trailing}
    </View>
  );

  return (
    <View
      className={cx(
        "flex-row items-start gap-3",
        density === "compact" ? "py-2" : "py-3",
        hasDivider && "border-t",
        className,
      )}
      style={hasDivider ? { borderTopColor: line } : undefined}
      accessible
      accessibilityLabel={a11yLabel}
    >
      {Icon ? (
        <View className="pt-0.5">
          <Icon size={18} color={brand} strokeWidth={2} />
        </View>
      ) : null}
      {isStacked ? (
        <View className="min-w-0 flex-1 gap-0.5">
          {labelText}
          {valueBlock}
        </View>
      ) : (
        <>
          {labelText}
          {valueBlock}
        </>
      )}
    </View>
  );
}
