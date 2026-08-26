/** Normalize Indian mobile input to E.164 (`+91…`). */
export function toE164Phone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 0) return "";
  if (digits.startsWith("91") && digits.length >= 12) {
    return `+${digits}`;
  }
  if (digits.length === 10) return `+91${digits}`;
  if (raw.trim().startsWith("+")) {
    return `+${digits}`;
  }
  return `+91${digits}`;
}

export function phoneLooksValid(raw: string): boolean {
  const e164 = toE164Phone(raw);
  return /^\+91\d{10}$/.test(e164);
}
