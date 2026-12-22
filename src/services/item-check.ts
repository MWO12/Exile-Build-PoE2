/**
 * The item check of P9: compares an item the player copied in the game (`item-text.ts`) with what the
 * build wants on that slot. Free of React and Electron.
 *
 * What the build wants, per slot, comes from (in this order):
 * 1. stat priorities the player keeps in the gear tab (`UserProgress.statPriorities`), for one loadout
 *    or for all of them: required, wanted or ignore, optionally with a minimum;
 * 2. the explicit mods of the PoB2 item in that slot, as "wanted" (their numbers only as a guide);
 * 3. the slot's note from PoB2 or from a `.build` file (`additional_text`), shown as it is.
 * Build-wide goals such as capped resistances need the gear the character wears, which the app does not
 * know; for now the result only sums up the resistances of the item.
 *
 * `effectivePriorities` is the reusable part for the search texts of P10.
 */

import type { Build, PobData, PobItem, StatPriority, StatPriorityLevel, StatPriorityTable, UserProgress } from "@/domain/models";
import { parsePobItemDetailed, sanitizePobNotes } from "@/services/pob-display";
import { getActivePobItemSet, getActivePobTreeSpec } from "@/services/pob-selectors";
import {
  findBaseByName,
  findBaseInLine,
  type ItemBase,
  type ItemMod,
  normalizeStat,
  type ParsedItem,
  parseItemText,
  readStatLine,
  statValue,
} from "@/services/item-text";

/** Scope key of priorities that hold for every loadout. */
export const ALL_LOADOUTS = "all";

/** Slots the gear tab offers priorities for, in PoB2's names. */
export const ITEM_CHECK_SLOTS = [
  "Weapon 1",
  "Weapon 2",
  "Helmet",
  "Body Armour",
  "Gloves",
  "Boots",
  "Amulet",
  "Ring 1",
  "Ring 2",
  "Belt",
  "Flask 1",
  "Flask 2",
  "Charm 1",
  "Charm 2",
  "Charm 3",
  "Jewel",
  "Weapon 1 Swap",
  "Weapon 2 Swap",
] as const;

/** Common stat lines of PoE2, offered while typing a priority. */
export const COMMON_STATS = [
  "+# to maximum Life",
  "#% increased maximum Life",
  "+# to maximum Energy Shield",
  "#% increased Energy Shield",
  "+# to maximum Mana",
  "+# to Spirit",
  "+#% to Fire Resistance",
  "+#% to Cold Resistance",
  "+#% to Lightning Resistance",
  "+#% to Chaos Resistance",
  "+#% to all Elemental Resistances",
  "+# to Strength",
  "+# to Dexterity",
  "+# to Intelligence",
  "+# to all Attributes",
  "#% increased Movement Speed",
  "+# to Level of all Spell Skills",
  "+# to Level of all Minion Skills",
  "+# to Level of all Melee Skills",
  "+# to Level of all Projectile Skills",
  "#% increased Spell Damage",
  "#% increased Cast Speed",
  "#% increased Attack Speed",
  "#% increased Critical Hit Chance",
  "#% increased Physical Damage",
  "+# to Armour",
  "+# to Evasion Rating",
  "#% increased Armour",
  "#% increased Evasion Rating",
  "#% increased Mana Regeneration Rate",
  "# Life Regeneration per second",
  "#% increased Rarity of Items found",
] as const;

const ONE_HAND = ["One Hand Mace", "One Hand Sword", "One Hand Axe", "Wand", "Sceptre", "Dagger", "Claw", "Flail", "Spear"];
const TWO_HAND = ["Two Hand Mace", "Two Hand Sword", "Two Hand Axe", "Bow", "Crossbow", "Staff", "Talisman"];
const OFF_HAND = ["Focus", "Shield", "Quiver"];
const SINGLE_SLOT = ["Helmet", "Body Armour", "Gloves", "Boots", "Amulet", "Belt"];

/**
 * Slots an item of this base type can go into, the usual one first. Swap slots and a third ring
 * count only when the build uses them (see `candidateSlots`).
 */
