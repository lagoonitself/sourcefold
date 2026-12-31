import { wrapRange } from "./dom-anchoring";
import type { TextRange } from "./find-text";
import { TextIndex } from "./text-index";

/**
 * The DOM side of find in this source. Matches are painted with the CSS Custom Highlight API: the
 * page itself stays as it is, so a long article isn't laid out again on every letter you type.
 *
 * Engines without it get `<mark data-find>` elements that wrap pieces of text nodes, exactly as
 * highlight marks do, so `textContent` and every text offset stay the same. They are separate from
 * highlight marks (another attribute and class), are never saved, and `clearMarks` in
 * dom-anchoring.ts leaves them alone.
 */

export const FIND_ATTR = "data-find";
export const FIND_CLASS = "reader-find";
export const FIND_CURRENT_CLASS = "is-find-current";
/** Names of the CSS highlights (`::highlight(...)` in reader.css). */
const FIND_HIGHLIGHT = "reader-find";
const FIND_CURRENT_HIGHLIGHT = "reader-find-current";

export interface FindMatch {
  root: HTMLElement;
  range: TextRange;
}

export interface FindPaint {
  /** Gives one match the current look; -1 gives it to none. */
  setCurrent: (index: number) => void;
  /** Where a match starts on screen (viewport pixels), or null when it isn't on the page. */
  topOf: (index: number) => number | null;
  /** Call after the text nodes were split or joined (a highlight was added or removed). */
  refresh: () => void;
  clear: () => void;
}

/** Paints the matches; `clear` the last paint first. */
export function paintFind(matches: FindMatch[]): FindPaint {
  const canHighlight = typeof Highlight !== "undefined" && Boolean(globalThis.CSS?.highlights);
  return canHighlight ? paintWithHighlights(matches) : paintWithMarks(matches);
}

function paintWithHighlights(matches: FindMatch[]): FindPaint {
  let indexes = new Map<HTMLElement, TextIndex>();
  let current = -1;

  const segmentsOf = ({ root, range }: FindMatch) => {
    let index = indexes.get(root);
    if (!index) {
      index = new TextIndex(root);
      indexes.set(root, index);
    }
    return index.segments(range.start, range.end);
  };
  // Static ranges: the browser would keep thousands of live ones up to date on every change.
  const rangesOf = (match: FindMatch): StaticRange[] => {
    const segments = segmentsOf(match);
    if (segments.length === 0) return [];
    const first = segments[0];
    const last = segments[segments.length - 1];
    return [
      new StaticRange({
        startContainer: first.node,
        startOffset: first.from,
        endContainer: last.node,
        endOffset: last.to,
      }),
    ];
  };
  const paintCurrent = () => {
    const match = matches[current];
    if (!match) {
      CSS.highlights.delete(FIND_CURRENT_HIGHLIGHT);
      return;
    }
    const highlight = new Highlight(...rangesOf(match));
    highlight.priority = 1;
    CSS.highlights.set(FIND_CURRENT_HIGHLIGHT, highlight);
  };
  const paintAll = () => {
    const highlight = new Highlight();
    for (const match of matches) for (const range of rangesOf(match)) highlight.add(range);
    CSS.highlights.set(FIND_HIGHLIGHT, highlight);
  };
  paintAll();

  return {
    setCurrent: (index) => {
      current = index;
      paintCurrent();
    },
    topOf: (index) => {
      const first = matches[index] && segmentsOf(matches[index])[0];
      if (!first) return null;
      const range = document.createRange();
      range.setStart(first.node, first.from);
      range.setEnd(first.node, first.to);
      return range.getBoundingClientRect().top;
    },
    refresh: () => {
      indexes = new Map();
      paintAll();
      paintCurrent();
    },
    clear: () => {
      CSS.highlights.delete(FIND_HIGHLIGHT);
      CSS.highlights.delete(FIND_CURRENT_HIGHLIGHT);
    },
  };
}

function paintWithMarks(matches: FindMatch[]): FindPaint {
  const roots = [...new Set(matches.map((match) => match.root))];
  const marks = roots.flatMap((root) =>
    applyFindMarks(
      root,
      matches.filter((match) => match.root === root).map((match) => match.range),
    ),
  );
  let current = -1;
  const setCurrent = (index: number) => {
    for (const el of marks[current] ?? []) el.classList.remove(FIND_CURRENT_CLASS);
    current = index;
    for (const el of marks[current] ?? []) el.classList.add(FIND_CURRENT_CLASS);
  };
  return {
    setCurrent,
    topOf: (index) => marks[index]?.[0]?.getBoundingClientRect().top ?? null,
    // The marks are elements, so they move along with the text around them.
    refresh: () => {},
    clear: () => roots.forEach(clearFindMarks),
  };
}

/** Wraps each range in `<mark data-find>` pieces. Returns the marks of every range, in order. */
function applyFindMarks(root: Node, ranges: TextRange[]): HTMLElement[][] {
  const index = new TextIndex(root);
  const result: HTMLElement[][] = ranges.map(() => []);
  // Last range first: splitting a text node keeps its start where it was, so the index stays
  // right for every range that lies before.
  for (let r = ranges.length - 1; r >= 0; r--) {
    result[r] = wrapRange(index, ranges[r].start, ranges[r].end, () => {
      const mark = document.createElement("mark");
      mark.className = FIND_CLASS;
      mark.setAttribute(FIND_ATTR, "");
      return mark;
    });
  }
  return result;
}

/** Takes every find mark off the page and joins the split text nodes again. */
function clearFindMarks(root: Element): void {
  const parents = new Set<Node>();
  for (const mark of Array.from(root.querySelectorAll("mark[" + FIND_ATTR + "]"))) {
    const parent = mark.parentNode;
    if (!parent) continue;
    parents.add(parent);
    mark.replaceWith(...Array.from(mark.childNodes));
  }
  for (const parent of parents) parent.normalize();
}

const FLASH_BLOCKS = "p, li, h1, h2, h3, h4, h5, h6, pre, td, th, blockquote:not(:has(p))";
const FLASH_LIMIT = 12;

/** The paragraphs, list items and headings the range touches, for the landing flash. */
export function blocksInRange(root: Element, range: TextRange): HTMLElement[] {
  const blocks: HTMLElement[] = [];
  for (const { node } of new TextIndex(root).segments(range.start, range.end)) {
    const block = node.parentElement?.closest<HTMLElement>(FLASH_BLOCKS) ?? null;
    if (block && root.contains(block) && !blocks.includes(block)) blocks.push(block);
    if (blocks.length >= FLASH_LIMIT) break;
  }
  return blocks;
}

/** A DOM range over [start, end) of `root`'s text, for measuring where it sits on screen. */
export function domRangeFor(root: Node, range: TextRange): Range | null {
  const segments = new TextIndex(root).segments(range.start, range.end);
  if (segments.length === 0) return null;
  const first = segments[0];
  const last = segments[segments.length - 1];
  const dom = document.createRange();
  dom.setStart(first.node, first.from);
  dom.setEnd(last.node, last.to);
  return dom;
}
