import { isGoogleCallbackUrl } from "@/features/auth/google-callback";

/**
 * The Google sign-in return link is not a screen: `signInWithGoogle` is waiting
 * for it. Without this, Android would also open +not-found on top of the login
 * screen. If the system closed the app during sign-in, the link starts it: open
 * the app normally and let the person tap the button again.
 */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  if (!isGoogleCallbackUrl(path)) return path;
  return initial ? "/" : null;
}