export function slotsForBaseType(type?: string): string[] {
  if (!type) return [];
  if (SINGLE_SLOT.includes(type)) return [type];
  if (type === "Ring") return ["Ring 1", "Ring 2", "Ring 3"];
  if (ONE_HAND.includes(type)) return ["Weapon 1", "Weapon 2", "Weapon 1 Swap", "Weapon 2 Swap"];
  if (TWO_HAND.includes(type)) return ["Weapon 1", "Weapon 1 Swap"];
  if (OFF_HAND.includes(type)) return ["Weapon 2", "Weapon 2 Swap"];
  if (type === "Flask") return ["Flask 1", "Flask 2"];
  if (type === "Charm") return ["Charm 1", "Charm 2", "Charm 3"];
  if (type === "Jewel") return ["Jewel"];
  return [];
}

// ── Priorities ──

export interface EffectivePriority {
  /** As entered, or the template of the PoB2 mod. */
  stat: string;
  /** `normalizeStat(stat)`. */
  key: string;
  level: StatPriorityLevel;
  min?: number;
  source: "user" | "pob";
  /** User entries: the scope they come from. */
  scope?: string;
  /** PoB2 suggestions: the value on the planned item, a guide only. */
  hint?: number;
}

export interface PobSuggestion {
  stat: string;
  key: string;
  value: number;
}

const EXPLICIT_SOURCES = new Set(["prefix", "suffix", "unknown", "crafted", "fractured", "desecrated"]);

function pobItemInSlot(pob: PobData | undefined, slot: string): PobItem | undefined {
  if (!pob) return undefined;
  const itemSet = getActivePobItemSet(pob);
  return itemSet ? pob.items.find((item) => item.setId === itemSet.id && item.slot === slot) : undefined;
}

/** The explicit mods of the PoB2 item in this slot of the loadout shown, as templates with their value. */
export function pobSuggestions(pob: PobData | undefined, slot: string): PobSuggestion[] {
  const item = pobItemInSlot(pob, slot);
  if (!item) return [];

  const byKey = new Map<string, PobSuggestion>();
  for (const mod of parsePobItemDetailed(item.rawText).mods) {
    if (!EXPLICIT_SOURCES.has(mod.source)) continue;
    const line = readStatLine(mod.text);
    const key = normalizeStat(mod.text);
    if (!key || !/[a-z]/.test(key)) continue;
    const previous = byKey.get(key);
    byKey.set(key, {
      stat: line.template,
      key,
      value: (previous?.value ?? 0) + statValue(line.values),
    });
  }

  return [...byKey.values()];
}

/** The loadout whose priorities apply: the one shown, which follows the level. */
export function priorityScopeOf(build: Build | undefined): string | undefined {
  return getActivePobTreeSpec(build?.pob)?.id;
}

function userEntries(table: StatPriorityTable | undefined, scope: string, slot: string) {
  return (table?.[scope]?.[slot] ?? []).filter((entry) => entry.stat.trim());
}

/**
 * Priorities of one slot: the player's own for this loadout, then those for all loadouts, then the
 * PoB2 item's mods as wanted. A stat is listed once; the first source wins, so an `ignore` of the
 * player silences a PoB2 suggestion.
 */
export function effectivePriorities(
  build: Build | undefined,
  progress: UserProgress | undefined,
  slot: string,
  scope = priorityScopeOf(build),
): EffectivePriority[] {
  const result: EffectivePriority[] = [];
  const seen = new Set<string>();
  const add = (entry: EffectivePriority) => {
    if (!entry.key || seen.has(entry.key)) return;
    seen.add(entry.key);
    result.push(entry);
  };
  const fromUser = (entries: StatPriority[], from: string) => {
    for (const entry of entries) {
      add({
        stat: entry.stat.trim(),
        key: normalizeStat(entry.stat),
        level: entry.level,
        ...(entry.min !== undefined && Number.isFinite(entry.min) && { min: entry.min }),
        source: "user",
        scope: from,
      });
    }
  };

  if (scope && scope !== ALL_LOADOUTS) fromUser(userEntries(progress?.statPriorities, scope, slot), scope);
  fromUser(userEntries(progress?.statPriorities, ALL_LOADOUTS, slot), ALL_LOADOUTS);
  for (const suggestion of pobSuggestions(build?.pob, slot)) {
    add({ stat: suggestion.stat, key: suggestion.key, level: "wanted", source: "pob", hint: suggestion.value });
  }

  return result;
}

