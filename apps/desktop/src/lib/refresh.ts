// `sourcefold:refresh` tells the views to reload. A plain event (sign-in, the app's own writes,
// Claude, catching up after live sync was disconnected) means "anything may have changed". Live
// sync knows which tables changed, so it sends them, and each view reloads only when one of its
// tables is in the list. There is no timer: nothing reloads unless something changed.

export const REFRESH_EVENT = "sourcefold:refresh";

export interface RefreshDetail {
  /** Database tables that changed. Missing means everything. */
  tables?: string[];
}

/** Asks the views to reload; pass the changed tables when known. */
export function requestRefresh(tables?: string[]): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<RefreshDetail>(REFRESH_EVENT, { detail: tables ? { tables } : {} }),
  );
}

/** Whether a refresh event concerns any of `tables`. */
export function refreshAffects(event: Event, tables: readonly string[]): boolean {
  const changed = (event as CustomEvent<RefreshDetail | null>).detail?.tables;
  if (!changed) return true;
  return changed.some((table) => tables.includes(table));
}

/** Adds a refresh listener that only runs for `tables`. Returns the remover. */
export function onRefresh(tables: readonly string[], listener: () => void): () => void {
  const handler = (event: Event) => {
    if (refreshAffects(event, tables)) listener();
  };
  window.addEventListener(REFRESH_EVENT, handler);
  return () => window.removeEventListener(REFRESH_EVENT, handler);
}
