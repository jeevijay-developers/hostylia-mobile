/** Path of the Google sign-in return link: `hostylia://auth/callback`. */
export const GOOGLE_CALLBACK_PATH = "auth/callback";

/** True for the return link in a build (`hostylia://…`) and in Expo Go (`exp://…/--/…`). */
export function isGoogleCallbackUrl(url: string): boolean {
  const path = url.split(/[?#]/, 1)[0] ?? "";
  return path.endsWith(`/${GOOGLE_CALLBACK_PATH}`);
}
