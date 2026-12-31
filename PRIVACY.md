# Privacy

Sourcefold runs on your computer and keeps everything there: the library in the app's data folder (`~/.local/share/Sourcefold` on Linux) and the Markdown files in `Documents/Sourcefold`. There is no account, no server and no analytics.

It uses the network for three things only:

- fetching the links you save, and their pictures;
- **TL;DRs**, if you turn them on: the source's text goes to the service you pick (ChatGPT, OpenRouter or OpenCode) with your own sign-in or key;
- **search by meaning**, if you turn it on: the model is downloaded once and then runs on your computer.

When you ask Claude to read a source, that text goes to Claude as part of your conversation.
