import { useEffect, useState } from "react";

/**
 * Returns `value` delayed by `delayMs` (default 300ms).
 * Use for search/filter queries so work doesn't run on every keystroke.
 */
export function useDebouncedValue<T>(value: T, delayMs = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const handle = setTimeout(() => setDebounced(value), delayMs);
    return () => clearTimeout(handle);
  }, [value, delayMs]);

  return debounced;
}
