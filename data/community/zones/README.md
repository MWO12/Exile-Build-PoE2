# Community zone data

`act1-runs.json` holds maps of 8 act 1 zones, drawn from recorded runs (MIT-0). `act1-layouts.json` to `act4-layouts.json` hold the
layouts of a community project, redrawn with permission; the original pictures are not in this repository. A zone that is in two
files shows the layouts of both, each with its source. Files in this folder are loaded by the app as zone files
(same format as `src/data/poe2/zones/act1.json`, see `src/domain/zones.ts`) and must:

- have `"source": "community"`, `sourceUrl`, `author` and a `license` that is **not** `GPL-3.0-only`;
- be listed in [SOURCES.md](../SOURCES.md) (source, author, licence, date per file). The licence texts are in
  [LICENSE-MIT-0](../LICENSE-MIT-0) and [LICENSE](../LICENSE) (CC BY-NC-SA 3.0). Suitable: content under
  MIT-0 or CC BY-NC-SA, such as the PoE2 wiki, the latter with attribution.

Not allowed without written permission: anything from Mobalytics or Maxroll, or more from the authors of the layouts.
