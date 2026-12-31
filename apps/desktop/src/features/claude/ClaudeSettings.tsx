/** Settings → Claude: what Claude can do with the library, and what it needs. */
export function ClaudeSettings() {
  return (
    <div className="flex flex-col gap-5">
      <p className="text-[12.5px] leading-[18px] text-muted-foreground">
        Claude can read, add and organize your sources through the Sourcefold connector on this
        computer. Keep this app open while you use it: Claude reaches your library through the app.
      </p>
      <div className="rounded-[8px] bg-muted/40 p-3 text-[12px] leading-relaxed text-muted-foreground">
        <p className="font-medium text-foreground mb-1">How to use</p>
        <ol className="list-decimal pl-4 space-y-0.5">
          <li>Open Claude Code or Claude Desktop and start a new chat.</li>
          <li>Ask about your sources, for example &quot;List my Sourcefold projects&quot;.</li>
          <li>
            Ask it to add things, for example &quot;Add this YouTube playlist to my Cars › Turbo
            group&quot;.
          </li>
        </ol>
      </div>
    </div>
  );
}