/**
 * Whether an item line with this template carries the stat. Equal templates match; a stat typed
 * without numbers ("maximum Life") matches every line that contains it.
 */
export function statMatches(key: string, template: string): boolean {
  return matchesNormalized(key, normalizeStat(template));
}

/** `statMatches` for a line that is normalized already. */
function matchesNormalized(key: string, line: string): boolean {
  if (key === line) return true;
  return !key.includes("#") && key.length >= 3 && line.includes(key);
}

// ── Check ──

export type LineMark = "required" | "wanted" | "ignored";

export interface ItemCheckLine {
  text: string;
  kind: ItemMod["kind"];
  group: number;
  affix?: "prefix" | "suffix";
  tier?: number;
  fractured?: boolean;
  desecrated?: boolean;
  mark?: LineMark;
  /** Index into `stats` of the priority this line meets. */
  stat?: number;
}

export interface ItemCheckStat {
  stat: string;
  level: StatPriorityLevel;
  source: "user" | "pob";
  min?: number;
  hint?: number;
  /** Summed over every line of the item with this stat. */
  value: number;
  present: boolean;
  /** Present and at least `min`. */
  met: boolean;
}

export interface ItemCheckResult {
  status: "ok" | "no-build" | "foreign";
  rarity?: string;
  name?: string;
  baseLine?: string;
  baseName?: string;
  itemClass?: string;
  /** Slot the item was compared with, in PoB2's names. */
  slot?: string;
  /** The loadout whose priorities were used. */
  loadout?: string;
  itemLevel?: number;
  requirements?: { level?: number; str?: number; dex?: number; int?: number };
  playerLevel?: number;
  /** `false` when the item needs a higher level than the character has. */
  levelOk?: boolean;
  /** Base type of the planned item against the copied one, e.g. wand against sceptre. */
  typeCheck?: { planned: string; item: string; ok: boolean };
  lines: ItemCheckLine[];
  stats: ItemCheckStat[];
  counts: { required: number; requiredMet: number; wanted: number; wantedMet: number };
  /** Slot notes from PoB2 or the `.build` file. */
  notes: string[];
  /** Resistances on the item, in percent. */
  resistances?: { fire?: number; cold?: number; lightning?: number; chaos?: number };
  corrupted?: boolean;
  unidentified?: boolean;
  fractured?: boolean;
}

export interface ItemCheckContext {
  build?: Build;
  progress?: UserProgress;
}

type BaseKind = Pick<ItemBase, "type" | "subType">;

/** The data gives quarterstaves the type of caster staves; only the subtype tells them apart. */
const isQuarterstaff = (base: BaseKind) => base.type === "Staff" && base.subType === "Warstaff";

/** Same type of item. Defences of armour and kinds of flasks do not count here. */
export function isSameType(a: BaseKind, b: BaseKind): boolean {
  return a.type === b.type && isQuarterstaff(a) === isQuarterstaff(b);
}

/** The name of a base type, with the defences of armour. */
export function baseTypeLabel(base: BaseKind): string {
  if (isQuarterstaff(base)) return "Quarterstaff";
  return base.subType && !["Life", "Mana"].includes(base.subType) && base.subType !== "Radius"
    ? `${base.type} (${base.subType})`
    : base.type;
}

function describeBase(base: ItemBase | undefined, itemClass: string) {
  return base ? baseTypeLabel(base) : itemClass;
}

const DEFENCES = ["Armour", "Evasion", "Energy Shield"];

/** Weapons must be of the same type; armour pieces should share at least one defence. */
function compareTypes(planned: ItemBase | undefined, item: ParsedItem): ItemCheckResult["typeCheck"] {
  if (!planned || !item.base) return undefined;

  let ok = isSameType(planned, item.base);
  if (ok && planned.subType && item.base.subType) {
    const plannedDefences = DEFENCES.filter((defence) => planned.subType!.split("/").includes(defence));
    const itemDefences = DEFENCES.filter((defence) => item.base!.subType!.split("/").includes(defence));
    if (plannedDefences.length > 0 && itemDefences.length > 0) {
      ok = plannedDefences.some((defence) => itemDefences.includes(defence));
    }
  }

  return { planned: describeBase(planned, ""), item: describeBase(item.base, item.itemClass), ok };
}

