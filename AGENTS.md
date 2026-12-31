# Rules for coding agents

- Never disable checks to get a green build (`eslint-disable` for whole files, `@ts-ignore`, `skipLibCheck` changes). Fix the cause.
- In `packages/core`, relative imports have no file extension (`./parse`, not `./parse.js`).
- The app must work with no account and no network, except for fetching the links the user saves and the TL;DR service they pick.
- For UI work use only the tokens, fonts and copy rules in `docs/dev/DESIGN.md`.

## Layout

- `apps/desktop`: Tauri v2, React, Rust, SQLite. Owns all data.
  - `src-tauri/src/server.rs`: loopback server on `127.0.0.1:23456` for the Chrome extension.
  - `src-tauri/src/native_host.rs`, `native_installer.rs`: native messaging, the only way in for Zen and Firefox.
  - `src-tauri/src/agent.rs`, `agent_library.rs`: `/api/agent/*` for the MCP server, with a key that changes on every start (`agent.json`).
- `apps/extension`: WXT. `npm run build` for Chrome, `npm run build:zen` for Zen and Firefox. The Gecko ID in `wxt.config.ts` must match `GECKO_EXTENSION_ID` in `native_installer.rs`.
- `apps/mcp`: the server Claude starts. It holds no data and needs the app open.
- `packages/core`: parsers and Markdown builders shared by all of them.
- `apps/site`: the old landing page, not part of the app.

## Checks

```bash
npm run lint && npm run typecheck && npm test
cd apps/desktop/src-tauri && cargo clippy --all-targets -- -D warnings && cargo test
```

To test by hand without touching the real library, run the app with `HOME` and `XDG_DATA_HOME` set to an empty folder.
