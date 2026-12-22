/**
 * Reads the item text Path of Exile 2 puts on the clipboard when the player presses Ctrl+C over an
 * item (P9). Free of Electron and React, so it can be tested with real texts.
 *
 * Two forms exist and both are read:
 * - plain: mod lines only, implicits marked `(implicit)`, rune mods `(rune)`;
 * - advanced (Ctrl+Alt+C, and on some setups plain Ctrl+C): a `{ Prefix Modifier "Name" (Tier: 5) — Tags }`
 *   line before each mod and values with their range, such as `+55(47-71)` or `8(10-8)%`.
 *
 * Only the English client is understood. A text with the same layout in another language is reported
 * as `foreign`, anything else as `none`. Nothing here keeps or logs the text.
 *
 * Written for this project from real texts (fixtures in `__tests__/fixtures/items`); no code was taken
 * from other item parsers.
 */

import basesData from "@/data/poe2/base-items.json";

export type ItemModKind = "implicit" | "enchant" | "rune" | "explicit";

export interface ItemMod {
  /** The line without ranges and markers, as the plain form shows it: `+55 to Armour`. */
  text: string;
  /** Numbers in the line, unsigned: `[55]`, `[7, 8]` for `7 to 8 Physical Thorns damage`. */
  values: number[];
  /** The line with every number replaced by `#`: `+# to Armour`. */
  template: string;
  kind: ItemModKind;
  /** Lines of one modifier share the index; a hybrid prefix gives two lines with one index. */
  group: number;
  /** Advanced form only. */
  affix?: "prefix" | "suffix";
  /** Advanced form only: the affix name, such as `Sanctified`. */
  name?: string;
  tier?: number;
  tags?: string[];
  /** Ranges of `values` in the advanced form, lowest first; null where a number had none. */
  ranges?: Array<[number, number] | null>;
  fractured?: boolean;
  desecrated?: boolean;
  crafted?: boolean;
  unique?: boolean;
}

export interface ItemBase {
  name: string;
  /** `type` of `base-items.json`, e.g. `Body Armour`, `Wand`, `Ring`. */
  type: string;
  /** Defences of armour pieces, e.g. `Armour/Energy Shield`; flask kind (`Life`). */
  subType?: string;
}

export interface ItemRequirements {
  level?: number;
  str?: number;
  dex?: number;
  int?: number;
}

export interface ParsedItem {
  itemClass: string;
  /** As the game writes it: `Normal`, `Magic`, `Rare`, `Unique`, `Currency`, `Gem`, ... */
  rarity: string;
  /** Rare and unique items: their own name. */
  name?: string;
  /** The line naming the base; for magic items the whole name line. */
  baseLine: string;
  /** The base found in `base-items.json` (letter case ignored), if any. */
  base?: ItemBase;
  /** The base's `type`, from the base or else from the item class. */
  baseType?: string;
  itemLevel?: number;
  quality?: number;
  requirements: ItemRequirements;
  sockets?: number;
  /** Lines of the first sections (armour, block, spirit, charges, ...). */
  properties: string[];
  grantedSkills: string[];
  mods: ItemMod[];
  corrupted: boolean;
  unidentified: boolean;
  mirrored: boolean;
  /** The text had `{ … Modifier … }` lines. */
  advanced: boolean;
}

export type ItemTextResult =
  | { kind: "item"; item: ParsedItem }
  /** Laid out like an item text, but not in English. */
  | { kind: "foreign" }
  | { kind: "none" };

const SEPARATOR = "--------";
/** Longer texts are not item texts; this also bounds the work done on any clipboard content. */
export const MAX_ITEM_TEXT_LENGTH = 20_000;

// ── Bases ──

interface BaseEntry {
  name: string;
  type: string;
  subType?: string;
}

const BASES = (basesData as unknown as { bases: BaseEntry[] }).bases;
const BASES_BY_NAME = new Map<string, BaseEntry>();
for (const base of BASES) {
  const key = base.name.toLowerCase();
  if (!BASES_BY_NAME.has(key)) BASES_BY_NAME.set(key, base);
}

/** Words of the longest base name; no longer run can name a base. */
const MAX_BASE_WORDS = Math.max(...BASES.map((base) => base.name.split(/\s+/).length));
/** Words of a name line that are looked at; real ones have fewer, a made-up text can have thousands. */
const MAX_LINE_WORDS = 20;

