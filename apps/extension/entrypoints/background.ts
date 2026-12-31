import { browser } from "wxt/browser";
import { detectSource, sourceFetchFromGlobalFetch } from "@sourcefold/core";
import { saveGrokipedia, ApiError } from "../lib/api";
import { getLastFolderId, clearLastFolderId } from "../lib/last-folder";
import { hackerNewsRequest } from "../lib/hacker-news-fetch";
import { getPendingPdf } from "../lib/pending-pdf";
import { resolveTarget } from "../lib/target";
import { findShelfLink, refreshShelfIndex, SHELF_INDEX_KEY } from "../lib/shelf";

// The browser picks black or white badge text to suit each color.
const SUCCESS_COLOR = "#FFFFFF";
const ERROR_COLOR = "#C2362B";
const SHELF_COLOR = "#FFFFFF";
const BADGE_CLEAR_ALARM = "sourcefold-clear-badge";

interface Badge {
  text: string;
  color: string;
}

/** The badge the existing code last put on the toolbar icon for every tab, or null. */
let shownBadge: Badge | null = null;

// Tabs whose tab-specific badge we have written. Each one mirrors the badge above (or the shelf
// note dot on the active tab), so the existing badge wins on every tab.
const badgedTabs = new Set<number>();
const SHELF_NOTE_BADGE: Badge = { text: "•", color: SHELF_COLOR };

async function showSuccessBadge(ms = 3000) {
  await browser.action.setBadgeBackgroundColor({ color: SUCCESS_COLOR });
  await browser.action.setBadgeText({ text: "✓" });
  await browser.action.setTitle({ title: "Sourcefold" });
  await browser.alarms.create(BADGE_CLEAR_ALARM, { when: Date.now() + ms });
  shownBadge = { text: "✓", color: SUCCESS_COLOR };
  void applyShelfBadges();
}

async function showErrorBadge(title: string) {
  await browser.action.setBadgeBackgroundColor({ color: ERROR_COLOR });
  await browser.action.setBadgeText({ text: "!" });
  await browser.action.setTitle({ title });
  await browser.alarms.create(BADGE_CLEAR_ALARM, { when: Date.now() + 8000 });
  shownBadge = { text: "!", color: ERROR_COLOR };
  void applyShelfBadges();
}

async function paintTab(tabId: number, badge: Badge | null) {
  badgedTabs.add(tabId);
  await browser.action.setBadgeBackgroundColor({ tabId, color: badge?.color ?? SUCCESS_COLOR });
  await browser.action.setBadgeText({ tabId, text: badge?.text ?? "" });
}

/**
 * Shows the shelf note dot on the active tab: a dot when its page is on the shelf with a note.
 * Reads the cache only. If an existing badge is showing, every tab we have written shows that
 * badge instead, so the shelf never hides it.
 */
async function applyShelfBadges(tabId?: number, url?: string): Promise<void> {
  if (shownBadge) {
    for (const id of [...badgedTabs]) {
      await paintTab(id, shownBadge).catch(() => badgedTabs.delete(id));
    }
    return;
  }

  if (tabId === undefined) {
    const [active] = await browser.tabs.query({ active: true, lastFocusedWindow: true });
    tabId = active?.id;
    url = active?.url;
  } else if (url === undefined) {
    url = (await browser.tabs.get(tabId).catch(() => undefined))?.url;
  }
  if (tabId === undefined) return;

  const link = url ? await findShelfLink(url).catch(() => undefined) : undefined;
  const hasNote = Boolean(link?.note.trim());

  for (const id of [...badgedTabs]) {
    if (id !== tabId) await paintTab(id, null).catch(() => badgedTabs.delete(id));
  }
  await paintTab(tabId, hasNote ? SHELF_NOTE_BADGE : null).catch(() => badgedTabs.delete(tabId));
}

export default defineBackground(() => {
  browser.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (SHELF_INDEX_KEY in changes) void applyShelfBadges();
  });

  browser.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name !== BADGE_CLEAR_ALARM) return;
    shownBadge = null;
    await browser.action.setBadgeText({ text: "" });
    await browser.action.setTitle({ title: "Sourcefold" });
    void applyShelfBadges();
  });

  // The shelf badge: looked up from the cache on every tab change. The app is only asked by
  // refreshShelfIndex, which runs at most every five minutes.
  browser.tabs.onActivated.addListener(({ tabId }) => {
    void applyShelfBadges(tabId);
    void refreshShelfIndex().catch(() => {});
  });
  browser.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
    if (changeInfo.url && tab.active) void applyShelfBadges(tabId, changeInfo.url);
  });
  browser.tabs.onRemoved.addListener((tabId) => {
    badgedTabs.delete(tabId);
  });

  browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const url = hackerNewsRequest(message);
    if (!url) return;
    sourceFetchFromGlobalFetch()({ url }).then(sendResponse, () => sendResponse(null));
    return true;
  });

  // The user allowed a PDF's site and that closed the popup: open it again to finish the save. A
  // popup that stayed open has cleared the pending save by then.
  browser.permissions.onAdded.addListener(async () => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    if (await getPendingPdf()) await browser.action.openPopup().catch(() => {});
  });

  browser.runtime.onStartup.addListener(() => {
    void applyShelfBadges();
    void refreshShelfIndex().catch(() => {});
  });

  browser.runtime.onInstalled.addListener(async () => {
    await browser.contextMenus.removeAll();
    browser.contextMenus.create({
      id: "save-link",
      title: "Save link to Sourcefold",
      contexts: ["link"],
    });
  });

  browser.contextMenus.onClicked.addListener(async (info) => {
    if (info.menuItemId === "save-link" && info.linkUrl) {
      const source = detectSource(info.linkUrl);

      if (source === "grokipedia") {
        const lastFolderId = await getLastFolderId();
        if (!lastFolderId) {
          await showErrorBadge("Choose a group in the popup first");
          return;
        }

        const target = await resolveTarget();
        if (target.type === "missing") {
          await showErrorBadge(target.displayLabel);
          return;
        }

        try {
          await saveGrokipedia(info.linkUrl, lastFolderId);
          await showSuccessBadge();
        } catch (err: unknown) {
          const isFolderMissing =
            err instanceof ApiError &&
            (err.code === "invalid_folder" ||
              err.status === 404 ||
              (err.status === 400 && err.message.toLowerCase().includes("group")));

          if (isFolderMissing) {
            await clearLastFolderId();
            await showErrorBadge("Choose a group in the popup first");
            return;
          }

          const message =
            err instanceof ApiError
              ? err.message
              : err instanceof Error
                ? err.message
                : "Failed to save link.";
          await showErrorBadge(message);
        }
      } else {
        await showErrorBadge("Open the page first, then save it from the popup.");
      }
    }
  });

  void applyShelfBadges();
});
