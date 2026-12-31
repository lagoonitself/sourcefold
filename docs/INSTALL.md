# Install Sourcefold

There is nothing to sign in to. Everything is kept on this computer.

## Desktop app (Linux)

From the repo root:

```bash
scripts/install-local.sh
```

Then open **Sourcefold** from the app launcher. On Windows or Mac, run `npm install` and then `npx tauri build` in `apps/desktop`.

### First things to try

- **Add links** to paste links, including a YouTube playlist or a Substack address.
- `Enter` on a source opens the reader. Select text to highlight it.
- `/` searches inside your sources. To search by meaning too, open **Settings → Search** (a one-time 175 MB download).
- **Settings → TL;DR** gives every source a short TL;DR. Click **Sign in with ChatGPT** to use your ChatGPT plan, or paste an OpenRouter or OpenCode key. New saves get one by themselves; for older sources, open a group's `…` menu and choose **Write TL;DRs**.
- `?` lists every keyboard shortcut; `Ctrl+K` (`Cmd+K` on Mac) runs any command.

## Zen (and Firefox) extension

Open Sourcefold once first: it tells Zen how to reach it each time it starts. After that the extension also saves while the app is closed.

The extension isn't signed by Mozilla, and Zen only keeps signed ones after a restart. Two ways to load it:

- **Until you restart Zen:** open `about:debugging#/runtime/this-firefox`, click **Load Temporary Add-on** and pick `~/.local/lib/sourcefold/sourcefold-zen.xpi`.
- **For good:** have Mozilla sign it for your own use (free, needs a Mozilla account): `npx web-ext sign --channel=unlisted` in `apps/extension/.output/firefox-mv3`, then open the signed file in Zen. Or set `xpinstall.signatures.required` to `false` in `about:config` and open the unsigned file; this lets any unsigned extension install, so only do it if you're careful about what you add.

Then open an article or video and press `Alt+Shift+S`.

## Chrome and Chromium extension

1. Run `npm run build -w @sourcefold/extension`.
2. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick `apps/extension/.output/chrome-mv3`.

## Claude

Claude reaches your library through the desktop app, so keep Sourcefold open while you use it.

- **Claude Code:** `claude mcp add --scope user sourcefold -- node ~/.local/lib/sourcefold/mcp/server/index.mjs`
- **Claude Desktop:** add the same command to `mcpServers` in `claude_desktop_config.json` (**Settings → Developer → Edit Config**), with the full path instead of `~`.

Start a new chat and ask, for example, "List my Sourcefold projects".

## Problems?

- **Reddit, DeepMind, Meta AI or some news sites fail when pasted:** they block apps or build the page with JavaScript. Save them with the extension while the page is open.
- **Links to `localhost`, your router or other local addresses** are never saved from pasted links.
- **A saved page seems to be missing:** a group lists only its own sources, not its subgroups'.
- **The extension can't reach the app:** open Sourcefold once, then press **Test connection** in the extension's options.
- **Claude says to open the app:** Sourcefold is closed. Open it and ask again.
