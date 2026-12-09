import { isNotDeployedError, sendPhoneOtp } from "@/lib/db.pending";
import { supabase } from "@/lib/supabase";

/**
 * Sends a login OTP to an already-normalized "+91XXXXXXXXXX" number.
 * B6 `send-phone-otp` first (registration-state check + rate limits); while it
 * is not deployed, `signInWithOtp` directly — the number is always normalized
 * first so an alternate format never creates a second account (contract §5.2).
 * Throws on failure; map with `otpSendErrorKey`.
 */
export async function requestPhoneOtp(phoneE164: string): Promise<void> {
  try {
    await sendPhoneOtp(phoneE164);
    return;
  } catch (e) {
    if (!isNotDeployedError(e)) throw e;
  }
  const { error } = await supabase.auth.signInWithOtp({ phone: phoneE164 });
  if (error) throw error;
}

/** Verifies the SMS code; the session is persisted by supabase-js on success. */
export async function verifyPhoneOtp(phoneE164: string, token: string): Promise<string | null> {
  const { error } = await supabase.auth.verifyOtp({ phone: phoneE164, token, type: "sms" });
  return error ? error.message : null;
}
