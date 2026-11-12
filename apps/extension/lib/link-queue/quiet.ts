import { browser } from "wxt/browser";

// The extension checks in every 30 seconds (chrome.alarms; a service worker can't keep a live
// connection open). It used to download the waiting-links list several times on every check-in,
// all day. The check-in now answers a stamp that changes whenever the links change, so when the
// stamp, what this browser can do and the last answer ("nothing waiting") are all the same,
// there is nothing to claim and no badge to change, and the tick stops after the check-in.

const QUIET_KEY = "sourcefold-link-queue-quiet";

export interface QuietMemo {
  /** Stamp and whether this browser could work the queue, at the last full tick. */
  key: string;
  /** The last full tick found no waiting or working links. */
  quiet: boolean;
}

/** What identifies "nothing changed" for one check-in; null when the server sent no stamp. */
export function quietKey(check: { stamp: string | null; canRun: boolean } | null): string | null {
  if (!check?.stamp) return null;
  return `${check.stamp}|${check.canRun ? "run" : "wait"}`;
}

/** True when this tick can stop after the check-in. */
export function canSkipTick(previous: QuietMemo | null, key: string | null): boolean {
  return Boolean(key && previous && previous.quiet && previous.key === key);
}

export async function readQuietMemo(): Promise<QuietMemo | null> {
  try {
    const stored = (await browser.storage.session.get(QUIET_KEY))[QUIET_KEY] as unknown;
    if (!stored || typeof stored !== "object") return null;
    const memo = stored as Partial<QuietMemo>;
    return typeof memo.key === "string" && typeof memo.quiet === "boolean"
      ? { key: memo.key, quiet: memo.quiet }
      : null;
  } catch {
    return null;
  }
}

export async function writeQuietMemo(memo: QuietMemo | null): Promise<void> {
  try {
    if (memo) await browser.storage.session.set({ [QUIET_KEY]: memo });
    else await browser.storage.session.remove(QUIET_KEY);
  } catch {
    // Without the memo every tick is a full one, as before.
  }
}