const toBase = ({ name, type, subType }: BaseEntry): ItemBase => ({ name, type, ...(subType && { subType }) });

/** A base by its exact name, letter case ignored. */
export function findBaseByName(name: string): ItemBase | undefined {
  const entry = BASES_BY_NAME.get(name.trim().toLowerCase());
  return entry && toBase(entry);
}

/**
 * Magic items carry prefix, base and suffix in one line ("Shining Tonal Focus of the Whelpling").
 * Returns the longest run of words that names a base, so "Sapphire Charm" wins over "Sapphire".
 */
export function findBaseInLine(line: string): ItemBase | undefined {
  const words = line.trim().split(/\s+/).filter(Boolean).slice(0, MAX_LINE_WORDS);

  for (let length = Math.min(words.length, MAX_BASE_WORDS); length > 0; length -= 1) {
    for (let start = 0; start + length <= words.length; start += 1) {
      const found = findBaseByName(words.slice(start, start + length).join(" "));
      if (found) return found;
    }
  }

  return undefined;
}

/** Item classes as the game names them (plural) to the `type` of `base-items.json`. */
const CLASS_TO_TYPE: Array<[RegExp, string]> = [
  [/^body armours?$/i, "Body Armour"],
  [/^helmets?$/i, "Helmet"],
  [/^gloves$/i, "Gloves"],
  [/^boots$/i, "Boots"],
  [/^belts?$/i, "Belt"],
  [/^amulets?$/i, "Amulet"],
  [/^rings?$/i, "Ring"],
  [/^wands?$/i, "Wand"],
  [/^sceptres?$/i, "Sceptre"],
  [/^(staves|staff)$/i, "Staff"],
  [/^(quarterstaves|warstaves|quarterstaff)$/i, "Staff"],
  [/^bows?$/i, "Bow"],
  [/^crossbows?$/i, "Crossbow"],
  [/^quivers?$/i, "Quiver"],
  [/^(foci|focus)$/i, "Focus"],
  [/shields?$|bucklers?$/i, "Shield"],
  [/^one hand maces?$/i, "One Hand Mace"],
  [/^two hand maces?$/i, "Two Hand Mace"],
  [/^one hand swords?$/i, "One Hand Sword"],
  [/^two hand swords?$/i, "Two Hand Sword"],
  [/^one hand axes?$/i, "One Hand Axe"],
  [/^two hand axes?$/i, "Two Hand Axe"],
  [/^spears?$/i, "Spear"],
  [/^flails?$/i, "Flail"],
  [/^daggers?$/i, "Dagger"],
  [/^claws?$/i, "Claw"],
  [/^talismans?$/i, "Talisman"],
  [/^traps?$/i, "Trap"],
  [/flasks?$/i, "Flask"],
  [/^charms?$/i, "Charm"],
  [/jewels?$/i, "Jewel"],
];

export function typeOfItemClass(itemClass: string): string | undefined {
  return CLASS_TO_TYPE.find(([pattern]) => pattern.test(itemClass.trim()))?.[1];
}

// ── Lines ──

const NUM = String.raw`\d+(?:\.\d+)?`;
const SIGNED = String.raw`-?\d+(?:\.\d+)?`;
/**
 * In order of appearance: a value with its range (`+55(47-71)`, `8(10-8)`, `3.7(3.1-4)`), a bare range
 * as PoB writes unrolled values (`(4-6)`), or a plain number.
 */
const VALUE_TOKEN = new RegExp(`(${NUM})\\((${SIGNED})-(${SIGNED})\\)|\\((${SIGNED})-(${SIGNED})\\)|(${NUM})`, "g");
const MARKER = /\s*\((implicit|enchant|rune|crafted|fractured|desecrated)\)\s*$/i;

export interface StatLine {
  text: string;
  template: string;
  values: number[];
  ranges: Array<[number, number] | null>;
}

const span = (a: string, b: string): [number, number] => {
  const low = Number(a);
  const high = Number(b);
  return [Math.min(low, high), Math.max(low, high)];
};

/**
 * Splits a mod line into its template and numbers. Ranges of the advanced form are dropped from the
 * text and kept apart. Signs stay in the template (`+#`, `-#`), the values are unsigned. A bare range
 * counts with its middle.
 */
