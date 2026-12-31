import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { browser } from "wxt/browser";
import { ApiError, createFolder, listFolders, unwrapResponse } from "./api";
import { invalidateTargetCache } from "./target";

describe("Response Unwrapper", () => {
  it("unwraps { data: [...] }", () => {
    const raw = { data: [{ id: "f1", name: "Folder 1" }] };
    expect(unwrapResponse(raw)).toEqual([{ id: "f1", name: "Folder 1" }]);
  });

  it("unwraps bare arrays", () => {
    const raw = [{ id: "f1", name: "Folder 1" }];
    expect(unwrapResponse(raw)).toEqual([{ id: "f1", name: "Folder 1" }]);
  });

  it("unwraps { data: { ... } }", () => {
    const raw = { data: { id: "item1", title: "Article" } };
    expect(unwrapResponse(raw)).toEqual({ id: "item1", title: "Article" });
  });

  it("unwraps bare objects", () => {
    const raw = { id: "item1", title: "Article" };
    expect(unwrapResponse(raw)).toEqual({ id: "item1", title: "Article" });
  });
});

describe("reaching the app", () => {
  const originalFetch = globalThis.fetch;

  beforeEach(invalidateTargetCache);

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
    invalidateTargetCache();
  });

  it("asks the open app over loopback only", async () => {
    const urls: string[] = [];
    globalThis.fetch = vi.fn().mockImplementation(async (url) => {
      urls.push(String(url));
      return Response.json([{ id: "f1", name: "Cars" }]);
    });
    expect(await listFolders()).toEqual([{ id: "f1", name: "Cars" }]);
    expect(urls).toEqual([
      "http://127.0.0.1:23456/api/health",
      "http://127.0.0.1:23456/api/folders",
    ]);
  });

  it("uses native messaging while the app is closed and keeps the app's error details", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError("refused"));
    const seen: any[] = [];
    vi.spyOn(browser.runtime, "sendNativeMessage").mockImplementation((async (
      _host: string,
      message: any,
    ) => {
      seen.push(message);
      if (message.type === "ping") return { status: "ok", app: "sourcefold" };
      if (message.type === "list_folders") return { data: [{ id: "f1", name: "Cars" }] };
      return {
        error: {
          message: "Already saved",
          code: "duplicate",
          folder_name: "Cars",
          folder_id: "f1",
        },
      };
    }) as never);

    expect(await listFolders()).toEqual([{ id: "f1", name: "Cars" }]);
    const err = await createFolder({ name: "New" }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 409,
      code: "duplicate",
      folderName: "Cars",
      folderId: "f1",
    });
    expect(seen.map((m) => m.type)).toEqual(["ping", "list_folders", "create_folder"]);
  });

  it("explains when the app can't be found", async () => {
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError("refused"));
    await expect(listFolders()).rejects.toThrow(/Can't reach the Sourcefold app/);
  });
});
