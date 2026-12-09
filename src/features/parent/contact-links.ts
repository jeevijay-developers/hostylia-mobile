/**
 * Contact deep links for the parent Emergency contact sheet (pure, no React):
 * phone call, SMS, WhatsApp and email, opened with `Linking.openURL`.
 *
 * Numbers come from the hostel (`properties.phone`, roster `property_staff.phone`
 * via B15). They are stored in mixed formats ("+91 98…", "098…", "98…"), so
 * every link normalises them first. Nothing here reads or stores data.
 */

/** Digits with an optional leading "+", for `tel:` / `sms:`. Null when nothing dialable is left. */
export function dialable(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 3) return null;
  return trimmed.startsWith("+") ? `+${digits}` : digits;
}

/**
 * WhatsApp wants the full international number without "+" or a trunk 0.
 * Indian numbers are often stored as 10 digits or with a leading 0: both get
 * the 91 country code. Short numbers (extensions, 112) and Indian landlines
 * return null, so no WhatsApp action is offered for them.
 */
export function whatsappNumber(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (!trimmed.startsWith("+")) {
    if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
    if (digits.length === 10) digits = `91${digits}`;
  }
  if (digits.length < 11 || digits.length > 15) return null;
  // Indian numbers: only mobiles (6–9…) have WhatsApp; a landline gets Call / SMS only.
  if (digits.length === 12 && digits.startsWith("91") && !/^[6-9]/.test(digits.slice(2))) return null;
  return digits;
}

export function telUrl(phone: string | null | undefined): string | null {
  const n = dialable(phone);
  return n ? `tel:${n}` : null;
}

/**
 * `sms:` with a pre-filled body, only for a full mobile number (an SMS to a
 * landline or a short code would silently go nowhere). iOS separates the
 * body with "&", Android with "?".
 */
export function smsUrl(phone: string | null | undefined, body: string, os: "ios" | "android" | string): string | null {
  const n = dialable(phone);
  if (!n || !whatsappNumber(phone)) return null;
  const separator = os === "ios" ? "&" : "?";
  return body ? `sms:${n}${separator}body=${encodeURIComponent(body)}` : `sms:${n}`;
}

export function whatsappUrl(phone: string | null | undefined, text: string): string | null {
  const n = whatsappNumber(phone);
  if (!n) return null;
  return text ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : `https://wa.me/${n}`;
}

export function mailUrl(email: string | null | undefined, subject: string): string | null {
  const address = email?.trim();
  if (!address || !address.includes("@")) return null;
  return subject ? `mailto:${address}?subject=${encodeURIComponent(subject)}` : `mailto:${address}`;
}
