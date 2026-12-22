#!/usr/bin/env node
/**
 * Fetches PoE2 base item data from Path of Building 2 (pinned commit, see
 * scripts/lib/pob2.mjs) and writes a compact lookup to src/data/poe2/base-items.json.
 *
 * PoB keys every base by its game metadata path (`Metadata/Items/Weapons/...`).
 * That path is the BaseItemTypes id the in-game Build Planner format refers to, so
 * it is kept as `id`.
 *
 * Hidden bases are skipped. Free text (implicit mod lines) is not carried over.
 *
 * Usage:  node scripts/fetch-pob2-bases.mjs
 *
 * Item data (c) Grinding Gear Games.
 */

import { writeFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { POB2_SOURCE, SAFE_PATH, fetchPob2, parseLua, collectAssignments, safeName } from "./lib/pob2.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT_PATH = resolve(__dirname, "../src/data/poe2/base-items.json");

/** Every file under PoB2 src/Data/Bases. `flask` also holds the charms. */
const FILES = [
  "amulet", "axe", "belt", "body", "boots", "bow", "claw", "crossbow", "dagger",
  "flail", "flask", "focus", "gloves", "helmet", "jewel", "mace", "quiver", "ring",
  "sceptre", "shield", "spear", "staff", "sword", "talisman", "traptool", "wand",
];

const SAFE_TYPE = /^[A-Za-z][A-Za-z ]{0,31}$/;
const SAFE_SUBTYPE = /^[A-Za-z][A-Za-z /]{0,47}$/;

/** Keeps only finite numbers of a PoB stat table, under their PoB key. */
function numbersOf(table) {
  if (!table || typeof table !== "object") return undefined;
  const out = {};
  for (const key of Object.keys(table).sort()) {
    if (typeof table[key] === "number" && Number.isFinite(table[key])) out[key] = table[key];
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

async function main() {
  const bases = [];
  const seen = new Set();

  for (const file of FILES) {
    const lua = await fetchPob2(`Data/Bases/${file}.lua`);
    let count = 0;
    let hidden = 0;
    let rejected = 0;

    for (const [id, base] of collectAssignments(parseLua(lua), "itemBases")) {
      if (!base) continue;

      if (base.hidden) {
        hidden++;
        continue;
      }

      const name = safeName(base.name);
      if (
        !name ||
        !SAFE_PATH.test(id) ||
        typeof base.type !== "string" ||
        !SAFE_TYPE.test(base.type) ||
        (base.subType !== undefined && !SAFE_SUBTYPE.test(String(base.subType)))
      ) {
        rejected++;
        continue;
      }

      if (seen.has(id)) continue;
      seen.add(id);

      const req = base.req ?? {};
      const entry = { id, name, type: base.type };
      if (base.subType) entry.subType = base.subType;
      entry.level = Number(req.level) || 0;
      for (const attr of ["str", "dex", "int"]) {
        if (Number(req[attr]) > 0) entry[attr] = Number(req[attr]);
      }
      if (Number(base.socketLimit) > 0) entry.sockets = Number(base.socketLimit);
      const armour = numbersOf(base.armour);
      const weapon = numbersOf(base.weapon);
      if (armour) entry.armour = armour;
      if (weapon) entry.weapon = weapon;

      bases.push(entry);
      count++;
    }

    console.log(
      `  ${file.padEnd(9)} ${String(count).padStart(4)} bases` +
        `, ${hidden} hidden` +
        (rejected ? `, ${rejected} REJECTED` : ""),
    );
  }

  const json = JSON.stringify({ source: POB2_SOURCE, bases });
  writeFileSync(OUT_PATH, json + "\n");
  console.log(`\nWritten ${(json.length / 1024).toFixed(0)} KB to ${OUT_PATH}`);
  console.log(`${bases.length} bases`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
