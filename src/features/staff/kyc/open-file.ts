/**
 * Opens a signed KYC PDF (or other non-image file) outside the app's image
 * viewer (web "Open in new tab").
 *
 * - iOS: the in-app browser (SFSafariViewController) renders the PDF inline.
 * - Android: a Custom Tab would DOWNLOAD the PDF into the public Downloads
 *   folder, leaving an identity document behind. Instead the file is copied
 *   into a private cache folder and handed to the share sheet ("Open with"
 *   a PDF viewer). The copy is replaced on the next open and removed on any
 *   sign-out (explicit or a revoked / expired session) and on a workspace
 *   switch (`clearKycViewFiles` via src/features/auth/private-files.ts).
 */
import { Directory, File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as WebBrowser from "expo-web-browser";
import { Platform } from "react-native";

import { KycDecisionError, type SignedKycDocument } from "./queries";

const DIR_NAME = "kyc-view";

function viewDir(): Directory {
  return new Directory(Paths.cache, DIR_NAME);
}

/** Deletes the last opened KYC file. Never throws (called from sign-out). */
export function clearKycViewFiles(): void {
  try {
    const dir = viewDir();
    if (dir.exists) dir.delete();
  } catch {
    // best effort: the OS may also purge the cache
  }
}

const EXT_BY_MIME: Readonly<Record<string, string>> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function safeName(doc: SignedKycDocument): string {
  const base = (doc.fileName ?? "document")
    .replace(/\.[A-Za-z0-9]{1,5}$/, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .slice(0, 60);
  const ext = EXT_BY_MIME[doc.mimeType] ?? (doc.kind === "pdf" ? "pdf" : doc.kind === "image" ? "jpg" : "bin");
  return `${base || "document"}.${ext}`;
}

export async function openKycFile(doc: SignedKycDocument, dialogTitle: string): Promise<void> {
  if (Platform.OS === "ios") {
    await WebBrowser.openBrowserAsync(doc.url, {
      presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
    });
    return;
  }
  if (!(await Sharing.isAvailableAsync())) throw new KycDecisionError("staffKyc.viewer.openFailed");
  clearKycViewFiles();
  const dir = viewDir();
  let file: File;
  try {
    dir.create({ intermediates: true, idempotent: true });
    file = await File.downloadFileAsync(doc.url, new File(dir, safeName(doc)), { idempotent: true });
  } catch {
    clearKycViewFiles();
    throw new KycDecisionError("staffKyc.viewer.openFailed");
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: doc.mimeType || (doc.kind === "pdf" ? "application/pdf" : "application/octet-stream"),
    UTI: doc.kind === "pdf" ? "com.adobe.pdf" : undefined,
    dialogTitle,
  });
}
