/**
 * The click-wrap boarding agreement (web `AgreementViewer.tsx`, contract §B4).
 *
 * The student accepts THIS exact English text; `document_hash` is its FNV-1a
 * fingerprint and must equal web's `fnv1a(AGREEMENT_TEXT)`, so the text is
 * built from explicit "\n" joins (independent of this file's line endings)
 * and is never translated. The UI may add a translated note, never a
 * translated copy of the clauses.
 */
import { fnv1a } from "@/lib/sha256";

export const AGREEMENT_TEXT = [
  "HOSTYLIA STANDARD BOARDING AGREEMENT (v1)",
  "",
  "By clicking Accept, you agree to abide by the hostel's code of conduct,",
  "rent schedule, notice period, security deposit terms, and grievance",
  "procedures as published by the property. This is a click-wrap acceptance",
  "recorded with your IP address and timestamp as legal evidence.",
].join("\n");

/** FNV-1a hex of {@link AGREEMENT_TEXT}, sent as `document_hash`. */
export const AGREEMENT_DOCUMENT_HASH = fnv1a(AGREEMENT_TEXT);

/** Agreement statuses a student may still sign (contract §B4, `agreements_status_check`). */
export const SIGNABLE_AGREEMENT_STATUSES: readonly string[] = ["DRAFT", "SENT", "VIEWED"];

/** Web's student portal, where signing finishes while B4 is not deployed (contract §5.2). */
export const WEB_AGREEMENT_PATH = "/student/home";
