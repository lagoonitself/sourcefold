# Sourcefold

Save everything you read for a project (articles, YouTube transcripts, Wikipedia and Grokipedia, Substack, Reddit, X, PDFs) as clean Markdown in folders. Read it, highlight it, search inside it, and let Claude work with it.

This version is local only: no account, no server, no sync. Everything stays on your computer.

## Install (Linux)

You need Node 24 or newer, Rust, and Tauri's system packages (on Arch: `webkit2gtk-4.1 rust librsvg`).

```bash
scripts/install-local.sh
```

It builds the app and puts **Sourcefold** in your app launcher. Run it again to update after a change. [INSTALL.md](docs/INSTALL.md) covers the browser extension and Claude.

## What it does

- **Save**: paste 30-40 links at once, a whole YouTube playlist or a Substack publication; or save the page you're on with the extension (`Alt+Shift+S`).
- **Read and highlight** in a clean reader, with notes and footnotes, and cut the parts you don't need.
- **Search** inside every source, by words or by meaning.
- **Organize** into projects and nested groups, with notes and images next to your sources.
- **Claude** can list, read, search, add, move, highlight and write notes in your library while the app is open.
- **Your files**: every source is a Markdown file in `Documents/Sourcefold`, with a Word copy beside it. See [FILE-FORMAT.md](docs/FILE-FORMAT.md).

## Supported sources

| Source        | Save it with                     | What you get                                                                                              |
| ------------- | -------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Grokipedia    | App or extension, or right-click | The full article with tables, links and every reference as a footnote                                     |
| Wikipedia     | App or extension                 | The full article with its infobox, images and references                                                  |
| YouTube       | Desktop app or extension         | The English transcript in timestamped paragraphs that open the video at that second, plus the description |
| Substack      | Desktop app or extension         | Free posts, and paid posts you subscribe to, with their images                                            |
| X             | Extension                        | A single post or the author's whole thread, replies kept as a tree                                        |
| Reddit        | Extension, with the thread open  | The post and its comments                                                                                 |
| Hacker News   | App or extension                 | The story and its comment thread                                                                          |
| Bluesky       | App or extension                 | The post or thread                                                                                        |
| PDF and arXiv | Desktop app or extension         | The document's text, with math kept                                                                       |
| Any web page  | App or extension                 | The main article (news, blogs, docs), without menus and ads                                               |

Some sites (Reddit, DeepMind, Meta AI, paywalled news) refuse pasted links. Save those with the extension while the page is open; it saves the page as you see it.

## Development

See [AGENTS.md](AGENTS.md) for the layout and the checks, and [PRIVACY.md](PRIVACY.md) for what uses the network.

## License

[MIT](LICENSE)
