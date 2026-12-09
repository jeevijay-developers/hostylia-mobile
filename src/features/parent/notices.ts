/**
 * Parent notice helpers.
 *
 * - Read state: the same device-local "New" rule as the student feed
 *   (src/features/notices/read-state.ts), scoped to the signed-in parent in
 *   the active hostel (tenant). Notices belong to a property, so siblings at
 *   the same hostel share one read state; nothing about a child is stored.
 * - Owner switch (notification links only, once): a NOTICE_BROADCAST link may
 *   name a notice of a sibling's property (rows carry no `student_id`). The
 *   notice's property is read under RLS (`notices read by linked parent`:
 *   ALL / PARENTS, linked child's property, `can_view_notices`), or taken
 *   from the notification's `property_id` when there is no notice id, and the
 *   scope switches only to a LINKED child of that property that has
 *   `can_view_notices`.
 */
import { useQuery } from "@tanstack/react-query";

import { noticeReadScopeKey, useNoticeReadState } from "@/features/notices/read-state";
import type { ParentChild } from "@/lib/parent";
import { supabase } from "@/lib/supabase";

import { PARENT_NOTICES_DOMAIN } from "./keys";
import { useApplyOwnerSwitch, useOwnerLink } from "./owner-link";
import { PARENT_NOTICE_AUDIENCES } from "./queries";
import type { ParentScope } from "./scope";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function useParentNoticeReads(scope: Pick<ParentScope, "userId" | "tenantId">) {
  return useNoticeReadState(noticeReadScopeKey(scope.userId, scope.tenantId));
}

/**
 * The linked child to show a notice of `propertyId` for, or null to stay:
 * the current child when it is at that property with `can_view_notices`,
 * else the first OTHER linked child there with the flag.
 */
function noticeChildFor(scope: ParentScope, child: ParentChild, propertyId: string | null): string | null {
  if (!propertyId) return null;
  if (child.property_id === propertyId && child.can_view_notices) return null;
  return (
    scope.children.find((c) => c.student_id !== child.student_id && c.property_id === propertyId && c.can_view_notices)
      ?.student_id ?? null
  );
}

/**
 * For a NOTICE_BROADCAST link only (`?owner=` token, owner-link.ts) and only
 * once: switches to the linked child whose hostel published `noticeId` when
 * the current child cannot show it (read empty, or `can_view_notices` off).
 * Runs before the flag check. True while the lookup / switch runs, so the
 * screen keeps its skeleton instead of flashing "not available".
 */
export function useSwitchToNoticeOwner({
  scope,
  child,
  noticeId,
  isMissing,
  isSettled,
}: {
  scope: ParentScope;
  child: ParentChild;
  noticeId: string | null;
  isMissing: boolean;
  /** The current child's read has finished (or was not needed). */
  isSettled: boolean;
}): boolean {
  const link = useOwnerLink();
  const tenantId = scope.tenantId;
  const hasOtherReader = scope.children.some((c) => c.student_id !== child.student_id && c.can_view_notices);
  const canLookup = !!tenantId && !!noticeId && UUID.test(noticeId) && hasOtherReader;
  const enabled = !!link.token && isMissing && canLookup;
  const owner = useQuery({
    queryKey: [tenantId, child.student_id, PARENT_NOTICES_DOMAIN, "owner", noticeId ?? "-"] as const,
    enabled,
    staleTime: 60_000,
    queryFn: async (): Promise<string | null> => {
      if (!tenantId || !noticeId) return null;
      const { data, error } = await supabase
        .from("notices")
        .select("property_id")
        .eq("id", noticeId)
        .eq("tenant_id", tenantId)
        .eq("status", "PUBLISHED")
        .is("deleted_at", null)
        .in("audience_type", [...PARENT_NOTICE_AUDIENCES])
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data?.property_id ?? null;
    },
  });
  const target = enabled ? noticeChildFor(scope, child, owner.data ?? null) : null;
  useApplyOwnerSwitch({
    link,
    scope,
    target,
    isDone: (isSettled && !isMissing) || (isMissing && !canLookup) || owner.isSuccess || owner.isError,
  });
  return enabled && (owner.isLoading || target !== null);
}

/**
 * A NOTICE_BROADCAST link without a notice id (all legacy rows) carries the
 * notification's `property` (routing.ts) and an `?owner=` token: once, pick
 * the linked child at that hostel with `can_view_notices`. Without a
 * property, and when the current child lacks the flag, the first linked
 * child that has it. Returns true while that switch is pending.
 */
export function useSwitchToNoticeProperty({
  scope,
  child,
  propertyId,
  isEnabled = true,
}: {
  scope: ParentScope;
  child: ParentChild;
  propertyId: string | null;
  /** Off when the link names a notice (the detail resolves its owner instead). */
  isEnabled?: boolean;
}): boolean {
  const link = useOwnerLink();
  const activeLink = isEnabled ? link : { token: null, consume: link.consume };
  const target = !activeLink.token
    ? null
    : propertyId
      ? noticeChildFor(scope, child, propertyId)
      : child.can_view_notices
        ? null
        : (scope.children.find((c) => c.student_id !== child.student_id && c.can_view_notices)?.student_id ?? null);
  useApplyOwnerSwitch({ link: activeLink, scope, target, isDone: true });
  return target !== null;
}
