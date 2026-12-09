/**
 * One gate scan = one intent (contract §0.5): the idempotency key is created
 * when a new (pass, token, direction) — or, for GPM1 manual entry, (pass
 * number, code, direction) — is submitted and reused while the same
 * intent is retried after a transport failure (network, rate limit, unknown).
 * Any answer from the server ends the intent, so the next scan of the same QR
 * (e.g. coming back IN later) is a new intent with a new key. A re-sent intent
 * is flagged `isRetry` so the direct fallback can recognise its own event.
 */
import { randomUUID } from "expo-crypto";
import { useCallback, useRef } from "react";

import { isRetryableScan, type ScanFailureCode } from "./model";
import { gateScanErrorCode, useScanGatePass, type ScanOutcome } from "./mutations";

export type ScanAttempt =
  | { kind: "ok"; outcome: ScanOutcome }
  | { kind: "error"; code: ScanFailureCode; payload: ScanPayload | null };

/** A camera / pasted QR (pass id + token) or a GPM1 manual entry (pass number + code). */
export type ScanPayload =
  | { passId: string; token: string; direction: "IN" | "OUT" }
  | { passNumber: string; code: string; direction: "IN" | "OUT" };

export function useScanRunner(propertyId: string | null) {
  const scan = useScanGatePass(propertyId);
  const intent = useRef<{ fingerprint: string; key: string } | null>(null);
  const { mutateAsync } = scan;

  const run = useCallback(
    async (payload: ScanPayload): Promise<ScanAttempt> => {
      const fingerprint =
        "passId" in payload
          ? `${payload.passId}|${payload.token}|${payload.direction}`
          : `code|${payload.passNumber}|${payload.code}|${payload.direction}`;
      // A kept intent with the same fingerprint is a retry after a transport failure.
      const isRetry = intent.current?.fingerprint === fingerprint;
      if (!intent.current || !isRetry) {
        intent.current = { fingerprint, key: randomUUID() };
      }
      try {
        const outcome = await mutateAsync({ ...payload, idempotencyKey: intent.current.key, isRetry });
        intent.current = null;
        return { kind: "ok", outcome };
      } catch (e) {
        const code = gateScanErrorCode(e);
        if (!isRetryableScan(code)) intent.current = null;
        return { kind: "error", code, payload };
      }
    },
    [mutateAsync],
  );

  return { run, isPending: scan.isPending };
}
