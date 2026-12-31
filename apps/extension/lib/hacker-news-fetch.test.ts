import { describe, expect, it } from "vitest";
import { hackerNewsRequest } from "./hacker-news-fetch";

const type = "sourcefold:hacker-news-item";
const item = "https://hn.algolia.com/api/v1/items/8863";

describe("hackerNewsRequest", () => {
  it("accepts the address the extractor asks for", () => {
    expect(hackerNewsRequest({ type, url: item })).toBe(item);
  });

  it("refuses every other address and message", () => {
    for (const url of [
      "https://example.com/api/v1/items/1",
      "https://hn.algolia.com/api/v1/search?query=a",
      "https://hn.algolia.com/api/v1/items/1/../../x",
      "http://hn.algolia.com/api/v1/items/1",
      undefined,
    ]) {
      expect(hackerNewsRequest({ type, url })).toBeNull();
    }
    expect(hackerNewsRequest({ type: "other", url: item })).toBeNull();
    expect(hackerNewsRequest(null)).toBeNull();
  });
});
