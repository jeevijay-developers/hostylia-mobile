import Constants from "expo-constants";
import { Platform } from "react-native";

const SESSION_ID = "740074";
const CURSOR_INGEST = "/ingest/df69372f-99b3-43e4-a970-cdfd3afd6daa";
/** Writable proxy (scripts/debug-ingest-proxy.cjs) — reachable from device via Metro host. */
const PROXY_PORT = 7633;
const CURSOR_PORT = 7632;

function metroHost(): string | null {
  const hostUri =
    Constants.expoConfig?.hostUri ??
    Constants.expoGoConfig?.debuggerHost ??
    null;
  if (!hostUri) return null;
  const host = String(hostUri).split(":")[0]?.trim();
  if (!host || host === "exp.host") return null;
  return host;
}

function targets(): string[] {
  const urls = new Set<string>();
  const host = metroHost();

  // Prefer writable proxy on Metro LAN IP (physical device / emulator).
  if (host) urls.add(`http://${host}:${PROXY_PORT}${CURSOR_INGEST}`);

  // Emulator loopback aliases + local web.
  urls.add(`http://127.0.0.1:${PROXY_PORT}${CURSOR_INGEST}`);
  urls.add(`http://127.0.0.1:${CURSOR_PORT}${CURSOR_INGEST}`);
  if (Platform.OS === "android") {
    urls.add(`http://10.0.2.2:${PROXY_PORT}${CURSOR_INGEST}`);
    urls.add(`http://10.0.2.2:${CURSOR_PORT}${CURSOR_INGEST}`);
  }

  return [...urls];
}

/** Debug-mode NDJSON ingest. Keep call sites behind #region agent log. */
export function debugSessionLog(payload: {
  hypothesisId: string;
  location: string;
  message: string;
  data?: Record<string, unknown>;
  runId?: string;
}): void {
  if (!__DEV__) return;

  const body = JSON.stringify({
    sessionId: SESSION_ID,
    timestamp: Date.now(),
    runId: payload.runId ?? "post-fix",
    hypothesisId: payload.hypothesisId,
    location: payload.location,
    message: payload.message,
    data: payload.data ?? {},
  });

  console.log(
    `[dbg:740074] ${payload.hypothesisId} ${payload.location} ${payload.message}`,
    payload.data ?? {},
  );

  for (const url of targets()) {
    fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Debug-Session-Id": SESSION_ID,
      },
      body,
    }).catch(() => {});
  }
}
