import { GatePassWriteError } from "./queries";

/** Translated message for a failed gate-pass write. */
export function gatePassErrorMessage(error: unknown, t: (key: string) => string): string {
  if (error instanceof GatePassWriteError) return t(`gatePass.errors.${error.code}`);
  if (error instanceof Error && error.message) return error.message;
  return t("common.errorGeneric");
}