function plannedBase(item: PobItem | undefined): ItemBase | undefined {
  if (!item) return undefined;
  return (item.baseType && findBaseByName(item.baseType)) || findBaseInLine(item.title);
}

const RESISTANCE = /^\+?#% to (Fire|Cold|Lightning|Chaos) Resistance$/i;
const TWO_RESISTANCES = /^\+?#% to (Fire|Cold|Lightning|Chaos) and (Fire|Cold|Lightning|Chaos) Resistances$/i;
const ALL_ELEMENTAL = /^\+?#% to all Elemental Resistances$/i;

function sumResistances(mods: ItemMod[]): ItemCheckResult["resistances"] {
  const sums: Record<string, number> = {};
  const add = (element: string, value: number) => {
    const key = element.toLowerCase();
    // Reduced resistances are written "-#%" in the template; they lower the sum.
    sums[key] = (sums[key] ?? 0) + value;
  };

  for (const mod of mods) {
    const sign = mod.template.trim().startsWith("-") ? -1 : 1;
    const value = sign * (mod.values[0] ?? 0);
    const single = mod.template.match(RESISTANCE);
    const pair = mod.template.match(TWO_RESISTANCES);
    if (single) add(single[1], value);
    else if (pair) {
      add(pair[1], value);
      add(pair[2], value);
    } else if (ALL_ELEMENTAL.test(mod.template)) {
      for (const element of ["fire", "cold", "lightning"]) add(element, value);
    }
  }

  return Object.keys(sums).length > 0 ? sums : undefined;
}

function evaluateSlot(item: ParsedItem, priorities: EffectivePriority[]) {
  const stats: ItemCheckStat[] = priorities.map((priority) => ({
    stat: priority.stat,
    level: priority.level,
    source: priority.source,
    ...(priority.min !== undefined && { min: priority.min }),
    ...(priority.hint !== undefined && { hint: priority.hint }),
    value: 0,
    present: false,
    met: false,
  }));

  const lines: ItemCheckLine[] = item.mods.map((mod) => {
    // Once per line, not per priority: a made-up text can have thousands of lines.
    const normalized = normalizeStat(mod.template);
    const index = priorities.findIndex((priority) => matchesNormalized(priority.key, normalized));
    const line: ItemCheckLine = {
      text: mod.text,
      kind: mod.kind,
      group: mod.group,
      ...(mod.affix && { affix: mod.affix }),
      ...(mod.tier !== undefined && { tier: mod.tier }),
      ...(mod.fractured && { fractured: true }),
      ...(mod.desecrated && { desecrated: true }),
    };
    if (index < 0) return line;

    const stat = stats[index];
    stat.present = true;
    stat.value += statValue(mod.values);
    line.stat = index;
    line.mark = stat.level === "ignore" ? "ignored" : stat.level;
    return line;
  });

  for (const stat of stats) {
    stat.value = Math.round(stat.value * 100) / 100;
    stat.met = stat.present && (stat.min === undefined || stat.value >= stat.min);
  }

  const counted = (level: StatPriorityLevel) => stats.filter((stat) => stat.level === level);
  const counts = {
    required: counted("required").length,
    requiredMet: counted("required").filter((stat) => stat.met).length,
    wanted: counted("wanted").length,
    wantedMet: counted("wanted").filter((stat) => stat.met).length,
  };

  return { lines, stats, counts };
}

/** Swap slots and a third ring only when the build has an item or priorities there. */
function candidateSlots(item: ParsedItem, build: Build | undefined, progress: UserProgress | undefined) {
  const slots = slotsForBaseType(item.baseType);
  const isUsed = (slot: string) =>
    Boolean(pobItemInSlot(build?.pob, slot)) ||
    Object.values(progress?.statPriorities ?? {}).some((bySlot) => (bySlot[slot] ?? []).length > 0);

  return slots.filter((slot, index) => index === 0 || (!/Swap$|^Ring 3$/.test(slot) || isUsed(slot)));
}

