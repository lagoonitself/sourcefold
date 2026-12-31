import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createDesktopBridge } from "../desktop-bridge";
import { defineTool } from "../tools/define";
import { indexFolders } from "../tools/format";
import { createWebApi } from "../web-api";
import { connect, fakeDesktop, fakeWeb } from "./harness";

describe("the library API", () => {
  it("asks the open app on this computer only, with the key from agent.json", async () => {
    const seen: { url: string; auth: string | null }[] = [];
    const api = createWebApi({
      agentFile: () => ({ port: 4321, key: "secret" }),
      fetch: (async (url: string | URL | Request, init?: RequestInit) => {
        seen.push({
          url: String(url),
          auth: new Headers(init?.headers).get("authorization"),
        });
        return Response.json({ data: [] });
      }) as typeof fetch,
    });
    await api.get("/items", { query: { folder: "g" } });
    expect(seen).toEqual([
      { url: "http://127.0.0.1:4321/api/agent/library/items?folder=g", auth: "Bearer secret" },
    ]);
  });

  it("reads agent.json again on every call, so a restarted app is picked up", async () => {
    let key = "old";
    const auth: (string | null)[] = [];
    const api = createWebApi({
      agentFile: () => ({ port: 1, key }),
      fetch: (async (_url: string | URL | Request, init?: RequestInit) => {
        auth.push(new Headers(init?.headers).get("authorization"));
        return Response.json({ data: [] });
      }) as typeof fetch,
    });
    await api.get("/folders");
    key = "new";
    await api.get("/folders");
    expect(auth).toEqual(["Bearer old", "Bearer new"]);
  });

  it.each([
    ["never started", () => null, async () => Response.json({})],
    ["closed", () => ({ port: 1, key: "k" }), async () => Promise.reject(new TypeError("refused"))],
    ["another run", () => ({ port: 1, key: "k" }), async () => new Response("", { status: 401 })],
  ])("says to open the app when it is %s", async (_name, agentFile, fetchImpl) => {
    const api = createWebApi({ agentFile, fetch: fetchImpl as unknown as typeof fetch });
    await expect(api.get("/folders")).rejects.toThrow("Open the Sourcefold desktop app first.");
  });
});

describe("web API answers", () => {
  // QA 2026-11-04 P2-2: `{ data: null }` came back as the envelope object, not null.
  it("unwraps `{ data: null }` to null", async () => {
    const web = fakeWeb({
      "GET /items/*/text-undos": () => ({ json: { data: null } }),
      "GET /folders": () => ({ json: { data: [] } }),
    });
    const api = createWebApi({
      agentFile: () => ({ port: 1, key: "k" }),
      fetch: web.fetch,
    });
    expect(await api.get("/items/s1/text-undos")).toBeNull();
    expect(await api.get("/folders")).toEqual([]);
  });
});

describe("web API errors", () => {
  it("passes the web app's message through and marks the reply as an error", async () => {
    const web = fakeWeb({
      "GET /folders": () => ({
        status: 400,
        json: { error: { message: "That group no longer exists." } },
      }),
    });
    const desktop = fakeDesktop();
    const h = await connect(
      (server, ctx) =>
        defineTool(server, ctx, {
          name: "probe",
          title: "Probe",
          description: "test",
          input: { n: z.number().optional() },
          run: async (_args, { api }) => {
            await api.get("/folders");
            return "unreachable";
          },
        }),
      { web, desktop },
    );
    const result = await h.call("probe");
    expect(result).toEqual({ text: "That group no longer exists.", isError: true });
    // Not marked read-only, so the desktop app is told to reload even after a failure.
    expect(desktop.changed).toHaveBeenCalledTimes(1);
  });
});

describe("desktop bridge", () => {
  it("is null when the app isn't running", async () => {
    expect(await createDesktopBridge({ agentFile: () => null }).status()).toBeNull();
    const refused = createDesktopBridge({
      agentFile: () => ({ port: 1, key: "k" }),
      fetch: (async () => {
        throw new TypeError("fetch failed");
      }) as typeof fetch,
    });
    expect(await refused.status()).toBeNull();
    await expect(refused.show({ group_id: "g" })).rejects.toThrow(
      /Open the Sourcefold desktop app/,
    );
  });

  it("sends the key from agent.json", async () => {
    let auth: string | null = null;
    const bridge = createDesktopBridge({
      agentFile: () => ({ port: 23456, key: "secret" }),
      fetch: (async (_url: string | URL | Request, init?: RequestInit) => {
        auth = new Headers(init?.headers).get("authorization");
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }) as typeof fetch,
    });
    await bridge.show({ source_id: "s" });
    expect(auth).toBe("Bearer secret");
  });
});

describe("indexFolders", () => {
  it("builds paths, projects and descendants", () => {
    const index = indexFolders([
      { id: "p", parent_id: null, name: "Cars", position: 0 },
      { id: "g2", parent_id: "p", name: "Brakes", position: 1 },
      { id: "g1", parent_id: "p", name: "Engines", position: 0 },
      { id: "s", parent_id: "g1", name: "Turbo", position: 0 },
    ]);
    expect(index.children("p").map((f) => f.id)).toEqual(["g1", "g2"]);
    expect(index.pathOf("s")).toBe("Cars › Engines › Turbo");
    expect(index.projectOf("s")?.id).toBe("p");
    expect(index.descendantsOf("g1").map((f) => f.id)).toEqual(["g1", "s"]);
  });
});