export function readStatLine(line: string): StatLine {
  const source = line.trim().replace(/\s+/g, " ");
  const values: number[] = [];
  const ranges: Array<[number, number] | null> = [];
  let text = "";
  let template = "";
  let last = 0;

  for (const match of source.matchAll(VALUE_TOKEN)) {
    const [whole, value, low, high, bareLow, bareHigh, plain] = match;
    const before = source.slice(last, match.index);
    text += before;
    template += before;
    last = match.index + whole.length;
    template += "#";

    if (value !== undefined) {
      text += value;
      values.push(Number(value));
      ranges.push(span(low, high));
    } else if (bareLow !== undefined) {
      const range = span(bareLow, bareHigh);
      text += whole;
      values.push((range[0] + range[1]) / 2);
      ranges.push(range);
    } else {
      text += plain;
      values.push(Number(plain));
      ranges.push(null);
    }
  }

  const tail = source.slice(last);
  return { text: text + tail, template: template + tail, values, ranges };
}

/** The comparable form of a stat: numbers as `#`, no leading `+`, single spaces, lower case. */
export function normalizeStat(stat: string): string {
  return readStatLine(stat)
    .template.replace(/^\+/, "")
    .replace(/\s*\+#/g, " #")
    .trim()
    .toLowerCase();
}

// ── Sections ──

const isAdvancedHeader = (line: string) => /^\{.*\}$/.test(line);
const isReminder = (line: string) => /^\(.*\)$/.test(line);

/** Text of descriptions and usage hints, which are no mods. */
const DESCRIPTION_START =
  /^(Right click|Right Click|Place into|Used automatically|Shift click|Can only hold|Travel to|Can be used|Use this|Socket this|Drag this|This item can|Combine|Apply|Unidentified)/;

interface AdvancedHeader {
  kind: ItemModKind;
  affix?: "prefix" | "suffix";
  name?: string;
  tier?: number;
  tags?: string[];
  fractured?: boolean;
  desecrated?: boolean;
  crafted?: boolean;
  unique?: boolean;
}

/** `{ Fractured Prefix Modifier "Baronness'" (Tier: 7) — Life }` */
export function readAdvancedHeader(line: string): AdvancedHeader {
  const inner = line.replace(/^\{\s*/, "").replace(/\s*\}$/, "");
  const [head, ...tagParts] = inner.split(/\s+[—–]\s+/);
  const tags = tagParts.join(" — ").split(",").map((tag) => tag.trim()).filter(Boolean);
  const name = head.match(/"([^"]*)"/)?.[1];
  const tier = head.match(/\((?:Tier|Rank):\s*(\d+)\)/i)?.[1];
  const words = head.replace(/"[^"]*"/g, "").replace(/\([^()]*\)/g, "").toLowerCase();
  const kind: ItemModKind = /implicit/.test(words)
    ? "implicit"
    : /enchant/.test(words)
      ? "enchant"
      : /rune|augment/.test(words)
        ? "rune"
        : "explicit";

  return {
    kind,
    ...(/prefix/.test(words) && { affix: "prefix" as const }),
    ...(/suffix/.test(words) && { affix: "suffix" as const }),
    ...(name && { name }),
    ...(tier && { tier: Number(tier) }),
    ...(tags.length > 0 && { tags }),
    ...(/fractured/.test(words) && { fractured: true }),
    ...(/desecrated/.test(words) && { desecrated: true }),
    ...(/crafted/.test(words) && { crafted: true }),
    ...(/unique/.test(words) && { unique: true }),
  };
}

const KEY_VALUE = /^[^:：]{2,40}[:：]\s*\S/;

/**
 * Cheap test for the clipboard watcher: two header lines in `Key: Value` form and at least one
 * separator line. Says nothing about the language.
 */
export function looksLikeItemText(text: string): boolean {
  if (!text || text.length > MAX_ITEM_TEXT_LENGTH) return false;
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  return KEY_VALUE.test(lines[0] ?? "") && KEY_VALUE.test(lines[1] ?? "") && lines.some((line) => line.trim() === SEPARATOR);
}

function splitSections(text: string) {
  const sections: string[][] = [[]];

  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    // Single spaces only: long runs of them make the patterns below slow.
    const line = raw.trim().replace(/\s+/g, " ");
    if (line === SEPARATOR) {
      sections.push([]);
    } else if (line) {
      sections[sections.length - 1].push(line);
    }
  }

  return sections.filter((section) => section.length > 0);
}

