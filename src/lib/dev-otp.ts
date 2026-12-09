/**
 * Dev-only phone-auth stub. Metro sets `__DEV__` to false in release/Play builds,
 * so OTP `123456` and `*.hostylia.local` seeded sessions never ship in production AABs.
 * Production OTP: Supabase Auth Send SMS hook → Edge `send-sms-hook` → MSG91.
 *
 * Seeded Auth users matching `*@hostylia.local` / `*@dev.hostylia.local` were
 * banned in production Auth before public listing (2026-09).
 */
import { INTENDED_STUDENT_ROLE, syncProfileAfterAuth } from "@/lib/auth-session";
import { supabase } from "@/lib/supabase";

export const DEV_HARDCODED_OTP = "123456";

/**
 * Never enabled in release/Play builds. Metro inlines `__DEV__` as `false` in
 * release bundles and constant-folds every `__DEV__ ? … : …` below, so the
 * seeded accounts, their emails and STUB_PASSWORD are dead-code-eliminated.
 * `EXPO_PUBLIC_APP_ENV=production` additionally forces it off in a dev-client
 * build pointed at production.
 */
export const DEV_OTP_STUB_ENABLED =
  __DEV__ && process.env.EXPO_PUBLIC_APP_ENV !== "production";

export type DevTestRole = "STUDENT" | "WARDEN";

export interface DevTestAccount {
  /** Match when E.164 digits end with this (10-digit Indian mobile). */
  phoneSuffix: string;
  /** Shown on the login screen in dev mode. */
  displayPhone: string;
  role: DevTestRole;
  email: string;
  fullName: string;
}

/** Seeded Supabase users with real tenant / role data for mobile QA. */
export const DEV_TEST_ACCOUNTS: DevTestAccount[] = __DEV__
  ? [
  {
    phoneSuffix: "7000000009",
    displayPhone: "7000000009",
    role: "STUDENT",
    email: "otp.917000000009@dev.hostylia.local",
    fullName: "Dev Student",
  },
  {
    phoneSuffix: "9900110003",
    displayPhone: "9900110003",
    role: "WARDEN",
    email: "warden.mobile.test@hostylia.local",
    fullName: "Mobile Test Warden",
  },
]
  : [];

const STUB_PASSWORD = __DEV__ ? "HostyliaDevOtp123!" : "";

function assertDevStub(): void {
  if (!DEV_OTP_STUB_ENABLED) throw new Error("Dev OTP stub is disabled in this build.");
}

export function isDevHardcodedOtp(token: string): boolean {
  return DEV_OTP_STUB_ENABLED && token.trim() === DEV_HARDCODED_OTP;
}

export function matchDevTestAccount(phoneE164: string): DevTestAccount | null {
  const digits = phoneE164.replace(/\D/g, "");
  return (
    DEV_TEST_ACCOUNTS.find((account) => digits.endsWith(account.phoneSuffix)) ??
    null
  );
}

function stubEmailForPhone(phoneE164: string): string {
  const digits = phoneE164.replace(/\D/g, "");
  return __DEV__ ? `otp.${digits}@dev.hostylia.local` : "";
}

async function signInDevTestAccount(
  account: DevTestAccount,
  phoneE164: string,
): Promise<void> {
  const signIn = await supabase.auth.signInWithPassword({
    email: account.email,
    password: STUB_PASSWORD,
  });

  if (signIn.error || !signIn.data.session) {
    throw new Error(
      signIn.error?.message ??
        `Dev ${account.role.toLowerCase()} sign-in failed for ${account.displayPhone}.`,
    );
  }

  await supabase.auth.updateUser({
    data: {
      ...(account.role === "STUDENT"
        ? { intended_role: INTENDED_STUDENT_ROLE }
        : {}),
      phone: phoneE164,
    },
  });

  await syncProfileAfterAuth({
    fullName: account.fullName,
    phone: phoneE164,
  });
}

/**
 * Creates or reuses a Supabase session for the phone number so the app can
 * navigate past the auth gate (student / warden / parent shells via resolveAndGo).
 */
export async function enterAppWithDevOtp(phoneE164: string): Promise<void> {
  assertDevStub();
  const seeded = matchDevTestAccount(phoneE164);
  if (seeded) {
    await signInDevTestAccount(seeded, phoneE164);
    return;
  }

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
