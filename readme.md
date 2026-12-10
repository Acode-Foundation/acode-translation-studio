<p align="center">
  <img src="https://raw.githubusercontent.com/Acode-Foundation/acode-translation-studio/main/assets/banner.png" alt="Translation Studio: translate Acode from inside Acode" width="100%">
</p>

# Translation Studio

Translate Acode from inside Acode. Pick your language in the sidebar and see every untranslated string next to its English text. You also see **where it appears in the app**, a preview of your translation, and how other languages handled it. When you're done, send it to the Acode team as a pull request, even without a GitHub token.

<p align="center">
  <img src="https://raw.githubusercontent.com/Acode-Foundation/acode-translation-studio/main/assets/screens.png" alt="Language list, strings grouped by screen, a string with live preview, and translations from other languages" width="100%">
</p>

## Why

Acode is translated into more than 30 languages, but most of them are incomplete. The hard part is not typing. It's knowing what a short string like *"Clear"* or *"Same"* means without seeing it in the app. Translation Studio shows that context for every string, so the translation fits the place it's used.

## Features

- **Context for every string.** The screen it's on (*App settings*, *File browser*, …) and what kind of text it is (button, dialog title, toast, setting description, …).
- **Live preview.** Your words drawn as the toast, dialog, menu item or setting they become.
- **Nearby and similar strings.** See the strings around it in the same screen, and how you translated similar wording before. Tap one to jump to it.
- **Other languages and the source code.** Compare translations, or open the exact line in Acode's code.
- **Built for phones.** Type, press Enter, and the next string opens with the keyboard still up.
- **Checks as you type.** Missing `{placeholders}` and missing spaces at the start or end are flagged. Tap a placeholder to insert it.
- **Nothing gets lost.** Edits are saved on your device as you type, and survive closing Acode.
- **Sending is easy.** Open a pull request in one tap with a token, or let GitHub's editor do it without one.
- **Follows your theme.** Light, dark and custom Acode themes all work.

## Getting started

1. Install **Translation Studio** from **Plugins** in Acode.
2. Open the sidebar and tap the **Translate** icon (文A).
3. Pick your language. It opens in an editor tab, showing untranslated strings first, grouped by screen.
4. Tap a string, read where it's used, and type the translation. Press **Enter** or **Next** to move on.
5. When you're done, tap **Review and send**.

You can also run **Open Translation Studio** from the command palette.

## Translating well

| You see | What it means |
| --- | --- |
| *Dialog title*, *Setting description*, … | What kind of text this is. Keep buttons and titles short. |
| **Preview** | Roughly how your translation looks in Acode. |
| `{name}`, `{count}` | Placeholders. Acode fills them in, so keep them exactly as they are. |
| ␣ | The English starts or ends with a space. Keep it. |
| **Keep English** | The English word is correct in your language too, like a brand name. It leaves the Untranslated list. |
| *Not found in Acode's code* | The string seems unused. Translate it last. |
| *Much longer than the English* | It may be cut off on small screens. |

## Sending your translation

Tap **Review and send** to check your edits, then **Send to Acode**.

### Without a token

1. Tap **Copy file and open GitHub**. Your edits are merged into the newest version of the language file, copied, and GitHub's editor opens.
2. If GitHub asks, tap **Fork this repository**.
3. Select everything in the editor and paste.
4. Tap **Commit changes**, then **Propose changes**, then **Create pull request**.

Already pushed a branch yourself? **New pull request page** takes you straight there.

### With a token, in one tap

1. In **Translation settings**, tap **Create a token on GitHub**. It opens with the `public_repo` scope selected, which is all the plugin needs.
2. Paste the token into settings and save.
3. **Open pull request** now forks Acode, commits your edits on a new branch and opens the pull request. You'll see its number and a link.

Your edits are always applied to the newest file. Missing keys are added and outdated ones removed, the same way `npm run lang check fix` does, so Acode's checks pass. The diff only contains your lines.

### Other ways

- **Save a copy** writes the finished language file to a folder you choose.
- **Copy only my edits** copies just the strings you changed, as JSON.

## Working from a local clone

If you cloned Acode on your device, open **Translation settings**, choose **A folder on this device** and pick the clone's `src/lang` folder. Strings load from there, and **Save to lang** writes your edits straight into the file.

## Network and privacy

Nothing is downloaded when Acode starts. The plugin goes online only when you use it:

| When | What |
| --- | --- |
| You first open the **Translate** panel | The list of languages and `en-us.json`. Each language file once, to show progress. Progress is then cached for 6 hours. |
| You open a language | Nothing new if it was already loaded for progress. |
| You open **In other languages** or **In Acode's code** | Those files, once. |
| You send a pull request | GitHub's API, only with your token. |

- Strings come from `Acode-Foundation/Acode` on `main` by default. You can pick another repository, branch or a local folder in settings.
- It uses only `raw.githubusercontent.com` and `api.github.com`, through Acode's own `fetch`. It never replaces `fetch`.
- Your edits and your token stay in Acode on your device. No analytics, no other servers.

## Troubleshooting

**Languages don't load.** GitHub allows 60 unauthenticated requests an hour. Add a token, or try again later. The reload button at the top of the panel fetches everything again.

**My language isn't listed.** Acode has to add a new language file first. Tap **Ask for it on GitHub** under the search box when nothing matches.

**"GitHub rejected the token".** The token expired or was revoked. Create a new one in settings.

**The pull request says nothing changed.** Someone already translated those strings in the meantime. Reload the language to see the latest file.

## For maintainers

The plugin is written in TypeScript with Preact, from the [Acode Preact template](https://github.com/Acode-Foundation/acode-plugin-preact). It uses Acode's sidebar app and custom editor tab APIs.

```sh
bun install
bun run dev                    # watch, and serve plugin.zip on port 3000
bun run build                  # typecheck and write plugin.zip
bun run test                   # string handling and context data
bun run context /path/to/Acode # refresh where each string is used
```

To try a build, install it in Acode from **Plugins → + → Remote** with `http://<your-computer's-ip>:3000/plugin.zip`. To preview the interface in a browser with stand-in Acode APIs, open `http://localhost:3000/dev/preview.html`. Add `?theme=light` for the light theme.

### Keeping the context up to date

`src/data/context.json` records where every string is used: the file, the line and the kind of UI. `scripts/build-context.mjs` builds it by parsing Acode's source with the TypeScript compiler. Add `--missing` to list strings it couldn't find.

A weekly workflow re-reads Acode's `main` and opens a pull request when the locations change. You can also run it from the Actions tab.

### Releasing

1. Bump `version` in `plugin.json` and `package.json`, and add the release to `changelogs.md`.
2. Publish a GitHub release tagged with that version (`v0.2.0` or `0.2.0`).
3. The **Publish to Acode** workflow tests, builds and uploads `plugin.zip` to acode.app. The first release submits the plugin for review.

It needs an `acode-store` environment with an `ACODE_API_KEY` secret: an Acode API key with the **Publish updates** and **Submit plugins** permissions.

### Layout

```
src/host.tsx          sidebar app, editor tabs, command
src/lib/store.ts      state shared by the sidebar and every tab
src/lib/context.ts    where and how each string is used
src/lib/strings.ts    statuses, checks, building the language file
src/lib/github.ts     pull requests
src/ui/               the interface and its styles
scripts/              the string location indexer
test/                 tests, run with bun
assets/               icon and readme images (SVG sources included)
.github/workflows/    CI, publishing, weekly context refresh
```

Editor tabs render inside a Shadow DOM, so the stylesheet is handed to the tab and `document` queries don't reach inside it.

## License

[MIT](LICENSE) © Acode Foundation
