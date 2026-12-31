import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { browser } from "wxt/browser";
import { EXTENSION_ID_HEADER, localServerFetch, localServerHeaders } from "./local-server";
import { apiFetchDesktopHttp } from "./api";
import { invalidateTargetCache } from "./target";

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("Local server identity header", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(() => {
    invalidateTargetCache();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
    invalidateTargetCache();
  });

  it("adds the extension's own runtime id to local-server headers", () => {
    const headers = localServerHeaders({ Accept: "application/json" });
    expect(headers.get(EXTENSION_ID_HEADER)).toBe(browser.runtime.id);
    expect(headers.get("Accept")).toBe("application/json");
  });

  it("sends the header on every local-server request", async () => {
    const seen: { url: string; id: string | null }[] = [];
    globalThis.fetch = vi.fn().mockImplementation(async (url, init) => {
      seen.push({ url: String(url), id: new Headers(init?.headers).get(EXTENSION_ID_HEADER) });
      return jsonResponse([]);
    });

    await localServerFetch("/api/native-host/status");
    await apiFetchDesktopHttp("/api/folders");
    await apiFetchDesktopHttp("/api/folders", { method: "POST", body: "{}" });

    expect(seen).toHaveLength(3);
    for (const call of seen) {
      expect(call.url.startsWith("http://127.0.0.1:23456/")).toBe(true);
      expect(call.id).toBe(browser.runtime.id);
    }
  });
});
