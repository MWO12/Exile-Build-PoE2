# Exile Build PoE2

Open-source Windows desktop overlay for Path of Exile 2 build progression, powered by Path of Building 2 imports.

This is a fork of [Exile Build PoE](https://github.com/IrugaDesu/Exile-Build-PoE) by IrugaDesu (GPL-3.0-only), converted from Path of Exile 1 to Path of Exile 2. It reads PoE2 builds only: PoE1 exports are rejected with a message. If you play Path of Exile 1, use the upstream project. See [CHANGELOG.md](./CHANGELOG.md) for what changed in this fork.

The app only displays information. It does not automate anything: it never sends keys or clicks to the game (not even Ctrl+C, Ctrl+F or Ctrl+V), and it does not read the game's memory or the screen. See [Privacy and Limits](#privacy-and-limits).

## Quick Start

1. **Download** the latest installer from [GitHub Releases](https://github.com/MWO12/Exile-Build-PoE2/releases/latest)
2. **Get a build** in one of these forms:
   - a Path of Building 2 code (Import/Export Build → Generate, then Copy)
   - a link to a PoB2 build on pobb.in, poe.ninja, pob.codes, poe2db.tw, Pastebin or rentry.co
   - an exported `.xml` file
   - one or more `.build` files of the in-game Build Planner
3. **Paste the code or link** into the import field, or drop the file on it, and click Import
4. **Press `Ctrl+Shift+O`** to toggle the in-game overlay (run PoE2 in windowed or borderless mode). If another program already holds that key, the main window says so; pick another one in the Hotkeys menu, or use the **Overlay** button

Maxroll links are not opened by the app. On the guide's page, copy the Path of Building code and paste it here, or download the `.build` files and choose them.

> **Windows SmartScreen:** On first launch, Windows may show a "Windows protected your computer" warning because the installer is not code-signed. Click **"More info"** → **"Run anyway"**. This is normal for free open-source projects — the source code is fully available for inspection.

## What It Does

Instead of alt-tabbing to Path of Building every few minutes, the overlay keeps the roadmap of your build visible while you play.

- **In-Game Overlay** — Always-on-top overlay with tabs, level tracking, progress checklist, and configurable opacity. Toggle with a hotkey.
- **PoB2 Import** — Classes and ascendancies of PoE2, skill gems with their supports, weapon-set passives, attribute choices, rune sockets and runes, and the active tree, item set and skill set of the export.
- **Loadouts** — A build can have several loadouts (tree specs, item sets, skill sets, or one per level for `.build` files). Switch between them; passives, skills, gear and the checklist follow.
- **Passive Tree** — Interactive tree with zoom, move and tooltips. It shows the passives of the selected loadout, attribute choices, socketed jewels and the passives of each weapon set in its own colour. Nodes are plain shapes, not game graphics. A list of keystones, ascendancy passives and notables sits below the tree.
- **Gear and Skills** — Items by weapon set, armour and jewellery with their mods and runes; each skill gem with its supports.
- **Leveling Checklist** — Stage-based objectives, ascendancy trials, hotkeys to mark objectives and adjust the level.
- **Level from the game** — Link a build to a character and the app reads your level-ups and the current zone from the game's `Client.txt`. The file is only read, never changed. It is found in your Steam libraries or can be chosen by hand. This works with the English client.
- **Build Planner export** — Writes the selected loadout, or all of them, as `.build` files into the game's Build Planner folder (`Documents\My Games\Path of Exile 2\BuildPlanner`) or saves one as a file. Existing files are only replaced after asking, and anything the planner cannot show is listed.
- **Next passive point** — The app works out the order in which to take the passives and counts how many you have. The count follows your allocations and refunds in `Client.txt` once the build is linked to a character, or you move it by hand or hotkey. The next node is marked on the tree, and a card in the overlay shows its stats and a text for the game's own passive tree search. `.build` files can carry an order; for PoB2 builds, which have none, the app takes the shortest way to the next notable, keystone or jewel socket and marks steps that are a guess.
- **"Next" file** — Optional, off by default: the app keeps a file `<Build> - Next.build` with the next 1 to 5 passives in the Build Planner folder, so the game itself shows them. The game reloads it while it runs. Only the app's own file is ever replaced.
- **Item check** — Press Ctrl+C on an item in the game and a small window shows how it fits the build: required stats present, missing or below your minimum, and wanted stats. You set the priorities per slot in the gear tab; the mods of the planned PoB2 item count as wanted. This works with the English client.
- **Search texts** — Texts for the game's search in the stash and at vendors, made from your priorities, the planned base types and general levelling patterns. Copy one by click or hotkey and paste it into the game yourself; the game highlights the matches. You can save your own.
- **Zone cards** — When you enter a campaign zone, the overlay can show a card with its layouts, how to tell them apart, and which loadout fits the zone level. Most zones of acts 1 to 4 have drawn maps, redrawn from community layouts used with permission, some act 1 zones also from recorded runs. They show patterns, are **not confirmed in the game** by this project, and can be turned and mirrored. The other zones say "No data yet". In the Gear tab you can draw your own maps, which come first in the card. For act 1 it links to an external layout guide.
- **Build Management** — Search, re-import, copy the source, and delete builds (after confirmation).
- **Customizable Hotkeys** — Click-to-record keybindings for all 13 actions in the main window. A hotkey that does nothing, because another program holds it or two actions share it, is reported.
- **Languages** — English and German are complete for the PoE2 interface. The other languages of upstream (Portuguese (BR), Spanish, French, Russian, Korean, Chinese, Japanese, Thai) are partly translated; missing texts show in English.
- **Auto-Update** — Checks GitHub Releases for new versions automatically.
- **Challenge Mode** — Inherited from upstream, still on PoE1 data and hidden in this fork. Build with `VITE_CHALLENGE_MODE=true` to show it.

## Supported Import Formats

| Format | Example |
|--------|---------|
| pobb.in link | `https://pobb.in/abc123` |
| poe.ninja / poe2.ninja PoB link | `https://poe.ninja/poe2/pob/abc123` |
| pob.codes link | `https://pob.codes/b/abc123` |
| poe2db.tw PoB link | `https://poe2db.tw/pob/abc123` |
| Pastebin link | `https://pastebin.com/abc123` |
| rentry.co link | `https://rentry.co/abc123` |
| Raw PoB code | Base64 export string from Path of Building 2 |
| XML file | Exported `.xml` from Path of Building 2 |
| `.build` files | Files of the in-game Build Planner; the files of one build become one entry |

Link imports only contact the sites listed above, over https (also after redirects). Links to any other site are refused. A download has to finish within 30 seconds and may not be larger than 5 MB.

## Default Hotkeys

| Action | Default |
|--------|---------|
| Open or hide the overlay | `Ctrl+Shift+O` |
| Mark next objective | `Ctrl+Shift+M` |
| Raise the level by one | `Ctrl+Shift+L` |
| Next tab | `Ctrl+Shift+]` |
| Previous tab | `Ctrl+Shift+[` |
| Pin or unpin the next objective | `Ctrl+Shift+P` |
| Show or hide the next passive card | `Ctrl+Shift+N` |
| Passive point taken | `Ctrl+Shift+.` |
| Passive point back | `Ctrl+Shift+,` |
| Copy the search text of the next passive | `Ctrl+Shift+K` |
| Show the last item check again | `Ctrl+Shift+U` |
| Copy the next search text | `Ctrl+Shift+J` |
| Show or hide the zone card | `Ctrl+Shift+Z` |

All of them can be changed in the Hotkeys menu of the main window (keyboard icon, top right). Keys are named as on a US keyboard.

- `Ctrl+C`, `Ctrl+F` and `Ctrl+V` belong to the game and are never taken.
- Two actions cannot share a key; the app says which action already has it.
- Windows gives a hotkey to the first program that asks. If another program holds one, the app cannot take it: a banner in the main window names it, and you can pick another.
- While the item check window is open, `Esc` closes it.

## Privacy and Limits

- **Clipboard:** For the item check the app looks at the clipboard about four times a second, only while the check is switched on (it is by default). Only text that looks like a Path of Exile item is used; anything else is dropped at once. Nothing from the clipboard is saved to disk, logged or sent. In memory the app keeps a hash of the last text, to notice a new copy, and the result of the last check until the next one or until you quit. Switch it off in the gear tab under the item check settings ("Watch the clipboard for item texts").
- **Writing to the clipboard:** Only when you copy a text by button or hotkey. You paste it yourself.
- **Display only, no automation:** The app sends no keys or clicks to the game and reads neither its memory nor the screen. What it knows about the game comes from `Client.txt`, which is only read, and from what you copy.
- **Network:** The app contacts the build sites listed above when you import a link, and GitHub to look for updates. Builds, settings and progress stay on your PC.

## Development

```bash
# Install dependencies
npm install

# Refresh the generated PoE2 data from Path of Building 2 (pinned commit, see scripts/lib/pob2.mjs)
npm run data:poe2

# Run in development mode (Vite + Electron)
npm run dev

# Type check and tests
npm run typecheck
npm test

# Build for production
npm run build

# Package Windows installer
npm run dist:win
```

`HANDOFF.md` describes the decisions and gotchas of the conversion, `PROGRESS.md` the current status.

### Tech Stack

- **Electron 45** — Desktop shell, global shortcuts, tray, auto-update
- **React 19** — UI components
- **Vite 8** — Build tool
- **TypeScript** — Strict mode throughout
- **Canvas API** — Passive tree rendering

## Upstream

This fork builds on the work of [IrugaDesu/Exile-Build-PoE](https://github.com/IrugaDesu/Exile-Build-PoE). If you play Path of Exile 1, use the upstream project. Its sponsor page is [here](https://github.com/sponsors/IrugaDesu).

## Contributing

Contributions are welcome! Feel free to open issues, suggest features, or submit pull requests.

## License

This repository has two licences:

| What | Licence |
|------|---------|
| Code, and everything not named below | [GNU General Public License v3.0](./LICENSE) (GPL-3.0-only) |
| Community data in `data/community/` | The licence named per file in [SOURCES.md](./data/community/SOURCES.md): so far MIT-0, see [LICENSE-MIT-0](./data/community/LICENSE-MIT-0); Creative Commons BY-NC-SA 3.0 ([LICENSE](./data/community/LICENSE)) is allowed too |

You can freely use, modify and distribute the code, but any derivative work must be open source under the same licence.

Community data comes from third parties and names its source. Files under CC BY-NC-SA are for non-commercial use, and edited versions stay under the same licence. [SOURCES.md](./data/community/SOURCES.md) lists source, author, licence and date per file. The zone maps of acts 1 to 4 are redrawn from layouts by third parties, used with permission. They are not work of this project; their authors will be named here once it is settled how they want to be credited. The permission covers this app, so please open an issue before using those files elsewhere. Further act 1 maps are drawn from [poe2-layout-runs](https://github.com/Alzucard/poe2-layout-runs) by Alzucard (MIT-0).

## Legal & Attribution

This is a community-made tool and is not affiliated with or endorsed by Grinding Gear Games.

Path of Exile and Path of Exile 2 are trademarks of Grinding Gear Games.

Game images and item icons are © Grinding Gear Games and used in compliance with the [Path of Exile Fan Creation Policy](https://www.pathofexile.com/legal/fan-content-policy).