/**
 * Compares a parsed item with the build. Returns null for items no slot takes (currency, gems,
 * relics), which get no popup.
 */
export function checkItem(item: ParsedItem, { build, progress }: ItemCheckContext): ItemCheckResult | null {
  const slots = candidateSlots(item, build, progress);
  if (slots.length === 0) return null;

  const scope = priorityScopeOf(build);
  const scored = slots.map((slot) => {
    const evaluation = evaluateSlot(item, effectivePriorities(build, progress, slot, scope));
    const { counts } = evaluation;
    // A wand belongs where the build plans a wand, even if the focus slot has more matching stats.
    const planned = plannedBase(pobItemInSlot(build?.pob, slot));
    const typeScore = planned && item.base && isSameType(planned, item.base) ? 5000 : 0;
    const score =
      typeScore +
      counts.requiredMet * 1000 +
      counts.wantedMet * 10 -
      (counts.required - counts.requiredMet) * 100 +
      (counts.required + counts.wanted > 0 ? 1 : 0);
    return { slot, score, ...evaluation };
  });
  const best = scored.reduce((winner, entry) => (entry.score > winner.score ? entry : winner), scored[0]);

  const pob = build?.pob;
  const itemSet = getActivePobItemSet(pob);
  const note = itemSet?.slots.find((slot) => slot.name === best.slot)?.note;
  const playerLevel = progress?.playerLevel;
  const levelNeeded = item.requirements.level;

  return {
    status: build ? "ok" : "no-build",
    rarity: item.rarity,
    ...(item.name && { name: item.name }),
    baseLine: item.baseLine,
    ...(item.base && { baseName: item.base.name }),
    itemClass: item.itemClass,
    slot: best.slot,
    ...(pob && { loadout: getActivePobTreeSpec(pob)?.title }),
    ...(item.itemLevel !== undefined && { itemLevel: item.itemLevel }),
    requirements: item.requirements,
    ...(playerLevel !== undefined && { playerLevel }),
    ...(playerLevel !== undefined && levelNeeded !== undefined && { levelOk: playerLevel >= levelNeeded }),
    ...(pob && { typeCheck: compareTypes(plannedBase(pobItemInSlot(pob, best.slot)), item) }),
    lines: best.lines,
    stats: best.stats,
    counts: best.counts,
    notes: note ? [sanitizePobNotes(note)] : [],
    ...(sumResistances(item.mods) && { resistances: sumResistances(item.mods) }),
    ...(item.corrupted && { corrupted: true }),
    ...(item.unidentified && { unidentified: true }),
    ...(item.mods.some((mod) => mod.fractured) && { fractured: true }),
  };
}

/**
 * From clipboard text to what the popup shows. Null: not an item text, or an item no slot takes.
 * The text is only read here, never kept.
 */
export function checkItemText(text: string, context: ItemCheckContext): ItemCheckResult | null {
  const parsed = parseItemText(text);
  if (parsed.kind === "foreign") return { status: "foreign", lines: [], stats: [], counts: emptyCounts(), notes: [] };
  if (parsed.kind !== "item") return null;
  return checkItem(parsed.item, context);
}

function emptyCounts() {
  return { required: 0, requiredMet: 0, wanted: 0, wantedMet: 0 };
}

/** Replaces the priorities of one slot in one scope. Rows still being typed stay; empty containers go. */
export function setSlotPriorities(
  table: StatPriorityTable | undefined,
  scope: string,
  slot: string,
  entries: StatPriority[],
): StatPriorityTable {
  const next: StatPriorityTable = { ...table, [scope]: { ...table?.[scope] } };
  const kept = entries
    .map((entry) => ({
      stat: entry.stat.slice(0, 200),
      level: entry.level,
      ...(entry.min !== undefined && Number.isFinite(entry.min) && { min: entry.min }),
    }))
    .slice(0, 50);

  if (kept.length > 0) next[scope][slot] = kept;
  else delete next[scope][slot];
  if (Object.keys(next[scope]).length === 0) delete next[scope];

  return next;
}
