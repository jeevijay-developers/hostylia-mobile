/**
 * The private cache folder of the last shared receipt / invoice PDF. On its
 * own so that sign-out (src/features/auth/private-files.ts) can clear it
 * without loading the PDF renderer.
 */
import { Directory, Paths } from "expo-file-system";

export function feePdfDir(): Directory {
  return new Directory(Paths.cache, "fee-documents");
}

/** Deletes the last shared PDF. Never throws. */
export function clearFeeDocumentFiles(): void {
  try {
    const dir = feePdfDir();
    if (dir.exists) dir.delete();
  } catch {
    // best effort: the OS may also purge the cache
  }
}
