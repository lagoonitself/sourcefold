import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { onRefresh, refreshAffects, requestRefresh, REFRESH_EVENT } from "../refresh";

describe("scoped refreshes", () => {
  beforeEach(() => {
    vi.stubGlobal("window", new EventTarget());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("a plain refresh concerns every view", () => {
    expect(refreshAffects(new Event(REFRESH_EVENT), ["items"])).toBe(true);
    expect(refreshAffects(new CustomEvent(REFRESH_EVENT, { detail: {} }), ["items"])).toBe(true);
  });

  it("a refresh naming tables concerns only the views showing them", () => {
    const event = new CustomEvent(REFRESH_EVENT, { detail: { tables: ["highlights"] } });
    expect(refreshAffects(event, ["highlights", "items"])).toBe(true);
    expect(refreshAffects(event, ["items", "item_tldrs"])).toBe(false);
  });

  it("listeners run only for their tables", () => {
    const items = vi.fn();
    const shelf = vi.fn();
    const offItems = onRefresh(["items"], items);
    onRefresh(["shelf_links"], shelf);

    requestRefresh(["items"]);
    expect(items).toHaveBeenCalledTimes(1);
    expect(shelf).not.toHaveBeenCalled();

    requestRefresh();
    expect(items).toHaveBeenCalledTimes(2);
    expect(shelf).toHaveBeenCalledTimes(1);

    offItems();
    requestRefresh(["items"]);
    expect(items).toHaveBeenCalledTimes(2);
  });
});
