#!/usr/bin/env bash
# Builds Sourcefold from this checkout and installs it for the current user (Linux):
#   ~/.local/lib/sourcefold    the app, the server Claude starts, and the Zen/Firefox extension
#   ~/.local/bin/sourcefold    the command
#   app launcher               "Sourcefold"
# Run it again after changing the code. Your library is never touched.
set -euo pipefail

repo="$(cd "$(dirname "$0")/.." && pwd)"
lib="$HOME/.local/lib/sourcefold"
data="${XDG_DATA_HOME:-$HOME/.local/share}"
cd "$repo"

if [[ "${1:-}" != "--no-build" ]]; then
  npm install --no-audit --no-fund
  npm run build -w @sourcefold/mcp &
  mcp=$!
  npm run zip:zen -w @sourcefold/extension &
  ext=$!
  wait "$mcp"
  wait "$ext"
  (cd apps/desktop && npx tauri build --no-bundle)
fi

version="$(node -p "require('./apps/extension/package.json').version")"
mkdir -p "$lib" "$HOME/.local/bin" "$data/applications" "$data/icons/hicolor/128x128/apps"

# install(1) replaces the file, so this also works while the old version is running.
install -m 755 apps/desktop/src-tauri/target/release/sourcefold-desktop "$lib/sourcefold"
ln -sfn "$lib/sourcefold" "$HOME/.local/bin/sourcefold"
rm -rf "$lib/mcp.new"
cp -r apps/mcp/dist/bundle "$lib/mcp.new"
rm -rf "$lib/mcp"
mv "$lib/mcp.new" "$lib/mcp"
install -m 644 "apps/extension/.output/sourcefoldextension-$version-firefox.zip" "$lib/sourcefold-zen.xpi"

install -m 644 apps/desktop/src-tauri/icons/128x128.png \
  "$data/icons/hicolor/128x128/apps/sourcefold.png"
cat > "$data/applications/sourcefold.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=Sourcefold
Comment=Save, read and organize sources for a project
Exec="$lib/sourcefold"
Icon=sourcefold
Terminal=false
Categories=Office;
StartupWMClass=sourcefold-desktop
DESKTOP
update-desktop-database "$data/applications" 2>/dev/null || true

echo "Installed Sourcefold $version. Open it from the app launcher."
echo "Claude Code: claude mcp add --scope user sourcefold -- node \"$lib/mcp/server/index.mjs\""
