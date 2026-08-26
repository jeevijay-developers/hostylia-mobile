/**
 * Temporary phone-auth stub while Supabase SMS provider is not configured.
 * Accepts OTP `123456` and signs the user into a session as STUDENT.
 * Prefer anonymous auth (no email confirmation). Fall back to email password
 * when anonymous is disabled and email confirmation is off.
 * Remove once phone OTP is live.
 */
import { INTENDED_STUDENT_ROLE, syncProfileAfterAuth } from "@/lib/auth-session";
import { supabase } from "@/lib/supabase";

export const DEV_HARDCODED_OTP = "123456";

/** Stub is on until real SMS provider is wired. */
export const DEV_OTP_STUB_ENABLED = true;

export function isDevHardcodedOtp(token: string): boolean {
  return DEV_OTP_STUB_ENABLED && token.trim() === DEV_HARDCODED_OTP;
}

function stubEmailForPhone(phoneE164: string): string {
  const digits = phoneE164.replace(/\D/g, "");
  return `otp.${digits}@dev.hostylia.local`;
}

const STUB_PASSWORD = "HostyliaDevOtp123!";

/**
 * Creates or reuses a Supabase session for the phone number so the app can
 * navigate past the auth gate (student shell).
 */
export async function enterAppWithDevOtp(phoneE164: string): Promise<void> {
  // Anonymous first — works even when "Confirm email" is enabled.
  const anon = await supabase.auth.signInAnonymously({
    options: {
      data: {
        intended_role: INTENDED_STUDENT_ROLE,
        full_name: "Dev Student",
        phone: phoneE164,
      },
    },
  });

  if (!anon.error && anon.data.session) {
    await attachDevPhone(phoneE164);
    return;
  }

  const email = stubEmailForPhone(phoneE164);

  const signIn = await supabase.auth.signInWithPassword({
    email,
    password: STUB_PASSWORD,
  });

  if (!signIn.error && signIn.data.session) {
    await attachDevPhone(phoneE164);
    return;
  }

  const signUp = await supabase.auth.signUp({
    email,
    password: STUB_PASSWORD,
    options: {
      data: {
        intended_role: INTENDED_STUDENT_ROLE,
        full_name: "Dev Student",
        phone: phoneE164,
      },
    },
  });

  if (!signUp.error && signUp.data.session) {
    await attachDevPhone(phoneE164);
    return;
  }

  const detail =
    anon.error?.message ||
    signIn.error?.message ||
    signUp.error?.message ||
    "Dev OTP session could not be created.";

  throw new Error(
    `${detail} Enable Anonymous sign-ins (or disable Confirm email) in Supabase Auth settings.`,
  );
}

async function attachDevPhone(phoneE164: string): Promise<void> {
  await supabase.auth.updateUser({
    data: {
      intended_role: INTENDED_STUDENT_ROLE,
      phone: phoneE164,
    },
  });
  await syncProfileAfterAuth({
    fullName: "Dev Student",
    phone: phoneE164,
  });
}
