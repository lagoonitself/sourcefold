import { browser } from "wxt/browser";
import { sourceFetchFromGlobalFetch } from "@sourcefold/core";
import type { CaptureContentResponse } from "../entrypoints/capture.content";
import type { PageKind } from "./page-kind";

export type CaptureResult =
  | CaptureContentResponse
  // A PDF in Zen or Firefox on a site the user hasn't allowed yet.
  | { kind: "needs-access"; origin: string };

const PDF_TITLE = /\.pdf$/i;

function isPdfTab(tab: TabToCapture): boolean {
  return /^https?:/i.test(tab.url) && (tab.kind === "pdf" || PDF_TITLE.test(tab.title.trim()));
}

/**
 * Zen and Firefox keep extensions out of their PDF viewer, so there the popup downloads the file
 * itself. That needs access to the PDF's site, which the user gives once per site.
 */
async function capturePdfTab(url: string): Promise<CaptureResult> {
  const { hostname, protocol } = new URL(url);
  const origin = `${protocol}//${hostname}/*`;
  if (!(await browser.permissions.contains({ origins: [origin] }))) {
    return { kind: "needs-access", origin };
  }
  try {
    const { fetchPdfCapture } = await import("@sourcefold/core/capture");
    const { loadPdfJs } = await import("./pdf");
    const result = await fetchPdfCapture(url, {
      // With the site's cookies, for PDFs that need a login.
      fetch: sourceFetchFromGlobalFetch((input, init) =>
        fetch(input, { ...init, credentials: "include" }),
      ),
      parseHtml: (html) => new DOMParser().parseFromString(html, "text/html"),
      loadPdfJs,
    });
    return { kind: "source", result };
  } catch (err: unknown) {
    const message = err instanceof Error && err.message ? err.message : "Couldn't read this PDF.";
    return { kind: "error", message };
  }
}

export interface TabToCapture {
  tabId: number;
  url: string;
  title: string;
  kind: PageKind | null;
}

export async function capturePage(tab: TabToCapture): Promise<CaptureResult> {
  const { tabId } = tab;
  try {
    await browser.scripting.executeScript({
      target: { tabId },
      files: ["/content-scripts/capture.js"],
    });
  } catch {
    return isPdfTab(tab) ? capturePdfTab(tab.url) : { kind: "unsupported" };
  }

  try {
    const timeoutPromise = new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error("Timeout waiting for content script response")), 60000),
    );

    const response = (await Promise.race([
      browser.tabs.sendMessage(tabId, {
        type: "sourcefold:capture",
      }),
      timeoutPromise,
    ])) as CaptureContentResponse | undefined;

    if (!response || typeof response !== "object" || !("kind" in response)) {
      return { kind: "unsupported" };
    }

    return response;
  } catch {
    return { kind: "unsupported" };
  }
}
