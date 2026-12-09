/**
 * One-shot "switch to the record's owner" for parent notification links that
 * carry no `student_id` (FEE_REMINDER, legacy PAYMENT_RECEIPT,
 * NOTICE_BROADCAST, COMPLAINT_RESOLVED_SUBMITTER; contract §1.2).
 *
 * routing.ts adds `?owner=<notification id>` to those targets only. A screen
 * may look up the owner of the record it shows, and switch to that LINKED
 * child, only while that token is unconsumed. The token is consumed the first
 * time the screen settles (record found for the current child, owner looked
 * up, or switched), so:
 * - an in-app push (no `owner`) never switches child;
 * - a detail left open in another tab's stack never undoes a switch the
 *   parent made later (it shows "not found" for the new child instead).
 *
 * Tokens are kept for the app session (module scope survives the remount a
 * child switch causes, keyed by `student_id`).
 */
import { useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useReducer } from "react";

import type { ParentScope } from "./scope";

const consumed = new Set<string>();

export interface OwnerLink {
  /** The unconsumed owner token of this route, or null. */
  token: string | null;
  consume: () => void;
}

export function useOwnerLink(): OwnerLink {
  const params = useLocalSearchParams<{ owner?: string }>();
  const raw = typeof params.owner === "string" && params.owner.length > 0 ? params.owner : null;
  const [, rerender] = useReducer((x: number) => x + 1, 0);
  const token = raw && !consumed.has(raw) ? raw : null;
  const consume = useCallback(() => {
    if (!raw || consumed.has(raw)) return;
    consumed.add(raw);
    rerender();
  }, [raw]);
  return { token, consume };
}

/**
 * Applies an owner switch once: selects `target` (already checked against the
 * linked list by the caller) or, when there is nothing to switch to and the
 * screen has settled (`isDone`), just consumes the token.
 */
export function useApplyOwnerSwitch({
  link,
  scope,
  target,
  isDone,
}: {
  link: OwnerLink;
  scope: Pick<ParentScope, "selectChild">;
  target: string | null;
  isDone: boolean;
}) {
  const { token, consume } = link;
  const { selectChild } = scope;
  useEffect(() => {
    if (!token) return;
    if (target) {
      consume();
      selectChild(target);
    } else if (isDone) {
      consume();
    }
  }, [consume, isDone, selectChild, target, token]);
}
