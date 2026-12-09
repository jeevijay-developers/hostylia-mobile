/**
 * Whether any design-system `<Sheet>` is open right now (counted, so nested
 * or stacked sheets work). Dependency-free on purpose: the design layer
 * publishes it, features read it. Used by the notification priming host so
 * the priming sheet never slides up over an in-tree sheet (a cash payment
 * confirmation, a refund decision, a gate-pass decision, any form).
 */
import { useEffect } from "react";

let openCount = 0;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

/** Subscribes to open / close changes; returns the unsubscribe. */
export function subscribeOverlayPresence(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True while at least one design-system sheet is open. */
export function isAnyOverlayOpen(): boolean {
  return openCount > 0;
}

/** Counts the calling sheet as open while `isOpen`. */
export function useOverlayPresence(isOpen: boolean): void {
  useEffect(() => {
    if (!isOpen) return;
    openCount += 1;
    emit();
    return () => {
      openCount = Math.max(0, openCount - 1);
      emit();
    };
  }, [isOpen]);
}
