import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import { redditPageToCapture } from "./page";

const URL_ = "https://www.reddit.com/r/Cars/comments/1abc2d/should_i_turbo_my_car/";

function comment(
  attrs: { id: string; author: string; depth: number; score?: number },
  body: string,
  inner = "",
): string {
  return `<shreddit-comment thingid="t1_${attrs.id}" author="${attrs.author}" depth="${attrs.depth}"
    score="${attrs.score ?? 1}" created="2026-10-15T17:12:30.970000+0000"
    permalink="/r/Cars/comments/1abc2d/comment/${attrs.id}/">
    ${body ? `<div slot="comment"><div><p>\n      ${body}\n    </p></div></div>` : ""}${inner}
  </shreddit-comment>`;
}

function page(postAttrs: string, postInner: string, comments = ""): Document {
  const { document } = parseHTML(`<!DOCTYPE html><html><body>
    <shreddit-post id="t3_1abc2d" post-title="Should I turbo my car?" author="op_user"
      subreddit-name="Cars" score="412" comment-count="87"
      created-timestamp="2026-10-15T16:53:14.638000+0000" ${postAttrs}>${postInner}</shreddit-post>
    ${comments}</body></html>`);
  return document as unknown as Document;
}

function capture(doc: Document, url = URL_) {
  const result = redditPageToCapture(doc, url);
  if (result?.status !== "ok") throw new Error("expected a capture");
  return result.capture;
}

describe("redditPageToCapture", () => {
  it("reads the post, its details and nested comments", () => {
    const doc = page(
      `post-type="text" content-href="${URL_}"`,
      `<div slot="text-body"><div property="schema:articleBody"><p>It has <strong>90k</strong> miles.</p><p>Thoughts?</p></div></div>`,
      comment(
        { id: "c1", author: "gearhead", depth: 0, score: 120 },
        "Do the clutch first.",
        comment({ id: "c2", author: "op_user", depth: 1, score: 40 }, "Good point."),
      ) + comment({ id: "c3", author: "tuner_tom", depth: 0, score: 95 }, "What car is it?"),
    );
    const { url, title, meta, markdown } = capture(doc);

    expect(url).toBe("https://www.reddit.com/r/cars/comments/1abc2d");
    expect(title).toBe("Should I turbo my car?");
    expect(meta).toEqual({
      subreddit: "cars",
      author: "op_user",
      posted: "2026-10-15",
      score: 412,
      comments: 87,
    });
    expect(markdown).toBe(
      [
        "It has **90k** miles.",
        "",
        "Thoughts?",
        "",
        "## Comments",
        "",
        "**u/gearhead** · 120 points · 2026-10-15 · [link](https://www.reddit.com/r/Cars/comments/1abc2d/comment/c1/)",
        "",
        "Do the clutch first.",
        "",
        "> **u/op_user** · 40 points · 2026-10-15 · [link](https://www.reddit.com/r/Cars/comments/1abc2d/comment/c2/)",
        ">",
        "> Good point.",
        "",
        "**u/tuner_tom** · 95 points · 2026-10-15 · [link](https://www.reddit.com/r/Cars/comments/1abc2d/comment/c3/)",
        "",
        "What car is it?",
      ].join("\n"),
    );
  });

  it("writes a link post as a link and an image post as a picture", () => {
    expect(
      capture(page('post-type="link" content-href="https://example.com/a"', "")).markdown,
    ).toBe("[https://example.com/a](https://example.com/a)");
    expect(
      capture(page('post-type="image" content-href="https://i.redd.it/a.jpg"', "")).markdown,
    ).toBe("![](https://i.redd.it/a.jpg)");
  });

  it("keeps a deleted comment only when it has replies", () => {
    const doc = page(
      'post-type="text"',
      "",
      comment({ id: "gone1", author: "[deleted]", depth: 0 }, "") +
        comment(
          { id: "gone2", author: "[deleted]", depth: 0 },
          "",
          comment({ id: "r1", author: "wrench", depth: 1 }, "Same here."),
        ),
    );
    const { markdown } = capture(doc);
    expect(markdown).not.toContain("gone1");
    expect(markdown).toContain("**u/[deleted]**");
    expect(markdown).toContain("> Same here.");
  });

  it("returns null when the page shows another post", () => {
    const doc = page('post-type="text"', "");
    expect(redditPageToCapture(doc, "https://www.reddit.com/r/cars/comments/9zzzzz/x/")).toBeNull();
    expect(redditPageToCapture(doc, "https://www.reddit.com/r/cars/")).toBeNull();
  });
});
