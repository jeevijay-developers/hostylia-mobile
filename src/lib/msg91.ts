/**
 * MSG91 Flow / OTP helpers for server-side use only (Node scripts, Edge Functions).
 * Do NOT import this from Expo UI code — `MSG91_AUTH_KEY` must never be EXPO_PUBLIC_.
 *
 * Auth: header or query `authkey`
 * Flow send: POST https://control.msg91.com/api/v5/flow/
 * OTP send:  POST https://control.msg91.com/api/v5/otp
 */
import { MSG91_TEMPLATES, type Msg91TemplateKey } from "@/lib/msg91-templates";

const FLOW_URL = "https://control.msg91.com/api/v5/flow/";
const OTP_URL = "https://control.msg91.com/api/v5/otp";

export type Msg91Recipient = {
  mobiles: string;
  [variable: string]: string;
};

function authKey(): string {
  const key = process.env.MSG91_AUTH_KEY?.trim();
  if (!key) {
    throw new Error("MSG91_AUTH_KEY is not set (server env / Edge Function secret only).");
  }
  return key;
}

function normalizeMobile(mobile: string): string {
  return mobile.replace(/[^\d]/g, "");
}

/** Send a Flow (template) SMS. `templateId` is the MSG91 Flow/Template ID from the dashboard. */
export async function sendMsg91FlowSms(params: {
  templateId: string;
  recipients: Msg91Recipient[];
  shortUrl?: "0" | "1";
  realTimeResponse?: "0" | "1";
}): Promise<unknown> {
  const body = {
    template_id: params.templateId,
    short_url: params.shortUrl ?? "0",
    realTimeResponse: params.realTimeResponse ?? "1",
    recipients: params.recipients.map((r) => ({
      ...r,
      mobiles: normalizeMobile(r.mobiles),
    })),
  };

  const res = await fetch(FLOW_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      authkey: authKey(),
    },
    body: JSON.stringify(body),
  });

  const json = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) {
    throw new Error(`MSG91 Flow HTTP ${res.status}: ${JSON.stringify(json)}`);
  }
  return json;
}

/** Convenience: send by Hostylia template key once `msg91TemplateId` is filled in. */
export async function sendHostyliaTemplateSms(
  key: Msg91TemplateKey,
  recipients: Msg91Recipient[],
): Promise<unknown> {
  const tpl = MSG91_TEMPLATES[key];
  if (!tpl.msg91TemplateId) {
    throw new Error(
      `MSG91 template id missing for ${key}. Paste the Flow/Template ID from MSG91 dashboard into src/lib/msg91-templates.ts`,
    );
  }
  return sendMsg91FlowSms({ templateId: tpl.msg91TemplateId, recipients });
}

/** Send OTP via MSG91 OTP API (AUTH_LOGIN_OTP DLT template mapped in MSG91 OTP section). */
export async function sendMsg91Otp(params: {
  mobile: string;
  templateId: string;
  otp?: string;
  otpExpiryMinutes?: number;
  otpLength?: number;
}): Promise<unknown> {
  const url = new URL(OTP_URL);
  url.searchParams.set("template_id", params.templateId);
  url.searchParams.set("mobile", normalizeMobile(params.mobile));
  url.searchParams.set("otp_expiry", String(params.otpExpiryMinutes ?? 10));
  url.searchParams.set("otp_length", String(params.otpLength ?? 6));
  url.searchParams.set("realTimeResponse", "1");
  if (params.otp) url.searchParams.set("otp", params.otp);

  const res = await fetch(url.toString(), {
    method: "GET",
    headers: { authkey: authKey() },
  });

  const json = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) {
    throw new Error(`MSG91 OTP HTTP ${res.status}: ${JSON.stringify(json)}`);
  }
  return json;
}

export async function verifyMsg91Otp(params: {
  mobile: string;
  otp: string;
}): Promise<unknown> {
  const url = new URL(`${OTP_URL}/verify`);
  url.searchParams.set("mobile", normalizeMobile(params.mobile));
  url.searchParams.set("otp", params.otp);

  const res = await fetch(url.toString(), {
    method: "GET",
    headers: { authkey: authKey() },
  });

  const json = (await res.json().catch(() => ({}))) as unknown;
  if (!res.ok) {
    throw new Error(`MSG91 OTP verify HTTP ${res.status}: ${JSON.stringify(json)}`);
  }
  return json;
}