function readRequirements(section: string[], into: ItemRequirements) {
  const read = (key: string, value: number) => {
    const name = key.toLowerCase();
    if (name.startsWith("level")) into.level = value;
    else if (name.startsWith("str")) into.str = value;
    else if (name.startsWith("dex")) into.dex = value;
    else if (name.startsWith("int")) into.int = value;
  };

  for (const line of section) {
    // 1.0: "Requires: Level 33, 27 Str, 27 Int"
    const compact = line.match(/^Requires:\s*(.+)$/i);
    if (compact) {
      for (const part of compact[1].split(",")) {
        const levelMatch = part.trim().match(/^Level\s+(\d+)/i);
        const attrMatch = part.trim().match(/^(\d+)\s+(Str|Dex|Int)/i);
        if (levelMatch) read("level", Number(levelMatch[1]));
        else if (attrMatch) read(attrMatch[2], Number(attrMatch[1]));
      }
      continue;
    }
    // Older form: "Requirements:" then "Level: 33", "Str: 27"
    const pair = line.match(/^(Level|Str|Strength|Dex|Dexterity|Int|Intelligence):\s*(\d+)/i);
    if (pair) read(pair[1], Number(pair[2]));
  }
}

const isRequirementSection = (section: string[]) => /^(Requires:|Requirements:)/i.test(section[0]);
const FLAG_LINES = /^(Corrupted|Unidentified|Mirrored|Fractured Item|Split|Unmodifiable|Sanctified)$/i;

function modFromLine(line: string, kind: ItemModKind, group: number, header?: AdvancedHeader): ItemMod {
  const marker = line.match(MARKER)?.[1]?.toLowerCase();
  const clean = line.replace(MARKER, "");
  const { text, template, values, ranges } = readStatLine(clean);
  const markerKind: ItemModKind | undefined =
    marker === "implicit" ? "implicit" : marker === "enchant" ? "enchant" : marker === "rune" ? "rune" : undefined;

  return {
    text,
    values,
    template,
    kind: markerKind ?? header?.kind ?? kind,
    group,
    ...(header?.affix && { affix: header.affix }),
    ...(header?.name && { name: header.name }),
    ...(header?.tier !== undefined && { tier: header.tier }),
    ...(header?.tags && { tags: header.tags }),
    ...(ranges.some(Boolean) && { ranges }),
    ...((header?.fractured || marker === "fractured") && { fractured: true }),
    ...((header?.desecrated || marker === "desecrated") && { desecrated: true }),
    ...((header?.crafted || marker === "crafted") && { crafted: true }),
    ...(header?.unique && { unique: true }),
  };
}

const hasDigit = (section: string[]) => section.some((line) => /\d/.test(line));
const isDescription = (section: string[]) => DESCRIPTION_START.test(section[0]) || /^Note:/i.test(section[0]);

/** Parses one clipboard text. Never throws. */
export function parseItemText(input: string): ItemTextResult {
  if (!looksLikeItemText(input)) return { kind: "none" };

  try {
    return parseLaidOut(input);
  } catch {
    return { kind: "none" };
  }
}

