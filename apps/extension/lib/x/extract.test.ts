import { parseHTML } from "linkedom";
import { describe, expect, it } from "vitest";
import {
  convertPhotoUrl,
  extractMediaFromArticle,
  extractXThread,
  postedAtFromStatusId,
} from "./extract";

function makeDoc(html: string): Document {
  const { document } = parseHTML(`<!DOCTYPE html><html><body>${html}</body></html>`);
  return document as unknown as Document;
}

describe("convertPhotoUrl", () => {
  it("converts standard photo url with format and name params", () => {
    expect(
      convertPhotoUrl("https://pbs.twimg.com/media/GZb_z7pWoAAc0q_?format=jpg&name=900x900"),
    ).toBe("https://pbs.twimg.com/media/GZb_z7pWoAAc0q_.jpg?name=orig");
  });

  it("converts png photo url", () => {
    expect(
      convertPhotoUrl("https://pbs.twimg.com/media/GZb_z7pWoAAc0q_?format=png&name=large"),
    ).toBe("https://pbs.twimg.com/media/GZb_z7pWoAAc0q_.png?name=orig");
  });

  it("defaults to jpg when format param is missing", () => {
    expect(convertPhotoUrl("https://pbs.twimg.com/media/GZb_z7pWoAAc0q_?name=small")).toBe(
      "https://pbs.twimg.com/media/GZb_z7pWoAAc0q_.jpg?name=orig",
    );
    expect(convertPhotoUrl("https://pbs.twimg.com/media/GZb_z7pWoAAc0q_")).toBe(
      "https://pbs.twimg.com/media/GZb_z7pWoAAc0q_.jpg?name=orig",
    );
  });

  it("preserves extension from path if format is not in query", () => {
    expect(convertPhotoUrl("https://pbs.twimg.com/media/GZb_z7pWoAAc0q_.webp?name=360x360")).toBe(
      "https://pbs.twimg.com/media/GZb_z7pWoAAc0q_.webp?name=orig",
    );
  });

  it("rejects non-https, invalid host, or invalid path", () => {
    expect(convertPhotoUrl("http://pbs.twimg.com/media/xyz?format=jpg")).toBeNull();
    expect(convertPhotoUrl("https://pbs.twimg.com.evil.com/media/xyz?format=jpg")).toBeNull();
    expect(convertPhotoUrl("https://pbs.twimg.com/profile_images/xyz.jpg")).toBeNull();
    expect(convertPhotoUrl("not-a-url")).toBeNull();
  });
});

