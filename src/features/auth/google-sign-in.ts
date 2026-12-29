/**
 * "Continue with Google": Supabase Auth in the system browser, back through a
 * deep link. Works in Expo Go and in builds (no native Google SDK).
 *
 * PKCE, done here by hand rather than with `flowType: "pkce"` on the shared
 * client: that option also changes password-reset links, which finish on the
 * WEB app and could not be opened there without this phone's verifier. With
 * PKCE the deep link carries only a one-time code, useless to another app that
 * might claim the `hostylia://` scheme.
 *
 * The return address must be on the Supabase Auth redirect allow-list:
 * `hostylia://auth/callback` for builds, `exp://<ip>:8081/--/auth/callback` for
 * Expo Go. Otherwise Supabase opens the website instead of the app.
 * `app/+native-intent.tsx` keeps expo-router from navigating to it.
 */
import * as Crypto from "expo-crypto";
import * as Linking from "expo-linking";
import * as WebBrowser from "expo-web-browser";

import { GOOGLE_CALLBACK_PATH } from "@/features/auth/google-callback";
import { supabase, supabasePublishableKey, supabaseUrl } from "@/lib/supabase";

export type GoogleSignInOutcome = "signed_in" | "cancelled";

/** Supabase Auth refused the sign-in; `code` is its `error_code`, when it sent one. */
export class GoogleSignInError extends Error {
  readonly code: string | null;
  constructor(message: string, code: string | null = null) {
    super(message);
    this.name = "GoogleSignInError";
    this.code = code;
  }
}

/** Android can report "browser closed" a moment before it delivers the deep link. */
const LATE_REDIRECT_MS = 800;

function toBase64Url(base64: string): string {
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  // 32 random bytes as 64 hex characters (RFC 7636 allows 43 to 128).
  const verifier = Array.from(Crypto.getRandomBytes(32), (b) => b.toString(16).padStart(2, "0")).join("");
  const digest = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier, {
    encoding: Crypto.CryptoEncoding.BASE64,
  });
  return { verifier, challenge: toBase64Url(digest) };
}

/** Opens the Google page; resolves with the return URL, or null when it was closed. */
async function openGooglePage(authorizeUrl: string, redirectTo: string): Promise<string | null> {
  let onRedirect: (url: string) => void = () => undefined;
  const redirected = new Promise<string>((resolve) => {
    onRedirect = resolve;
  });
  const subscription = Linking.addEventListener("url", ({ url }) => {
    if (url.startsWith(redirectTo)) onRedirect(url);
  });
  try {
    const result = await WebBrowser.openAuthSessionAsync(authorizeUrl, redirectTo);
    if (result.type === "success") return result.url;
    return await Promise.race([
      redirected,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), LATE_REDIRECT_MS)),
    ]);
  } finally {
    subscription.remove();
  }
}

/** Query and fragment parameters of the return URL (Supabase uses either for errors). */
function readReturnParams(url: string): URLSearchParams {
  const [beforeHash = "", fragment = ""] = url.split("#", 2);
  const params = new URLSearchParams(beforeHash.split("?", 2)[1] ?? "");
  new URLSearchParams(fragment).forEach((value, key) => {
    if (!params.has(key)) params.set(key, value);
  });
  return params;
}

async function exchangeCode(code: string, verifier: string) {
  const response = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=pkce`, {
    method: "POST",
    headers: { apikey: supabasePublishableKey, "Content-Type": "application/json" },
    body: JSON.stringify({ auth_code: code, code_verifier: verifier }),
  });
  const body = (await response.json().catch(() => null)) as {
    access_token?: string;
    refresh_token?: string;
    error_code?: string;
    msg?: string;
  } | null;
  if (!response.ok || !body?.access_token || !body.refresh_token) {
    throw new GoogleSignInError(
      body?.msg ?? `Code exchange failed (${response.status})`,
      body?.error_code ?? null,
    );
  }
  return { access_token: body.access_token, refresh_token: body.refresh_token };
}

/**
 * Signs in with Google and stores the session on the shared client. The caller
 * then runs `markFreshSignIn` and the post-login pipeline, as for a password.
 */
export async function signInWithGoogle(): Promise<GoogleSignInOutcome> {
  const redirectTo = Linking.createURL(GOOGLE_CALLBACK_PATH);
  const { verifier, challenge } = await createPkcePair();
  const query = new URLSearchParams({
    provider: "google",
    redirect_to: redirectTo,
    code_challenge: challenge,
    code_challenge_method: "s256",
    // Phones are shared in families: always let the person pick the account.
    prompt: "select_account",
  });

  const returnUrl = await openGooglePage(
    `${supabaseUrl}/auth/v1/authorize?${query.toString()}`,
    redirectTo,
  );
  if (!returnUrl) return "cancelled";

  const params = readReturnParams(returnUrl);
  const code = params.get("code");
  if (!code) {
    const errorCode = params.get("error_code");
    // Cancel on Google's own page: access_denied without a Supabase error code.
    if (params.get("error") === "access_denied" && !errorCode) return "cancelled";
    throw new GoogleSignInError(params.get("error_description") ?? "No code in the return URL", errorCode);
  }

  const { error } = await supabase.auth.setSession(await exchangeCode(code, verifier));
  if (error) throw error;
  return "signed_in";
}
