# Community zone data (empty)

No zone data from third parties is used yet. Files in this folder are loaded by the app as zone files
(same format as `src/data/poe2/zones/act1.json`, see `src/domain/zones.ts`) and must:

- have `"source": "community"`, `sourceUrl`, `author` and a `license` that is **not** `GPL-3.0-only`;
- be listed in [SOURCES.md](../SOURCES.md) (source, author, licence, date per file). The licence text is in
  [LICENSE](../LICENSE) (CC BY-NC-SA 3.0). Suitable: content under CC BY-NC-SA, such as the PoE2 wiki,
  with attribution.

Not allowed without written permission: anything from Mobalytics, Maxroll or the Campaign Codex.
