import { ONE_REQUEST_PER_CONNECTION, readAgentFile, type AgentFile } from "./config";
import { DesktopClosedError } from "./desktop-bridge";

// The library, through the open desktop app (`/api/agent/library/*` on its loopback server, see
// apps/desktop/src-tauri/src/agent_library.rs). Every route answers `{ data }` or
// `{ error: { message, code? } }`; this unwraps the first and throws the second as an `ApiError`
// whose message is the app's own (it is written for people, so tools pass it on).

export class ApiError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

/** One sentence for a bad id, whether the id is malformed or simply missing. */
export function normalizeApiMessage(message: string): string {
  const invalid = /^Invalid ([a-z ]+) ID(?: format)?\.?$/i.exec(message.trim());
  if (invalid?.[1]) {
    const noun = invalid[1].toLowerCase();
    return `${noun.charAt(0).toUpperCase()}${noun.slice(1)} not found.`;
  }
  if (/ not found$/i.test(message.trim())) return `${message.trim()}.`;
  return message;
}

export interface RequestOptions {
  query?: Record<string, string | number | boolean | null | undefined>;
  body?: unknown;
  /** Default 60 s. */
  timeoutMs?: number;
}

export interface WebApi {
  get<T>(path: string, options?: RequestOptions): Promise<T>;
  post<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  put<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  patch<T>(path: string, body?: unknown, options?: RequestOptions): Promise<T>;
  delete<T>(path: string, options?: RequestOptions): Promise<T>;
  /** For routes that answer with plain text (`GET /items/[id]/content`). */
  text(path: string, options?: RequestOptions): Promise<string>;
}

export interface WebApiDeps {
  agentFile?: () => AgentFile | null;
  fetch?: typeof fetch;
}

const DEFAULT_TIMEOUT_MS = 60_000;

export function createWebApi(deps: WebApiDeps = {}): WebApi {
  const agentFile = deps.agentFile ?? readAgentFile;
  const fetchImpl = deps.fetch ?? fetch;

  async function send(method: string, path: string, options: RequestOptions = {}) {
    // Read on every call, so a restarted app is picked up at once.
    const file = agentFile();
    if (!file?.key || !file.port) throw new DesktopClosedError();

    const url = new URL(
      `http://127.0.0.1:${file.port}/api/agent/library${path.startsWith("/") ? path : `/${path}`}`,
    );
    for (const [key, value] of Object.entries(options.query ?? {})) {
      if (value !== null && value !== undefined) url.searchParams.set(key, String(value));
    }

    const headers: Record<string, string> = {
      ...ONE_REQUEST_PER_CONNECTION,
      Authorization: `Bearer ${file.key}`,
    };
    let body: string | undefined;
    if (options.body !== undefined) {
      headers["Content-Type"] = "application/json";
      body = JSON.stringify(options.body);
    }

    let res: Response;
    try {
      res = await fetchImpl(url, {
        method,
        headers,
        body,
        signal: AbortSignal.timeout(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      });
    } catch (err) {
      if (err instanceof Error && err.name === "TimeoutError") {
        throw new ApiError(0, "The Sourcefold desktop app took too long to answer.");
      }
      throw new DesktopClosedError();
    }
    // Another program, or an app that restarted since: its key doesn't match agent.json.
    if (res.status === 401 || res.status === 403) throw new DesktopClosedError();
    return res;
  }

  async function json<T>(method: string, path: string, options?: RequestOptions): Promise<T> {
    const res = await send(method, path, options);
    const payload = (await res.json().catch(() => null)) as {
      data?: T;
      error?: { message?: string; code?: string } | string;
    } | null;

    if (!res.ok) throw errorFrom(res.status, payload?.error);
    // `{ data: null }` means "nothing" (no undo entry left, say), not the envelope itself
    // (QA 2026-11-04 P2-2: the envelope read as an undo entry that "changed since").
    if (payload && typeof payload === "object" && "data" in payload) return payload.data as T;
    return payload as T;
  }

  return {
    get: (path, options) => json("GET", path, options),
    post: (path, body, options) => json("POST", path, { ...options, body }),
    put: (path, body, options) => json("PUT", path, { ...options, body }),
    patch: (path, body, options) => json("PATCH", path, { ...options, body }),
    delete: (path, options) => json("DELETE", path, options),
    text: async (path, options) => {
      const res = await send("GET", path, options);
      if (res.ok) return await res.text();
      const payload = (await res.json().catch(() => null)) as { error?: unknown } | null;
      throw errorFrom(res.status, payload?.error);
    },
  };
}

function errorFrom(status: number, error: unknown): ApiError {
  if (typeof error === "string" && error) return new ApiError(status, error);
  if (error && typeof error === "object") {
    const { message, code } = error as { message?: unknown; code?: unknown };
    if (typeof message === "string" && message) {
      return new ApiError(
        status,
        normalizeApiMessage(message),
        typeof code === "string" ? code : null,
      );
    }
  }
  return new ApiError(status, `Sourcefold answered with an error (${status}).`);
}
