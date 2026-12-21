# Exile Build PoE2

Open-source Windows desktop overlay for Path of Exile 2 build progression, powered by Path of Building 2 imports.

This is a fork of [Exile Build PoE](https://github.com/IrugaDesu/Exile-Build-PoE) by IrugaDesu (GPL-3.0-only), converted from Path of Exile 1 to Path of Exile 2. It reads PoE2 builds only: PoE1 exports are rejected with a message. If you play Path of Exile 1, use the upstream project. See [CHANGELOG.md](./CHANGELOG.md) for what changed in this fork.

The app only displays information. It does not automate input, simulate keys or mouse, or read process memory.

## Quick Start

1. **Download** the latest installer from [GitHub Releases](https://github.com/MWO12/Exile-Build-PoE2/releases/latest)
2. **Get a build** in one of these forms:
   - a Path of Building 2 code (Import/Export Build → Generate, then Copy)
   - a link to a PoB2 build on pobb.in, poe.ninja, pob.codes, poe2db.tw, Pastebin or rentry.co
   - an exported `.xml` file
   - one or more `.build` files of the in-game Build Planner
3. **Paste the code or link** into the import field, or drop the file on it, and click Import
4. **Press `Ctrl+Shift+O`** to toggle the in-game overlay (run PoE2 in windowed or borderless mode)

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
- **Build Management** — Search, re-import, copy the source, and delete builds (after confirmation).
- **Customizable Hotkeys** — Click-to-record keybindings for all 6 overlay actions, plus language and opacity, from the overlay.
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

| Action | Default | Customizable |
|--------|---------|:---:|
| Toggle overlay | `Ctrl+Shift+O` | Yes |
| Mark next objective | `Ctrl+Shift+M` | Yes |
| Adjust level | `Ctrl+Shift+L` | Yes |
| Next tab | `Ctrl+Shift+]` | Yes |
| Previous tab | `Ctrl+Shift+[` | Yes |
| Toggle pin | `Ctrl+Shift+P` | Yes |

All hotkeys can be remapped in the settings panel (keyboard icon, top-right).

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

[GNU General Public License v3.0](./LICENSE)

This means you can freely use, modify, and distribute this software, but any derivative work must also be open source under the same license.

## Legal & Attribution

This is a community-made tool and is not affiliated with or endorsed by Grinding Gear Games.

Path of Exile and Path of Exile 2 are trademarks of Grinding Gear Games.

Game images and item icons are © Grinding Gear Games and used in compliance with the [Path of Exile Fan Creation Policy](https://www.pathofexile.com/legal/fan-content-policy).
