/**
 * Thin client wrapper around the shared `send-notification` Edge Function.
 * Never throws — notification failures must not break business mutations.
 */
import { supabase } from "@/lib/supabase";

type Channel = "IN_APP" | "SMS" | "WHATSAPP" | "EMAIL";

export type DispatchNotificationArgs = {
  channel: Channel;
  templateKey: string;
  recipient: { userId?: string; phone?: string; email?: string };
  variables?: Record<string, unknown>;
  eventType: string;
  tenantId: string;
  propertyId?: string | null;
  referenceId?: string;
  locale?: string;
};

export async function dispatchNotification(
  args: DispatchNotificationArgs,
): Promise<{ ok: boolean; message?: string }> {
  try {
    const { data, error } = await supabase.functions.invoke("send-notification", {
      body: args,
    });
    if (error) {
      console.warn("dispatchNotification failed", error.message);
      return { ok: false, message: error.message };
    }
    if (!data?.ok) {
      console.warn("dispatchNotification rejected", data);
      return { ok: false, message: data?.message ?? data?.error_code };
    }
    return { ok: true };
  } catch (e) {
    console.warn("dispatchNotification unexpected", e);
    return { ok: false, message: e instanceof Error ? e.message : "unknown" };
  }
}
