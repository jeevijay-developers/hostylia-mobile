/**
 * Maps auth failures to i18n keys. Never shows raw GoTrue / Edge Function
 * internals beyond the contract's safe messages.
 */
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

export function passwordSignInErrorKey(message: string): string {
  if (/invalid login credentials/i.test(message)) return "auth.errors.invalidCredentials";
  if (/email not confirmed/i.test(message)) return "auth.errors.emailNotConfirmed";
  if (/too many|rate limit/i.test(message)) return "auth.errors.rateLimited";
  return "auth.errors.signInFailed";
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
