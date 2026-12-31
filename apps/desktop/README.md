# Sourcefold desktop app

Built with Tauri v2 (React 19, Tailwind CSS v4, Rust, embedded SQLite). To install it, see [docs/INSTALL.md](../../docs/INSTALL.md). This page is for working on it.

Everything is in SQLite (`~/.local/share/Sourcefold/sourcefold.db` on Linux, `%LOCALAPPDATA%\Sourcefold` on Windows, `~/Library/Application Support/Sourcefold` on Mac) and Markdown files in `Documents/Sourcefold`. No account.

The extension reaches the app through native messaging (`com.sourcefold.native`, registered on every start; the only way in for Zen and Firefox) or the loopback server on `http://127.0.0.1:23456`. Claude's server (`apps/mcp`) uses `/api/agent/*` on the same loopback server with a key from `agent.json`.

## Layout

```text
apps/desktop/
├── src/                     React frontend
│   ├── features/            one folder per feature: reader, highlights, search, sources (Add links),
│   │                        substack, items, folders, projects, settings, shortcuts, …
│   └── lib/                 api.ts (Tauri IPC), types
└── src-tauri/src/           Rust
    ├── commands/            Tauri commands the frontend calls
    ├── db.rs, service.rs    SQLite schema and the offline library
    ├── search/              per-project full-text index and vector store
    ├── server.rs            loopback HTTP server for the extension
    ├── agent.rs, agent_library.rs   what Claude can do, under /api/agent
    ├── native_host.rs       Native Messaging host (the same binary, started by the browser)
    └── substack.rs, web_fetch.rs   fetching pages on your own connection
```

`src/lib/__tests__/ipc-contract.test.ts` checks every frontend `tauriInvoke` call against the Rust commands, so keep it passing when you add one.

## Run it

You need Node.js 24, Rust (`rustup`), and on Windows the Visual Studio C++ Build Tools and WebView2, on Mac the Xcode Command Line Tools.

```bash
npm install                                  # from the repo root
npm run tauri dev -w @sourcefold/desktop     # dev window with hot reload
npm test -w @sourcefold/desktop              # frontend tests
cd apps/desktop/src-tauri && cargo test      # Rust tests
cargo clippy --all-targets -- -D warnings    # CI fails on any warning
```

`npm run tauri -- build` (from `apps/desktop`) builds an installer into `src-tauri/target/release/bundle/`.
