import { browser } from "wxt/browser";
import type { SourceFetch, SourceFetchResponse } from "@sourcefold/core";

// Hacker News pages only allow requests to their own server, and Firefox and Zen hold content
// scripts to that rule. The background script isn't on the page, so it asks for the item instead.

const MESSAGE_TYPE = "sourcefold:hacker-news-item";
const ITEM_URL = /^https:\/\/hn\.algolia\.com\/api\/v1\/items\/\d+$/;

/** Used by the content script in place of the page's own `fetch`. */
export const fetchThroughBackground: SourceFetch = async ({ url }) => {
  const response: SourceFetchResponse | null = await browser.runtime.sendMessage({
    type: MESSAGE_TYPE,
    url,
  });
  if (!response) throw new Error("The background script couldn't fetch the item.");
  return response;
};

/** The item address a message asks for, or null: nothing else may be fetched this way. */
export function hackerNewsRequest(message: unknown): string | null {
  if (typeof message !== "object" || message === null) return null;
  const { type, url } = message as { type?: unknown; url?: unknown };
  return type === MESSAGE_TYPE && typeof url === "string" && ITEM_URL.test(url) ? url : null;
}