describe("extractMediaFromArticle", () => {
  it("extracts a photo grid of 2 with alt text", () => {
    const doc = makeDoc(`
      <article data-testid="tweet">
        <div data-testid="tweetPhoto">
          <img src="https://pbs.twimg.com/media/photo1?format=jpg&name=medium" alt="Sunset over mountains" />
        </div>
        <div data-testid="tweetPhoto">
          <img src="https://pbs.twimg.com/media/photo2?format=png&name=large" alt="Ocean waves" />
        </div>
      </article>
    `);
    const article = doc.querySelector("article")!;
    const media = extractMediaFromArticle(article);

    expect(media).toEqual([
      {
        type: "photo",
        url: "https://pbs.twimg.com/media/photo1.jpg?name=orig",
        alt: "Sunset over mountains",
      },
      {
        type: "photo",
        url: "https://pbs.twimg.com/media/photo2.png?name=orig",
        alt: "Ocean waves",
      },
    ]);
  });

  it("handles alt text edge cases: empty or 'Image' becomes null", () => {
    const doc = makeDoc(`
      <article data-testid="tweet">
        <div data-testid="tweetPhoto">
          <img src="https://pbs.twimg.com/media/photo1?format=jpg" alt="Image" />
        </div>
        <div data-testid="tweetPhoto">
          <img src="https://pbs.twimg.com/media/photo2?format=jpg" alt="" />
        </div>
        <div data-testid="tweetPhoto">
          <img src="https://pbs.twimg.com/media/photo3?format=jpg" alt="   " />
        </div>
      </article>
    `);
    const article = doc.querySelector("article")!;
    const media = extractMediaFromArticle(article);

    expect(media).toEqual([
      { type: "photo", url: "https://pbs.twimg.com/media/photo1.jpg?name=orig", alt: null },
      { type: "photo", url: "https://pbs.twimg.com/media/photo2.jpg?name=orig", alt: null },
      { type: "photo", url: "https://pbs.twimg.com/media/photo3.jpg?name=orig", alt: null },
    ]);
  });

  it("extracts a GIF video and strips query parameters", () => {
    const doc = makeDoc(`
      <article data-testid="tweet">
        <div data-testid="videoPlayer">
          <div data-testid="videoComponent">
            <video src="https://video.twimg.com/tweet_video/GZcde123.mp4?tag=14"></video>
          </div>
        </div>
      </article>
    `);
    const article = doc.querySelector("article")!;
    const media = extractMediaFromArticle(article);

    expect(media).toEqual([
      {
        type: "gif",
        url: "https://video.twimg.com/tweet_video/GZcde123.mp4",
        alt: null,
      },
    ]);
  });

  it("extracts a regular video once, without double counting nested player and component", () => {
    const doc = makeDoc(`
      <article data-testid="tweet">
        <div data-testid="videoPlayer">
          <div data-testid="videoComponent">
            <video src="blob:https://x.com/random-uuid"></video>
          </div>
        </div>
      </article>
    `);
    const article = doc.querySelector("article")!;
    const media = extractMediaFromArticle(article);

    expect(media).toEqual([
      {
        type: "video",
        durationSeconds: null,
      },
    ]);
  });

  it("does NOT pick up photos or media inside a quoted post", () => {
    const doc = makeDoc(`
      <article data-testid="tweet">
        <div data-testid="tweetPhoto">
          <img src="https://pbs.twimg.com/media/ownPhoto?format=jpg" alt="Author's own photo" />
        </div>
        <div role="link">
          <div data-testid="User-Name">
            <a href="/quotedUser">Quoted Author</a>
          </div>
          <div data-testid="tweetPhoto">
            <img src="https://pbs.twimg.com/media/quotedPhoto?format=jpg" alt="Quoted photo" />
          </div>
          <div data-testid="videoPlayer">
            <video src="blob:https://x.com/quoted-video"></video>
          </div>
        </div>
      </article>
    `);
    const article = doc.querySelector("article")!;
    const media = extractMediaFromArticle(article);

    expect(media).toEqual([
      {
        type: "photo",
        url: "https://pbs.twimg.com/media/ownPhoto.jpg?name=orig",
        alt: "Author's own photo",
      },
    ]);
  });

  it("returns an empty array when there is no media", () => {
    const doc = makeDoc(`
      <article data-testid="tweet">
        <div data-testid="tweetText">Just some text</div>
      </article>
    `);
    const article = doc.querySelector("article")!;
    expect(extractMediaFromArticle(article)).toEqual([]);
  });
});

describe("extractXThread with media", () => {
  it("extracts posts with their media attached in full thread extraction", () => {
    const doc = makeDoc(`
      <article data-testid="tweet">
        <div data-testid="User-Name">
          <a href="/alice">Alice</a>
          <span>@alice</span>
        </div>
        <time datetime="2026-10-21T10:00:00.000Z">
          <a href="/alice/status/1000000000000000001">Oct 21</a>
        </time>
        <div data-testid="tweetText">Hello with photo</div>
        <div data-testid="tweetPhoto">
          <img src="https://pbs.twimg.com/media/sample_img?format=jpg&name=orig" alt="Sample" />
        </div>
      </article>
    `);

    const res = extractXThread(doc, "https://x.com/alice/status/1000000000000000001");
    expect(res.status).toBe("ok");
    if (res.status === "ok") {
      expect(res.posts).toHaveLength(1);
      expect(res.posts[0]?.media).toEqual([
        {
          type: "photo",
          url: "https://pbs.twimg.com/media/sample_img.jpg?name=orig",
          alt: "Sample",
        },
      ]);
    }
  });
});

describe("extractXThread author name trimming", () => {
  it("trims trailing bullets ' •' and middle dots ' ·' from author display names", () => {
    const docBullet = makeDoc(`
      <article data-testid="tweet">
        <div data-testid="User-Name">
          <a href="/alice">Alice •</a>
          <span>@alice</span>
        </div>
        <time datetime="2026-10-21T10:00:00.000Z">
          <a href="/alice/status/1000000000000000001">Oct 21</a>
        </time>
        <div data-testid="tweetText">Hello</div>
      </article>
    `);
    const resBullet = extractXThread(docBullet, "https://x.com/alice/status/1000000000000000001");
    expect(resBullet.status).toBe("ok");
    if (resBullet.status === "ok") {
      expect(resBullet.posts[0]?.authorName).toBe("Alice");
    }

    const docDot = makeDoc(`
      <article data-testid="tweet">
        <div data-testid="User-Name">
          <a href="/bob">Bob ·</a>
          <span>@bob</span>
        </div>
        <time datetime="2026-10-21T10:00:00.000Z">
          <a href="/bob/status/1000000000000000002">Oct 21</a>
        </time>
        <div data-testid="tweetText">World</div>
      </article>
    `);
    const resDot = extractXThread(docDot, "https://x.com/bob/status/1000000000000000002");
    expect(resDot.status).toBe("ok");
    if (resDot.status === "ok") {
      expect(resDot.posts[0]?.authorName).toBe("Bob");
    }
  });
});

