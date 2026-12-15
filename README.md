# Exile Build PoE2

Open-source Windows desktop overlay for Path of Exile 2 build progression, powered by Path of Building 2 imports.

> **Fork notice / status: work in progress.** This project is a fork of [Exile Build PoE](https://github.com/IrugaDesu/Exile-Build-PoE) by IrugaDesu (GPL-3.0-only), being converted from Path of Exile 1 to Path of Exile 2. Most of the text and features below still describe the upstream PoE1 tool and are being replaced step by step. See [CHANGELOG.md](./CHANGELOG.md) for what has actually changed in this fork.
>
> **Planned scope (PoE2):**
> 1. Import builds from Path of Building 2 (PoB code, pobb.in link, `.xml` file you provide yourself) or from `.build` files of the in-game Build Planner.
> 2. Show them in the desktop window and the always-on-top overlay (overview, gems, gear, notes, level checklist).
> 3. Optionally export them as `.build` files for the in-game Build Planner.
> 4. Take the level of your character and the current zone from the game's log `Client.txt` (read-only, English client).
>
> The app only displays information. It does not automate input, simulate keys or mouse, or read process memory.

## Upstream documentation (PoE1, to be revised)

## Quick Start

1. **Download** the latest installer from [GitHub Releases](https://github.com/MWO12/Exile-Build-PoE2/releases/latest)
2. **Grab a build** from any of these sources:
   - [Path of Building](https://pathofbuilding.community/) — Copy → Share → Generate
   - [pobb.in](https://pobb.in) — Paste the share link directly
   - [Mobalytics](https://mobalytics.gg/poe) — Copy the PoB code from any build guide
   - [PoE Ninja](https://poe.ninja/builds) — Copy the PoB code from any character
   - [Maxroll](https://maxroll.gg/poe) — Copy the PoB code from any guide (links are not supported)
   - [Pastebin](https://pastebin.com) — Paste the pastebin link
3. **Paste the code or link** into the import field and click Import
4. **Press `Ctrl+Shift+O`** to toggle the in-game overlay

The overlay shows your next objectives, current level, and gem/gear targets while you play. Any source that gives you a PoB code or link works.

> **Windows SmartScreen:** On first launch, Windows may show a "Windows protected your computer" warning because the installer is not code-signed. Click **"More info"** → **"Run anyway"**. This is normal for free open-source projects — the app is safe and the source code is fully available for inspection.

## What It Does

Exile Build PoE bridges the gap between planning a build in Path of Building and actually playing it. Instead of alt-tabbing to PoB every few minutes, the overlay keeps your roadmap visible while you play.

- **In-Game Overlay** — Always-on-top overlay with tabs, level tracking, progress checklist, and configurable opacity. Toggle with a hotkey.
- **Challenge Mode** (hidden in this fork, still PoE1 data; build with `VITE_CHALLENGE_MODE=true`) — Roll a random challenge in Easy, Medium, Hard or Extreme: a class, an ascendancy, a mandated main skill and, as difficulty climbs, a mandated weapon, unique, keystone, banned supports and brutal extra rules. Every rule is a checklist objective in the overlay. Each challenge also comes with a **suggested passive tree** (real pathfinding, inside the level's point budget) and **suggested gear** (real base types you can actually equip). Challenges are identified by a shareable seed (`hard:8F3K22`) — paste a friend's seed to play the exact same challenge.
- **Full PoB Import** — Paste a pobb.in link, pastebin URL, raw export code, or load a `.xml` file. Extracts passive tree, gems, gear, labs, masteries, jewels, and notes.
- **Passive Tree Canvas** — Interactive tree with zoom/pan, node tooltips and jewel socket details. PoE2 builds show weapon-set passives and attribute choices, drawn as plain shapes, above a list of keystones, ascendancy passives and notables. Challenge Mode (PoE1) keeps the GGG sprites, cluster jewels and masteries.
- **Gear Display** — Items by weapon set, armour and jewellery, with their mods and runes.
- **Skills** — Each skill gem with its supports, level, quality and weapon set.
- **Leveling Progress** — Stage-based checklist with hotkeys to mark objectives and adjust level.
- **Loadouts** — Switch between the loadouts of a build; passives, skills and gear follow.
- **Customizable Hotkeys** — Click-to-record keybindings for all 6 overlay actions.
- **Overlay Settings** — Hotkeys, language, and opacity configurable directly from the overlay without leaving the game.
- **Build Management** — Search, filter by league, re-import, copy source, and delete builds.
- **10 Languages** — English, Portuguese (BR), Spanish, French, German, Russian, Korean, Chinese, Japanese, Thai.
- **Auto-Update** — Checks GitHub Releases for new versions automatically.

## Supported Import Formats

| Format | Example |
|--------|---------|
| pobb.in link | `https://pobb.in/abc123` |
| Pastebin link | `https://pastebin.com/abc123` |
| poe.ninja PoB link | `https://poe.ninja/poe2/pob/abc123` |
| pob.codes link | `https://pob.codes/b/abc123` |
| Raw PoB code | Base64 export string from PoB |
| XML file | Exported `.xml` from Path of Building |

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

# Build for production
npm run build

# Package Windows installer
npm run dist:win
```

### Tech Stack

- **Electron 45** — Desktop shell, global shortcuts, tray, auto-update
- **React 19** — UI components
- **Vite 8** — Build tool
- **TypeScript** — Strict mode throughout
- **Canvas API** — Passive tree rendering with GGG sprites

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
