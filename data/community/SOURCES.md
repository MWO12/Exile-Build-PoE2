# Sources of the community data

Everything in `data/community/` comes from third parties and is **not** under the licence of the code (GPL-3.0-only). Each file has the licence named in its row. [LICENSE-MIT-0](./LICENSE-MIT-0) is the text of the MIT No Attribution licence, as it comes with the recorded runs. For content under Creative Commons BY-NC-SA, [LICENSE](./LICENSE) holds the text of version 3.0 (Unported), taken unchanged from <https://creativecommons.org/licenses/by-nc-sa/3.0/legalcode.txt>.

## Files

| File | Source (link) | Author | Licence | Taken on | Changes |
|---|---|---|---|---|---|
| `zones/act1-runs.json` | [poe2-layout-runs](https://github.com/Alzucard/poe2-layout-runs) | Alzucard | MIT-0 | 2026-12-22 | Positions read from 11 recorded runs in 8 zones and drawn anew by hand on a grid of 10 × 7 cells; detours left out; no images taken over |
| `zones/act1-layouts.json` | pictures given to the maintainer | community project, no name wanted | used with permission, no named licence | 2026-12-22 | Outlines, ways and places drawn anew as coordinates in the style of the app; hints reworded and translated; no images taken over |
| `zones/act2-layouts.json` | same | same | same | 2026-12-22 | same |
| `zones/act3-layouts.json` | same | same | same | 2026-12-22 | same |
| `zones/act4-layouts.json` | same | same | same | 2026-12-22 | same |

The maintainer received the pictures and the permission to use them from their authors on 2026-12-22. The permission covers this app and publishing the redrawn maps in this public repository, as the maintainer confirmed; whoever wants to use the `*-layouts.json` files elsewhere should open an issue first. The layouts are a joint work of the community, to which the maintainer contributed; the community told the maintainer on 2026-12-22 that it does not need to be named.

## Rules for a new entry

- One row per data file, in the same commit as the file. The path is relative to this folder, e.g. `zones/act1.json`. A test fails when a data file has no row.
- The licence is the one **of the source**, with its version, e.g. `CC BY-NC-SA 3.0`. If it is another version than 3.0, add its official text beside `LICENSE` (e.g. `LICENSE-CC-BY-NC-SA-4.0`) and name it in the row.
- "Changes" says what was edited (translated, shortened, turned into JSON). Edited versions stay under the licence of the source.
- The data file itself names `sourceUrl`, `author` and `license`, too; the zone card shows author and licence.
- Without written permission nothing from Mobalytics or Maxroll, and nothing from the authors of the layouts beyond the pictures named above. Do not get around bot checks of a source.
