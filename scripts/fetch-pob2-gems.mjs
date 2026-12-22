#!/usr/bin/env node
/**
 * Fetches PoE2 skill/support gem data from Path of Building 2 (pinned commit, see
 * scripts/lib/pob2.mjs) and writes a compact lookup to src/data/poe2/gems.json.
 *
 * PoE2 differences to the PoE1 script (fetch-pob-gems.mjs):
 *  - Supports are socketed *into* the skill gem, there are no item links, so the
 *    gem colour is only the attribute the gem scales with (str / dex / int).
 *  - Spirit is a resource; persistent skills reserve it (`spiritReservationFlat`).
 *  - Meta gems (Cast on Critical, Spell Totem, ...) are active skills with the
 *    `Meta` skill type. They are flagged `meta: true` because the in-game Build
 *    Planner does not accept them. The `support = true` entries inside the act_*
 *    files are hidden helper skills of those gems, not gems, and are skipped.
 *
 * `items` maps the game id of a gem item (last part of `Metadata/Items/Gems/...`), which
 * `.build` files use, to `[name, skill id]`. It also covers gems without an entry in the
 * tables above, such as skills granted by ascendancies.
 *
 * Only fields the app reads are written; descriptions and stat tables are dropped.
 *
 * Usage:  node scripts/fetch-pob2-gems.mjs
 *
 * Gem data (c) Grinding Gear Games.
 */

import { writeFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import {
  POB2_SOURCE,
  fetchPob2,
  parseLua,
  collectAssignments,
  evalReturnedTable,
  skillTypeNames,
  safeName,
  safeIdent,
} from "./lib/pob2.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, "../src/data/poe2/gems.json");

const ACTIVE_FILES = ["act_str", "act_dex", "act_int"];
const SUPPORT_FILES = ["sup_str", "sup_dex", "sup_int"];

const ATTR_BY_COLOR = { 1: "str", 2: "dex", 3: "int" };

/** Highest Spirit reservation over all gem levels (0 when the gem reserves none). */
function spiritOf(gem) {
  const levels = Array.isArray(gem.levels) ? gem.levels : Object.values(gem.levels ?? {});
  return levels.reduce((max, level) => Math.max(max, Number(level?.spiritReservationFlat) || 0), 0);
}

function attrOf(gem) {
  return ATTR_BY_COLOR[gem.color] ?? "none";
}

async function readFile(file) {
  const lua = await fetchPob2(`Data/Skills/${file}.lua`);
  return collectAssignments(parseLua(lua), "skills");
}

/** Minion gems are named after the chosen monster ("Spectre: {0}"); the id does not say which. */
async function readGemItems() {
  const items = {};
  let rejected = 0;

  for (const gem of Object.values(evalReturnedTable(parseLua(await fetchPob2("Data/Gems.lua"))))) {
    const id = safeIdent(String(gem.gameId ?? "").split("/").pop());
    const name = safeName(String(gem.name ?? "").replace(/: \{0\}$/, ""));
    const skillId = safeIdent(gem.grantedEffectId);

    if (!id || !name || !skillId || items[id]) rejected++;
    else items[id] = [name, skillId];
  }

  return { items, rejected };
}

async function main() {
  const actives = {};
  const supports = {};
  const stats = {};

  for (const file of ACTIVE_FILES) {
    const stat = (stats[file] = { gems: 0, skipped: 0, rejected: 0 });

    for (const [id, gem] of await readFile(file)) {
      // Hidden entries and item-granted skills are not gems a player can socket.
      if (!gem || gem.hidden || gem.fromItem) {
        stat.skipped++;
        continue;
      }

      const name = safeName(gem.name);
      const safeId = safeIdent(id);
      if (!name || !safeId) {
        stat.rejected++;
        continue;
      }

      const types = skillTypeNames(gem.skillTypes);
      if (types.length === 0) {
        stat.skipped++;
        continue;
      }

      if (actives[name]) continue;

      const entry = { id: safeId, attr: attrOf(gem), types };
      if (types.includes("Meta")) entry.meta = true;
      const spirit = spiritOf(gem);
      if (spirit > 0) entry.spirit = spirit;
      actives[name] = entry;
      stat.gems++;
    }
  }

  for (const file of SUPPORT_FILES) {
    const stat = (stats[file] = { gems: 0, skipped: 0, rejected: 0 });

    for (const [id, gem] of await readFile(file)) {
      if (!gem || !gem.support || gem.hidden) {
        stat.skipped++;
        continue;
      }

      const name = safeName(gem.name);
      const safeId = safeIdent(id);
      if (!name || !safeId) {
        stat.rejected++;
        continue;
      }

      if (supports[name]) continue;

      const entry = {
        id: safeId,
        attr: attrOf(gem),
        requires: skillTypeNames(gem.requireSkillTypes),
        excludes: skillTypeNames(gem.excludeSkillTypes),
      };
      if (Array.isArray(gem.gemFamily) && gem.gemFamily.length > 0) entry.family = gem.gemFamily[0];
      if (gem.isLineage) entry.lineage = true;
      const spirit = spiritOf(gem);
      if (spirit > 0) entry.spirit = spirit;
      supports[name] = entry;
      stat.gems++;
    }
  }

  const sortKeys = (record) =>
    Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));

  const { items, rejected } = await readGemItems();

  const output = {
    source: POB2_SOURCE,
    actives: sortKeys(actives),
    supports: sortKeys(supports),
    items: sortKeys(items),
  };

  for (const [file, stat] of Object.entries(stats)) {
    console.log(
      `  ${file.padEnd(8)} ${String(stat.gems).padStart(4)} gems` +
        `, ${stat.skipped} skipped` +
        (stat.rejected ? `, ${stat.rejected} REJECTED` : ""),
    );
  }

  console.log(`  items    ${Object.keys(items).length} gem items${rejected ? `, ${rejected} REJECTED` : ""}`);

  const json = JSON.stringify(output);
  writeFileSync(OUT_PATH, json + "\n");
  console.log(`\nWritten ${(json.length / 1024).toFixed(0)} KB to ${OUT_PATH}`);
  console.log(
    `${Object.keys(actives).length} active skills, ${Object.keys(supports).length} supports`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
