/**
 * The text nodes of an element with the offset each one starts at, read once. Offsets count
 * characters of `textContent`, like everywhere in the reader. Asking the browser for one offset
 * (`Range.toString()`) reads all the text before it, so doing that for every footnote, timestamp
 * or highlight of a long article read the article hundreds of times.
 *
 * An index is a snapshot: make a new one after the text nodes change.
 */
export class TextIndex {
  readonly nodes: Text[] = [];
  readonly starts: number[] = [];
  readonly length: number;
  private positions: Map<Node, number> | null = null;

  constructor(readonly root: Node) {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let at = 0;
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text) {
      this.nodes.push(node);
      this.starts.push(at);
      at += node.data.length;
    }
    this.length = at;
  }

  /** Index of the last text node that starts at or before `offset`. */
  nodeAt(offset: number): number {
    let low = 0;
    let high = this.starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (this.starts[middle] <= offset) low = middle;
      else high = middle - 1;
    }
    return low;
  }

  /** The pieces of text nodes that [start, end) covers, in order. */
  segments(start: number, end: number): Array<{ node: Text; from: number; to: number }> {
    const found: Array<{ node: Text; from: number; to: number }> = [];
    if (end <= start || this.nodes.length === 0) return found;
    // Empty text nodes share an offset with the next one; they hold nothing to cover.
    for (let i = this.nodeAt(start); i < this.nodes.length; i++) {
      const nodeStart = this.starts[i];
      if (nodeStart >= end) break;
      const nodeEnd = nodeStart + lengthAt(this, i);
      if (nodeEnd <= start) continue;
      found.push({
        node: this.nodes[i],
        from: Math.max(start, nodeStart) - nodeStart,
        to: Math.min(end, nodeEnd) - nodeStart,
      });
    }
    return found;
  }

  /** Characters of text before `node` begins (its own text is not counted). */
  offsetBefore(node: Node): number {
    if (!this.positions) {
      this.positions = new Map(this.nodes.map((text, i) => [text, this.starts[i]]));
    }
    const own = this.positions.get(node);
    if (own !== undefined) return own;
    // The first text inside the node or, when it has none (an image), after it.
    const walker = document.createTreeWalker(this.root, NodeFilter.SHOW_TEXT);
    walker.currentNode = node;
    const next = walker.nextNode();
    return next ? (this.positions.get(next) ?? this.length) : this.length;
  }
}

/** Length of node `i` when the index was made (wrapping a later range may have split it since). */
function lengthAt(index: TextIndex, i: number): number {
  return (index.starts[i + 1] ?? index.length) - index.starts[i];
}
