export type SegmentOption<T extends string> = {
  value: T;
  /** Already-translated, short (one or two words). */
  label: string;
};

export type SegmentedControlProps<T extends string> = {
  options: ReadonlyArray<SegmentOption<T>>;
  value: T;
  onChange: (value: T) => void;
  isDisabled?: boolean;
  /** Spoken name of the whole control, e.g. "Filter by status". */
  accessibilityLabel?: string;
  className?: string;
};