// X's markup without data-testid, trimmed from pages it served in December 2026.
describe("extractXThread with X's newer markup", () => {
  function newPost(o: {
    handle: string;
    name: string;
    id: string;
    time?: string;
    text?: string;
    after?: string;
  }): string {
    return `<article role="none"><div><div data-post-avatar="true"><a href="/${o.handle}"><img alt="@${o.handle}" src="https://pbs.twimg.com/profile_images/1/a_normal.jpg"></a></div>
      <div><span><a href="/${o.handle}"><div dir="auto">${o.name}</div></a><span aria-label="Verified account" role="button"></span><a aria-label="Square" href="/Square"><img alt="Square" src="https://pbs.twimg.com/profile_images/2/b_normal.jpg"></a></span><span><a href="/${o.handle}"><span dir="ltr">@${o.handle}</span></a></span></div>
      <span><a href="/${o.handle}/status/${o.id}">${o.time ?? "Dec 22"}</a></span>
      ${o.text === undefined ? "" : `<div dir="auto" lang="en"><span>${o.text}</span></div>`}${o.after ?? ""}
      <div role="group" aria-label="22 replies"></div></div></article>`;
  }
  const quote = `<div data-slot="embedded-tweet-frame" role="link" data-href="/other/status/2135116661737111860"><a aria-hidden="true" href="/other/status/2135116661737111860"></a><article><div dir="auto">Other</div><span dir="ltr">@other</span><div dir="auto" lang="en"><span>Quoted words</span></div><img alt="Image" src="https://pbs.twimg.com/media/QUOTED?format=png&amp;name=large"></article></div>`;

  function read(html: string, url: string) {
    const result = extractXThread(makeDoc(html), url);
    if (result.status !== "ok") throw new Error(result.message);
    return result.posts;
  }

  it("reads the open post without the badge, the replies or the quoted post", () => {
    const posts = read(
      newPost({
        handle: "sama",
        name: "Sam Altman",
        id: "2135179055028662577",
        text: "Hello",
        after: quote,
      }) + newPost({ handle: "lexfridman", name: "Lex", id: "2135179055028662999", text: "Reply" }),
      "https://x.com/sama/status/2135179055028662577",
    );
    expect(posts).toEqual([
      {
        postUrl: "https://x.com/sama/status/2135179055028662577",
        authorName: "Sam Altman",
        handle: "sama",
        authorUrl: "https://x.com/sama",
        postedAt: "2026-12-22T01:02:11.084Z",
        text: "Hello",
        media: [],
      },
    ]);
  });

  it("keeps the author's thread together", () => {
    const thread = ["1002103360646823936", "1002103497725173760", "1002103559276478464"];
    const posts = read(
      thread
        .map((id, i) => newPost({ handle: "naval", name: "Naval", id, text: `Part ${i}` }))
        .join("") +
        newPost({ handle: "reader", name: "Reader", id: "1002103627387813888", text: "Nice" }),
      `https://x.com/naval/status/${thread[1]}`,
    );
    expect(posts.map((post) => post.text)).toEqual(["Part 0", "Part 1", "Part 2"]);
  });

  it("reads links, line breaks, photos and videos, and leaves out Show more", () => {
    const [post] = read(
      newPost({
        handle: "karpathy",
        name: "Andrej",
        id: "2116957135661945283",
        text: `One\nTwo <a href="https://t.co/x" title="https://hackertube.org/long">hackertube.org/lo…</a></span> <button type="button">Show more</button><span>`,
        after: `<img alt="A chart" src="https://pbs.twimg.com/media/HWD?format=jpg&amp;name=large"><a href="/karpathy/status/2116957135661945283/photo/1">View media</a><div role="group" aria-label="Video"><video src="blob:x"></video></div>`,
      }),
      "https://x.com/karpathy/status/2116957135661945283",
    );
    expect(post?.text).toBe("One\nTwo https://hackertube.org/long");
    expect(post?.media).toEqual([
      { type: "photo", url: "https://pbs.twimg.com/media/HWD.jpg?name=orig", alt: "A chart" },
      { type: "video", durationSeconds: null },
    ]);
  });

  it("takes the time from the ID, and from the text for the oldest posts", () => {
    expect(postedAtFromStatusId("1002103360646823936", "")).toBe("2018-05-31T08:23:54.015Z");
    expect(postedAtFromStatusId("20", "2:20 AM · Mar 22, 2006")).toBe(
      new Date(2006, 2, 22, 2, 20).toISOString(),
    );
    expect(postedAtFromStatusId("20", "")).toBeNull();
  });
});
