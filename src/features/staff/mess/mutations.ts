/**
 * Staff Mess writes (web MenuFormSheet, PlannedMealCard, HeadcountEditor), with
 * the staff member's own JWT: mm_warden / mm_admin (can_manage_mess_menus /
 * is_hostel_admin), mmi_scoped and mh_staff are the boundary, and the
 * feedback-lock triggers refuse a change to a rated menu. Nothing is
 * optimistic; every write refreshes the "mess-menus" domain (planner,
 * coverage, feedback and the activity feed).
 *
 * - Publish: insert the menu as PUBLISHED, then its items in order. If the
 *   items fail the menu already exists (a retry would only hit the unique
 *   (property, date, meal) key), so the result is "partial" and the user is
 *   sent to the card's Edit (web).
 * - Edit: update the menu, replace its items (delete + insert, as web).
 * - Delete: the menu (its items, headcount and feedback cascade). Locked once
 *   rated (the item trigger refuses the cascade).
 * - Headcount: update the existing row, else insert one.
 */
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import { messMenuFormSchema, type MessMenuFormInput, type MessHeadcountValues } from "@/schemas/mess";

import { invalidateStaffDomains } from "../keys";
import { parseItems, type StaffMenu } from "./model";

/** A form that failed validation: `fieldErrors` maps a field to its i18n key. */
export class MenuFormError extends Error {
  readonly fieldErrors: Partial<Record<keyof MessMenuFormInput, string>>;
  constructor(fieldErrors: Partial<Record<keyof MessMenuFormInput, string>>) {
    super("invalid menu form");
    this.name = "MenuFormError";
    this.fieldErrors = fieldErrors;
  }
}

export function validateMenuForm(input: MessMenuFormInput) {
  const parsed = messMenuFormSchema.safeParse(input);
  if (parsed.success) return { data: parsed.data, errors: null };
  const errors: Partial<Record<keyof MessMenuFormInput, string>> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path[0];
    if (key === "meal" || key === "title" || key === "menuDate" || key === "items" || key === "serveTime") {
      errors[key] ??= issue.message;
    }
  }
  return { data: null, errors };
}

interface Scope {
  tenantId: string | null;
  propertyId: string | null;
  userId: string | null;
}

export type SaveMenuRequest = { kind: "create"; input: MessMenuFormInput } | { kind: "edit"; menu: StaffMenu; input: MessMenuFormInput };

export function useSaveMenu(scope: Scope) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (req: SaveMenuRequest): Promise<"saved" | "partial"> => {
      const { data, errors } = validateMenuForm(req.input);
      if (!data) throw new MenuFormError(errors ?? {});
      const items = parseItems(data.items);

      if (req.kind === "edit") {
        const menu = req.menu;
        const { data: updated, error: updErr } = await supabase
          .from("mess_menus")
          .update({
            meal: data.meal,
            title: data.title || null,
            menu_date: data.menuDate,
            serve_time: data.serveTime || null,
          })
          .eq("id", menu.id)
          .select("id");
        if (updErr) throw updErr;
        // RLS filtered the update out (permission revoked, or the menu is gone):
        // stop before touching the items, never a silent "Menu updated".
        if (!updated || updated.length === 0) throw new Error("staffMess.errors.notUpdated");
        const { error: delErr } = await supabase.from("mess_menu_items").delete().eq("mess_menu_id", menu.id);
        if (delErr) throw delErr;
        if (items.length > 0) {
          const { error: insErr } = await supabase.from("mess_menu_items").insert(
            items.map((name, i) => ({
              tenant_id: menu.tenant_id,
              property_id: menu.property_id,
              mess_menu_id: menu.id,
              item_name: name,
              display_order: i,
            })),
          );
          if (insErr) throw insErr;
        }
        return "saved";
      }

      const { tenantId, propertyId, userId } = scope;
      if (!tenantId || !propertyId) throw new Error("staffMess.errors.scope");
      const nowIso = new Date().toISOString();
      const { data: menu, error } = await supabase
        .from("mess_menus")
        .insert({
          tenant_id: tenantId,
          property_id: propertyId,
          menu_date: data.menuDate,
          meal: data.meal,
          title: data.title || null,
          serve_time: data.serveTime || null,
          status: "PUBLISHED",
          created_by: userId,
          published_by: userId,
          published_at: nowIso,
        })
        .select("id")
        .single();
      if (error) throw error;
      if (items.length > 0) {
        const { error: itemsErr } = await supabase.from("mess_menu_items").insert(
          items.map((name, i) => ({
            tenant_id: tenantId,
            property_id: propertyId,
            mess_menu_id: menu.id,
            item_name: name,
            display_order: i,
          })),
        );
        if (itemsErr) return "partial";
      }
      return "saved";
    },
    // A partly-failed publish still created the menu, so always refresh.
    onSettled: () => invalidateStaffDomains(qc, ["mess-menus"]),
  });
}

export function useDeleteMenu() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (menuId: string) => {
      const { data, error } = await supabase.from("mess_menus").delete().eq("id", menuId).select("id");
      if (error) throw error;
      // RLS filtered the delete out (or it was already gone): say so, never a silent success.
      if (!data || data.length === 0) throw new Error("staffMess.errors.notDeleted");
    },
    onSettled: () => invalidateStaffDomains(qc, ["mess-menus"]),
  });
}

export function useSaveHeadcount(scope: Scope) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (req: { menu: StaffMenu; values: MessHeadcountValues }) => {
      const { menu, values } = req;
      const existing = menu.mess_headcounts[0];
      const patch = {
        expected_count: values.expectedCount,
        actual_count: values.actualCount,
        recorded_by: scope.userId,
        recorded_at: new Date().toISOString(),
      };
      if (existing) {
        const { data, error } = await supabase.from("mess_headcounts").update(patch).eq("id", existing.id).select("id");
        if (error) throw error;
        if (!data || data.length === 0) throw new Error("staffMess.errors.forbidden");
        return;
      }
      const { error } = await supabase.from("mess_headcounts").insert({
        ...patch,
        tenant_id: menu.tenant_id,
        property_id: menu.property_id,
        mess_menu_id: menu.id,
      });
      if (error) throw error;
    },
    onSettled: () => invalidateStaffDomains(qc, ["mess-menus"]),
  });
}
