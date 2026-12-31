import * as React from "react";

/**
 * A function that keeps its identity between renders and always runs the newest `fn`. For
 * callbacks handed to memoized components: they would otherwise draw again on every render of
 * their parent. Not for functions called while rendering.
 */
export function useStableCallback<A extends unknown[], R>(
  fn: (...args: A) => R,
): (...args: A) => R {
  const latest = React.useRef(fn);
  React.useLayoutEffect(() => {
    latest.current = fn;
  });
  return React.useCallback((...args: A) => latest.current(...args), []);
}

function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(
    (key) =>
      Object.hasOwn(b, key) &&
      sameValue((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
  );
}

/**
 * A freshly loaded list, with the objects of the list on screen wherever nothing changed (and the
 * old list itself when nothing changed at all), so a reload only draws the rows that differ.
 */
export function reuseUnchanged<T extends { id: string }>(shown: T[], loaded: T[]): T[] {
  if (shown.length === 0) return loaded;
  const byId = new Map(shown.map((entry) => [entry.id, entry]));
  let changed = shown.length !== loaded.length;
  const next = loaded.map((entry, i) => {
    const old = byId.get(entry.id);
    const kept = old && sameValue(old, entry) ? old : entry;
    if (kept !== shown[i]) changed = true;
    return kept;
  });
  return changed ? next : shown;
}
