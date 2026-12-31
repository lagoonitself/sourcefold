import { browser } from "wxt/browser";

// Allowing a site closes the popup in Zen and Firefox, in the middle of saving. The save the user
// asked for is kept here meanwhile; the background script reopens the popup, which finishes it.

const KEY = "pending_pdf_save";
const MAX_AGE_MS = 2 * 60 * 1000;

export interface PendingPdf {
  url: string;
  groupId: string;
  askedAt: number;
}

export async function setPendingPdf(url: string, groupId: string): Promise<void> {
  const pending: PendingPdf = { url, groupId, askedAt: Date.now() };
  await browser.storage.session.set({ [KEY]: pending });
}

export async function clearPendingPdf(): Promise<void> {
  await browser.storage.session.remove(KEY);
}

export async function getPendingPdf(now = Date.now()): Promise<PendingPdf | null> {
  const stored = (await browser.storage.session.get(KEY)) as Record<string, PendingPdf | undefined>;
  const pending = stored[KEY];
  return pending && now - pending.askedAt < MAX_AGE_MS ? pending : null;
}
