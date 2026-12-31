import { sendNativeMessage } from "./native-messaging";
import { DEFAULT_DESKTOP_HTTP, localServerFetch } from "./local-server";

export { DEFAULT_DESKTOP_HTTP };
export const TARGET_CACHE_TTL_MS = 30_000;
export const APP_NOT_FOUND_LABEL =
  "Can't reach the Sourcefold app on this computer. Open it once, then try again.";

/** Where saves go: always the Sourcefold app on this computer. */
export type ResolvedTarget =
  | {
      type: "desktop";
      displayLabel: string;
      /**
       * `http`: the open app's local server. `native`: the app started by the browser for each
       * message, which also works while its window is closed.
       */
      transport: "native" | "http";
    }
  | { type: "missing"; displayLabel: string };

let cachedTarget: { target: ResolvedTarget; timestamp: number } | null = null;

export function getCachedTarget(): ResolvedTarget | null {
  if (cachedTarget && Date.now() - cachedTarget.timestamp < TARGET_CACHE_TTL_MS) {
    return cachedTarget.target;
  }
  return null;
}

export function invalidateTargetCache(): void {
  cachedTarget = null;
}

export interface TargetDeps {
  pingNative?: () => Promise<boolean>;
  pingHttp?: () => Promise<boolean>;
  /** Firefox and Zen: every profile gets its own random address, which the local server refuses. */
  nativeOnly?: boolean;
}

const PING_TIMEOUT_MS = 3000;

async function pingNative(): Promise<boolean> {
  try {
    const res = await sendNativeMessage<{ status?: string; app?: string }>(
      { type: "ping" },
      PING_TIMEOUT_MS,
    );
    return Boolean(res && (res.status === "ok" || res.app === "sourcefold"));
  } catch {
    return false;
  }
}

async function pingHttp(): Promise<boolean> {
  try {
    const res = await localServerFetch("/api/health", {
      method: "GET",
      signal: AbortSignal.timeout(PING_TIMEOUT_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
}

/** Finds the app: its local server when it is open (faster), else native messaging. */
export async function resolveTarget(
  options: { forceRefresh?: boolean; deps?: TargetDeps } = {},
): Promise<ResolvedTarget> {
  if (!options.forceRefresh) {
    const cached = getCachedTarget();
    if (cached) return cached;
  }
  const deps = options.deps ?? {};
  const nativeOnly = deps.nativeOnly ?? Boolean(import.meta.env?.FIREFOX);
  const http = nativeOnly ? false : await (deps.pingHttp ?? pingHttp)();
  const native = http ? false : await (deps.pingNative ?? pingNative)();
  if (!http && !native) {
    // Not cached: the app may be opened a moment later.
    return { type: "missing", displayLabel: APP_NOT_FOUND_LABEL };
  }
  const target: ResolvedTarget = {
    type: "desktop",
    displayLabel: "Saving to Sourcefold on this computer",
    transport: http ? "http" : "native",
  };
  cachedTarget = { target, timestamp: Date.now() };
  return target;
}
