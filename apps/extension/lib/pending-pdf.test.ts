import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearPendingPdf, getPendingPdf, setPendingPdf } from "./pending-pdf";

const store: Record<string, unknown> = {};
vi.mock("wxt/browser", () => ({
  browser: {
    storage: {
      session: {
        set: async (values: Record<string, unknown>) => void Object.assign(store, values),
        get: async (key: string) => ({ [key]: store[key] }),
        remove: async (key: string) => void delete store[key],
      },
    },
  },
}));

describe("pending PDF save", () => {
  beforeEach(async () => {
    await clearPendingPdf();
  });

  it("remembers the page and group until it is cleared", async () => {
    await setPendingPdf("https://example.com/a.pdf", "g1");
    expect(await getPendingPdf()).toMatchObject({
      url: "https://example.com/a.pdf",
      groupId: "g1",
    });
    await clearPendingPdf();
    expect(await getPendingPdf()).toBeNull();
  });

  it("forgets a save from more than two minutes ago", async () => {
    await setPendingPdf("https://example.com/a.pdf", "g1");
    expect(await getPendingPdf(Date.now() + 119_000)).not.toBeNull();
    expect(await getPendingPdf(Date.now() + 121_000)).toBeNull();
  });
});
