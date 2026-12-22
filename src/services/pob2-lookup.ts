/**
 * Looks up gems and item bases of a PoB2 export in the generated PoE2 data
 * (`src/data/poe2/`). The importer must keep working for anything that is missing
 * there, so every lookup has a fallback or returns `undefined`.
 */

import type { GemColor } from "@/domain/models";
import basesData from "@/data/poe2/base-items.json";
import gemsData from "@/data/poe2/gems.json";

interface GemEntry {
  id: string;
  attr: string;
  meta?: boolean;
}

interface GemInfo {
  isSupport: boolean;
  isMeta: boolean;
  color?: GemColor;
}

const { actives, supports, items } = gemsData as unknown as {
  actives: Record<string, GemEntry>;
  supports: Record<string, GemEntry>;
  items: Record<string, [name: string, skillId: string]>;
};

const ATTR_TO_COLOR: Record<string, GemColor> = { str: "red", dex: "green", int: "blue", none: "white" };

const GEMS_BY_SKILL_ID = new Map<string, GemInfo>();

for (const [table, isSupport] of [[actives, false], [supports, true]] as const) {
  for (const entry of Object.values(table)) {
    GEMS_BY_SKILL_ID.set(entry.id, {
      isSupport,
      isMeta: Boolean(entry.meta),
      color: ATTR_TO_COLOR[entry.attr],
    });
  }
}

/**
 * `skillId` is PoB's skill id and the key of the generated data. Skills granted by
 * items have ids of their own (`WeaponGrantedChaosboltPlayer`), so fall back to the
 * name. An active skill and a support can share a name ("Unleash"), hence the kind is
 * read from the ids first and never from the name.
 */
export function lookupGem(skillId: string, gemId: string, name: string): GemInfo {
  const exact = GEMS_BY_SKILL_ID.get(skillId);

  if (exact) {
    return exact;
  }

  const isSupport = /Support/.test(gemId.split("/").at(-1) ?? "") || /Support/.test(skillId);
  const table = isSupport ? supports : actives;
  const byName = Object.hasOwn(table, name) ? table[name] : undefined;

  return {
    isSupport,
    isMeta: Boolean(byName?.meta),
    color: byName ? ATTR_TO_COLOR[byName.attr] : undefined,
  };
}

// The folder in front of the id is spelled in three ways, the last part is unique.
const GEM_ITEMS = new Map(Object.entries(items).map(([id, item]) => [id.toLowerCase(), item]));

/** Name and skill id of a gem by its game id (`Metadata/Items/Gems/SkillGemVolcano`). */
export function lookupGemItem(gemId: string) {
  const [name, skillId] = GEM_ITEMS.get(gemId.split("/").at(-1)!.toLowerCase()) ?? [];
  return name && skillId ? { name, skillId } : undefined;
}

const BASE_NAMES = new Set(
  (basesData as unknown as { bases: Array<{ name: string }> }).bases.map((base) => base.name),
);

/** Words of a name that are looked at; item names have fewer than ten. */
const MAX_NAME_WORDS = 20;
const MAX_BASE_WORDS = Math.max(...[...BASE_NAMES].map((base) => base.split(" ").length));

/**
 * Magic items carry prefix, base and suffix in one line ("Seething Ultimate Life Flask
 * of the Foliage"). Returns the longest run of words that is a known base.
 */
export function findBaseInName(name: string): string | undefined {
  const words = name.trim().split(/\s+/, MAX_NAME_WORDS).filter(Boolean);

  for (let length = Math.min(words.length, MAX_BASE_WORDS); length > 0; length -= 1) {
    for (let start = 0; start + length <= words.length; start += 1) {
      const candidate = words.slice(start, start + length).join(" ");

      if (BASE_NAMES.has(candidate)) {
        return candidate;
      }
    }
  }

  return undefined;
}