function parseLaidOut(input: string): ItemTextResult {
  const sections = splitSections(input);
  const header = sections[0] ?? [];
  let cursor = 0;
  let itemClass = "";

  if (/^Item Class:/i.test(header[cursor] ?? "")) {
    itemClass = header[cursor].replace(/^Item Class:\s*/i, "");
    cursor += 1;
  }

  if (!/^Rarity:/i.test(header[cursor] ?? "")) {
    // Same layout in another language ("Gegenstandsklasse: …", "Seltenheit: …").
    return KEY_VALUE.test(header[0] ?? "") ? { kind: "foreign" } : { kind: "none" };
  }

  const rarity = header[cursor].replace(/^Rarity:\s*/i, "").trim();
  cursor += 1;
  const names = header.slice(cursor);
  if (names.length === 0) return { kind: "none" };

  const item: ParsedItem = {
    itemClass,
    rarity,
    baseLine: names[names.length - 1],
    requirements: {},
    properties: [],
    grantedSkills: [],
    mods: [],
    corrupted: false,
    unidentified: false,
    mirrored: false,
    advanced: false,
  };

  if (names.length >= 2) item.name = names[0];
  const isMagic = /^magic$/i.test(rarity);
  item.base = isMagic
    ? findBaseInLine(item.baseLine)
    : findBaseByName(item.baseLine.replace(/^Superior\s+/i, "")) ?? (names.length === 1 ? findBaseInLine(item.baseLine) : undefined);
  item.baseType = item.base?.type ?? typeOfItemClass(itemClass);

  const rest = sections.slice(1);
  const levelIndex = rest.findIndex((section) => section.some((line) => /^Item Level:/i.test(line)));
  const isStackable = /^(currency|gem)$/i.test(rarity) || /(?:currency|gems?)$/i.test(itemClass);
  const modSections: Array<{ lines: string[]; marked?: ItemModKind }> = [];
  let group = 0;

  rest.forEach((section, index) => {
    if (section.every((line) => FLAG_LINES.test(line))) {
      for (const line of section) {
        if (/^corrupted$/i.test(line)) item.corrupted = true;
        if (/^unidentified$/i.test(line)) item.unidentified = true;
        if (/^mirrored$/i.test(line)) item.mirrored = true;
      }
      return;
    }

    if (isRequirementSection(section)) {
      readRequirements(section, item.requirements);
      return;
    }

    if (section.length === 1 && /^Sockets:/i.test(section[0])) {
      item.sockets = section[0].replace(/^Sockets:\s*/i, "").trim().split(/[\s-]+/).filter(Boolean).length;
      return;
    }

    if (section.some((line) => /^Item Level:/i.test(line))) {
      for (const line of section) {
        const level = line.match(/^Item Level:\s*(\d+)/i);
        if (level) item.itemLevel = Number(level[1]);
      }
      return;
    }

    if (section.every((line) => /^Grants Skill:/i.test(line))) {
      item.grantedSkills.push(...section.map((line) => line.replace(/^Grants Skill:\s*/i, "")));
      return;
    }

    // Properties sit before the item level; stackables have none.
    if (levelIndex < 0 ? index === 0 || isStackable : index < levelIndex) {
      item.properties.push(...section);
      const quality = section.map((line) => line.match(/^Quality:\s*\+?(\d+)%/i)).find(Boolean);
      if (quality) item.quality = Number(quality[1]);
      return;
    }

    if (isStackable || isDescription(section)) return;

    if (section.some(isAdvancedHeader)) {
      item.advanced = true;
      let current: AdvancedHeader | undefined;

      for (const line of section) {
        if (isAdvancedHeader(line)) {
          current = readAdvancedHeader(line);
          group += 1;
          continue;
        }
        if (isReminder(line)) continue;
        item.mods.push(modFromLine(line, current?.kind ?? "explicit", group, current));
      }
      return;
    }

    const markers = section.map((line) => line.match(MARKER)?.[1]?.toLowerCase());
    if (markers.every((marker) => marker === "rune" || marker === "enchant")) {
      for (const line of section) item.mods.push(modFromLine(line, "rune", ++group));
      return;
    }
    if (markers.every((marker) => marker === "implicit")) {
      modSections.push({ lines: section, marked: "implicit" });
      return;
    }

    modSections.push({ lines: section });
  });

  // A unique's last section without numbers, after its mods, is its flavour text.
  const hasModsBefore = modSections.length > 1 || item.mods.length > 0;
  if (/^unique$/i.test(rarity) && hasModsBefore && !hasDigit(modSections[modSections.length - 1]?.lines ?? ["0"])) {
    modSections.pop();
  }

  // Unmarked sections in the plain form: the last one holds the explicit mods, any before it implicits.
  const unmarked = modSections.filter((section) => !section.marked);
  for (const section of modSections) {
    const kind: ItemModKind =
      section.marked ?? (unmarked.length > 1 && section !== unmarked[unmarked.length - 1] ? "implicit" : "explicit");
    for (const line of section.lines) {
      if (isReminder(line)) continue;
      item.mods.push(modFromLine(line, kind, ++group));
    }
  }

  return { kind: "item", item };
}

/** Value used to compare a stat with a minimum: one number as it is, `# to #` as the average. */
export function statValue(values: number[]): number {
  if (values.length === 0) return 0;
  if (values.length === 2) return (values[0] + values[1]) / 2;
  return values[0];
}
