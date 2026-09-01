import { useEffect, useId } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";

export interface AppNotificationRow {
  id: string;
  tenant_id: string;
  property_id: string | null;
  recipient_user_id: string | null;
  event_type: string;
  channel: string;
  template_key: string;
  payload: Record<string, unknown> | null;
  status: string;
  read_at: string | null;
  created_at: string;
}

export function useMyNotifications() {
  const qc = useQueryClient();
  const instanceId = useId();

  const query = useQuery({
    queryKey: ["my-notifications"],
    queryFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData.user?.id;
      if (!userId) return [] as AppNotificationRow[];

      const { data, error } = await supabase
        .from("notifications")
        .select(
          "id, tenant_id, property_id, recipient_user_id, event_type, channel, template_key, payload, status, read_at, created_at",
        )
        .eq("recipient_user_id", userId)
        .eq("channel", "IN_APP")
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return (data ?? []) as AppNotificationRow[];
    },
  });

  useEffect(() => {
    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;

    void supabase.auth.getUser().then(({ data }) => {
      const userId = data.user?.id;
      if (!userId || cancelled) return;

      const topic = `notif-${userId}-${instanceId}`;
      channel = supabase
        .channel(topic)
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "notifications",
            filter: `recipient_user_id=eq.${userId}`,
          },
          () => {
            void qc.invalidateQueries({ queryKey: ["my-notifications"] });
          },
        )
        .subscribe();
    });

    return () => {
      cancelled = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [instanceId, qc]);

  return query;
}

export async function markNotificationRead(id: string) {
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function markAllNotificationsRead(ids: string[]) {
  if (!ids.length) return;
  const { error } = await supabase
    .from("notifications")
    .update({ read_at: new Date().toISOString() })
    .in("id", ids);
  if (error) throw error;
}

export function notificationTitle(row: AppNotificationRow): string {
  const key = row.template_key.replace(/_/g, " ");
  if (row.event_type) {
    return row.event_type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  }
  return key.replace(/\b\w/g, (c) => c.toUpperCase());
}

export function notificationBody(row: AppNotificationRow): string {
  const p = row.payload ?? {};
  if (typeof p.title === "string" && p.title.trim()) return p.title;
  if (typeof p.body === "string" && p.body.trim()) return p.body;
  if (typeof p.complaint_number === "string") {
    return `Ref ${p.complaint_number}`;
  }
  if (typeof p.pass_number === "string") {
    return `Pass ${p.pass_number}`;
  }
  if (typeof p.invoice_number === "string") {
    return `Invoice ${p.invoice_number}`;
  }
  return row.template_key.replace(/_/g, " ");
}
