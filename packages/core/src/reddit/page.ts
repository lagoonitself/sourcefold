// Reads a Reddit post and its comments from the open page, for when Reddit refuses its `.json`.
// Reddit's pages carry everything as attributes on `<shreddit-post>` and `<shreddit-comment>`.
// Only the comments the page has loaded are there.

import type { SourceExtractResult } from "../capture-types";
import { htmlToMarkdown } from "../html-to-markdown";
import { parseRedditLink, redditPostUrl } from "../source-links";
import {
  redditAuthorName,
  redditMeta,
  renderRedditMarkdown,
  type RedditComment,
  type RedditThread,
} from "./parse";

/** Five levels of comments, as in `parse.ts`. */
const MAX_DEPTH = 4;

function numberAttr(el: Element, name: string): number | null {
  const raw = el.getAttribute(name)?.trim();
  if (!raw) return null;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

/** "2026-12-10T16:53:14.638000+0000" as seconds since 1970. */
function secondsAttr(el: Element, name: string): number | null {
  const raw = el.getAttribute(name)?.trim();
  if (!raw) return null;
  // Not every browser reads an offset without a colon.
  const time = Date.parse(raw.replace(/([+-]\d{2})(\d{2})$/, "$1:$2"));
  return Number.isNaN(time) ? null : time / 1000;
}

function pictures(root: Element | null): string[] {
  if (!root) return [];
  const urls = Array.from(root.querySelectorAll("img"))
    .map((img) => img.getAttribute("src") || img.getAttribute("data-lazy-src") || "")
    .filter((src) => /^https:\/\/(?:i|preview|external-preview)\.redd\.it\//.test(src));
  return [...new Set(urls)];
}

const asImages = (urls: string[]) => urls.map((url) => `![](${url})`).join("\n\n");

function postBody(post: Element): string {
  const parts: string[] = [];
  const type = post.getAttribute("post-type") ?? "";
  const link = post.getAttribute("content-href")?.trim() ?? "";

  if (type === "gallery") {
    parts.push(asImages(pictures(post.querySelector("gallery-carousel"))));
  } else if (type === "image" && link) {
    parts.push(`![](${link})`);
  } else if (type !== "text" && link && !parseRedditLink(link)) {
    parts.push(`[${link}](${link})`);
  }

  const text = post.querySelector('[property="schema:articleBody"]');
  if (text) parts.push(htmlToMarkdown(text as HTMLElement).trim());
  return parts.filter(Boolean).join("\n\n");
}

function readComment(el: Element): RedditComment {
  const content = Array.from(el.querySelectorAll('[slot="comment"]')).find(
    (slot) => slot.closest("shreddit-comment") === el,
  );
  const words = content ? htmlToMarkdown(content as HTMLElement).trim() : "";
  const images = content ? asImages(pictures(content)) : "";
  return {
    id: el.getAttribute("thingid")?.replace(/^t1_/, "") ?? "",
    author: redditAuthorName(el.getAttribute("author")),
    body: [words, images].filter(Boolean).join("\n\n"),
    score: numberAttr(el, "score"),
    createdUtc: secondsAttr(el, "created"),
    permalink: el.getAttribute("permalink"),
    replies: [],
  };
}

/** The loaded comments as a tree, in the page's own order. */
function readComments(doc: Document): RedditComment[] {
  const top: RedditComment[] = [];
  // The comment last seen at each depth: a reply belongs to the one above it.
  const path: RedditComment[] = [];

  for (const el of Array.from(doc.querySelectorAll("shreddit-comment"))) {
    const depth = numberAttr(el, "depth") ?? 0;
    if (depth > MAX_DEPTH || depth > path.length) continue;
    const comment = readComment(el);
    path.length = depth;
    path.push(comment);
    (depth === 0 ? top : path[depth - 1]!.replies).push(comment);
  }

  // A deleted comment stays only for its replies, as in `parse.ts`.
  const keep = (comments: RedditComment[]): RedditComment[] =>
    comments
      .map((comment) => ({ ...comment, replies: keep(comment.replies) }))
      .filter((comment) => comment.body !== "" || comment.replies.length > 0)
      .map((comment) => ({ ...comment, body: comment.body || "[deleted]" }));
  return keep(top);
}

/** The post `url` names, read from the page. Null when the page doesn't show that post. */
export function redditPageToCapture(doc: Document, url: string): SourceExtractResult | null {
  const link = parseRedditLink(url);
  if (!link || link.type !== "post") return null;

  const post = Array.from(doc.querySelectorAll("shreddit-post")).find(
    (el) => el.getAttribute("id") === `t3_${link.postId}`,
  );
  const title = post?.getAttribute("post-title")?.trim();
  if (!post || !title) return null;

  const subreddit =
    post.getAttribute("subreddit-name")?.trim().toLowerCase() || link.subreddit || null;
  const thread: RedditThread = {
    title,
    subreddit,
    author: redditAuthorName(post.getAttribute("author")),
    createdUtc: secondsAttr(post, "created-timestamp"),
    score: numberAttr(post, "score"),
    commentCount: numberAttr(post, "comment-count"),
    body: postBody(post),
    comments: readComments(doc),
  };

  return {
    status: "ok",
    kind: "reddit",
    capture: {
      url: redditPostUrl(link.postId, subreddit),
      title,
      meta: redditMeta(thread),
      markdown: renderRedditMarkdown(thread),
    },
  };
}
