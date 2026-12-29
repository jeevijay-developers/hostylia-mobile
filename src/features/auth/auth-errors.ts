/**
 * Maps auth failures to i18n keys. Never shows raw GoTrue / Edge Function
 * internals beyond the contract's safe messages.
 */
import { isAuthError, isAuthRetryableFetchError } from "@supabase/supabase-js";

import { GoogleSignInError } from "@/features/auth/google-sign-in";
import { EdgeFunctionError } from "@/lib/db.pending";
import { isNetworkError, userErrorKey } from "@/lib/errors";
import { captureError } from "@/lib/sentry";

/** B6 envelope codes (V2-BACKEND-CONTRACT §B6) and the hook's rate-limit text. */
export function otpSendErrorKey(error: unknown): string {
  if (error instanceof EdgeFunctionError) {
    switch (error.code) {
      case "RATE_LIMITED":
        return "auth.errors.rateLimited";
      case "PHONE_REGISTERED_OTHER_FORMAT":
        return "auth.errors.phoneRegisteredOtherFormat";
      case "VALIDATION_FAILED":
        return "auth.phoneRequired";
      default:
        return "auth.errors.otpSendFailed";
    }
  }
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  // Contract §B6: the send-sms-hook rate limit surfaces on signInWithOtp as "Too many …".
  if (/too many/i.test(message) || /rate limit/i.test(message)) return "auth.errors.rateLimited";
  return "auth.errors.otpSendFailed";
}

export function otpVerifyErrorKey(message: string): string {
  if (/expired|invalid/i.test(message)) return "auth.errors.otpInvalid";
  if (/too many|rate limit/i.test(message)) return "auth.errors.rateLimited";
  return "auth.errors.otpVerifyFailed";
}

/**
 * GoTrue's machine-readable `error_code` comes first (stable across versions),
 * then the message text as a fallback for older servers. `user_banned` is a
 * deactivated account: GoTrue returns it only AFTER the password matched, so
 * it must never read as "Incorrect email or password" (QA issue 02). A fetch
 * failure (status 0 / AuthRetryableFetchError) is a connectivity problem, not
 * a rejected credential.
 */
export function passwordSignInErrorKey(error: unknown): string {
  if (isAuthRetryableFetchError(error) || isNetworkError(error)) return "common.offline";
  const code = isAuthError(error) ? (error.code ?? "") : "";
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (code === "invalid_credentials" || /invalid login credentials/i.test(message)) {
    return "auth.errors.invalidCredentials";
  }
  if (code === "email_not_confirmed" || /email not confirmed/i.test(message)) {
    return "auth.errors.emailNotConfirmed";
  }
  if (code === "user_banned" || /user is banned/i.test(message)) return "auth.errors.accountDisabled";
  if (code.startsWith("over_") || /too many|rate limit/i.test(message)) return "auth.errors.rateLimited";
  return "auth.errors.signInFailed";
}

/** Google sign-in failure (a cancelled attempt is not an error and never gets here). */
export function googleSignInErrorKey(error: unknown): string {
  if (isAuthRetryableFetchError(error) || isNetworkError(error)) return "common.offline";
  const code = error instanceof GoogleSignInError || isAuthError(error) ? (error.code ?? "") : "";
  if (code === "user_banned") return "auth.errors.accountDisabled";
  if (code.startsWith("over_")) return "auth.errors.rateLimited";
  return "auth.errors.googleFailed";
}

/**
 * Password-reset request outcome. GoTrue answers 200 for an unknown email (no
 * account enumeration), so ANY error here is a real failure: rate limit, the
 * 60 s per-address resend window, SMTP / email-provider failure (500 "Error
 * sending recovery email"), or no connectivity. None of them may show the
 * "we've sent a link" notice (QA issue 01).
 */
export function resetPasswordErrorKey(error: unknown): string {
  if (isAuthRetryableFetchError(error) || isNetworkError(error)) return "common.offline";
  const code = isAuthError(error) ? (error.code ?? "") : "";
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (code.startsWith("over_") || /too many|rate limit|only request this after/i.test(message)) {
    return "auth.errors.resetRateLimited";
  }
  return "auth.errors.resetSendFailed";
}

/**
 * A failure after the credentials were accepted (the post-login pipeline:
 * linking, invites, workspaces, permissions) or a thrown sign-in call. The raw
 * message (PostgREST / JWT / network) goes to Sentry, never onto the screen.
 */
export function postLoginErrorKey(error: unknown): string {
  return userErrorKey(error, "auth.errors.workspaceLoadFailed");
}

/** Sends an unexpected sign-in failure to Sentry (connectivity blips are not reported). */
export function reportAuthError(error: unknown, where: string): void {
  if (!isNetworkError(error)) captureError(error, { where });
}
