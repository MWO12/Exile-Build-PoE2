/**
 * P10: search texts for the game's stash and vendor search (Ctrl+F in game, then paste). The app only
 * generates them; the player copies one and pastes it. Free of React, Electron and i18n: entries carry
 * what they are about (kind, slots, stats), the views write the sentence.
 *
 * Sources, in this order:
 * 1. the stat priorities of P9 (`effectivePriorities`): per slot, one text with every required stat
 *    (a space between quoted phrases is AND), then one that adds "any of the wanted stats" (`|` is OR
 *    inside one quoted group). Ignored stats never appear;
 * 2. the base types of the planned weapons, off-hands and armour: the names of the bases that fit the
 *    character's level, one OR group (a short word like "bow" would also hit crossbows, so names are used);
 * 3. general levelling patterns (movement speed, skill levels, ...);
 * 4. texts the player saved, per build or for every build.
 *
 * Rules of the search (HANDOFF.md, "Markup and in-game search"): case-insensitive, `"..."` groups a
 * phrase, a space between groups is AND, `|` is OR, `!` negates, a regex subset works. Texts built here
 * never contain the characters the search reads as syntax inside a phrase, so nothing needs escaping
 * on the player's side; the one place that can hold them, a stat line the player typed, is cut there.
 *
 * Length: one search takes `maxLength` characters (250 since patch 0.5.0, a setting). An OR list is
 * split into numbered texts, which is safe: the player runs them one after another and gets the union.
 * An AND list cannot be split without changing its meaning, so the later groups are left out and the
 * entry says so (`truncated`). The output depends only on the input: no clock, no randomness.
 */

import baseData from "@/data/poe2/base-items.json";
import type { Build, CustomSearch, SearchTextSettings, PobItem, UserProgress } from "@/domain/models";
import { baseTypeLabel, effectivePriorities, isSameType, ITEM_CHECK_SLOTS, type EffectivePriority } from "@/services/item-check";
import { findBaseByName, findBaseInLine } from "@/services/item-text";
import { SEARCH_MAX_LENGTH, SYNTAX } from "@/services/passive-search";
import { getActivePobItemSet } from "@/services/pob-selectors";

export const SEARCH_LENGTH_RANGE = { min: 20, max: 250 } as const;
/** Most entries the generator makes from priorities, so a long build does not drown the list. */
export const MAX_GENERATED = 40;
export const MAX_CUSTOM_LENGTH = 1000;
export const MAX_CUSTOM_LABEL = 60;
export const MAX_CUSTOM_PER_SCOPE = 50;

export type SearchKind = "required" | "wanted" | "base" | "leveling" | "custom";

export interface SearchEntry {
  /** Stable across runs for the same input; the cursor of the hotkey remembers it. */
  id: string;
  kind: SearchKind;
  /** What to paste. */
  text: string;
  /** PoB2 slot names the text is for (priorities, bases). */
  slots?: string[];
  /** Stat lines it looks for, as the priorities name them; for `wanted`, any one of them. */
  stats?: string[];
  /** `wanted` texts: the required stats that must be on the item as well. */
  required?: string[];
  /** Base type, for `base` entries. */
  baseType?: string;
  /** Pattern id, for `leveling` entries. */
  pattern?: string;
  /** Custom entries: the player's name and where it is kept. */
  label?: string;
  scope?: "build" | "global";
  /** Texts of one search that did not fit in one: "2 of 3". */
  part?: { index: number; total: number };
  /** Groups were left out to fit the length. */
  truncated?: boolean;
  /** A saved text longer than the limit; it is shown, not changed. */
  overLimit?: boolean;
}

export type SearchSettings = SearchTextSettings;

export const DEFAULT_SEARCH_SETTINGS: SearchSettings = { maxLength: SEARCH_MAX_LENGTH, custom: [] };

export function clampSearchLength(value: unknown): number {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) return SEARCH_MAX_LENGTH;
  return Math.min(SEARCH_LENGTH_RANGE.max, Math.max(SEARCH_LENGTH_RANGE.min, number));
}

function normalizeCustom(candidate: unknown): CustomSearch[] {
  if (!Array.isArray(candidate)) return [];
  const seen = new Set<string>();
  const result: CustomSearch[] = [];

  for (const entry of candidate) {
    if (!entry || typeof entry !== "object") continue;
    const { id, label, text } = entry as Partial<CustomSearch>;
    if (typeof id !== "string" || !id || seen.has(id) || typeof text !== "string" || !text.trim()) continue;
    seen.add(id);
    result.push({
      id,
      label: typeof label === "string" ? label.slice(0, MAX_CUSTOM_LABEL) : "",
      text: text.slice(0, MAX_CUSTOM_LENGTH),
    });
    if (result.length >= MAX_CUSTOM_PER_SCOPE) break;
  }

  return result;
}

export function normalizeSearchCustom(candidate: unknown) {
  return normalizeCustom(candidate);
}

export function normalizeSearchSettings(candidate?: Partial<SearchSettings>): SearchSettings {
  return {
    maxLength: clampSearchLength(candidate?.maxLength ?? SEARCH_MAX_LENGTH),
    custom: normalizeCustom(candidate?.custom),
    ...(typeof candidate?.lastId === "string" && candidate.lastId && { lastId: candidate.lastId }),
  };
}

// ── Phrases and groups ──

/** Where a stat line is cut: search syntax and regex characters, and the places a number goes. */
const PIECE_BREAK = new RegExp(`(?:${SYNTAX.source})|[#%\\d]+`);
const MIN_PHRASE = 4;

/**
 * The part of a stat line to search for: the longest run between numbers and syntax characters.
 * "+# to maximum Life" gives "to maximum Life", which leaves out "increased maximum Life".
 * Undefined when nothing usable is left.
 */
export function statPhrase(stat: string): string | undefined {
  const pieces = stat
    .split(PIECE_BREAK)
    .map((piece) => piece.replace(/\s+/g, " ").trim())
    .filter((piece) => piece.length >= MIN_PHRASE);
  if (pieces.length === 0) return undefined;

  // Longest first; the first one wins a tie, so the line's own order decides.
  return pieces.reduce((best, piece) => (piece.length > best.length ? piece : best));
}

/** One quoted group; several phrases are alternatives. */
export function group(phrases: string[]): string {
  return `"${phrases.join("|")}"`;
}

export interface Fitted {
  /** The texts, each at most `maxLength`; one for an AND list, several when an OR list was split. */
  texts: string[];
  /** AND groups were left out. */
  truncated: boolean;
  /** Alternatives that could not fit even alone. */
  dropped: number;
}

/**
 * Builds `<and groups> "<alt|alt|...>"` within `maxLength`. The OR list is split over several texts
 * (the union of the results equals the search without a limit); the AND groups are kept from the
 * front until they no longer fit with at least one alternative. Without alternatives the AND groups
 * make one text, cut the same way.
 */
export function fitSearch(andGroups: string[], alternatives: string[], maxLength: number): Fitted {
  let kept = [...andGroups];
  const smallest = alternatives.length > 0 ? Math.min(...alternatives.map((alt) => group([alt]).length)) : 0;
  const join = (parts: string[]) => parts.join(" ");

  // Keep the AND part short enough for at least the shortest alternative.
  while (kept.length > 0 && join([...kept, ...(smallest ? ["x".repeat(smallest)] : [])]).length > maxLength) kept.pop();
  const truncated = kept.length < andGroups.length;
  const prefix = kept.length > 0 ? `${join(kept)} ` : "";

  if (alternatives.length === 0) return { texts: kept.length > 0 ? [join(kept)] : [], truncated, dropped: 0 };

  const texts: string[] = [];
  let dropped = 0;
  let current: string[] = [];

  const flush = () => {
    if (current.length > 0) texts.push(`${prefix}${group(current)}`);
    current = [];
  };

  for (const alternative of alternatives) {
    if (`${prefix}${group([alternative])}`.length > maxLength) {
      dropped += 1;
      continue;
    }
    if (`${prefix}${group([...current, alternative])}`.length > maxLength) flush();
    current.push(alternative);
  }
  flush();

  return { texts, truncated, dropped };
}

// ── Stat priorities ──

interface Collected {
  text: string;
  kind: "required" | "wanted";
  slots: string[];
  stats: string[];
  required: string[];
  truncated: boolean;
}

function phrasesOf(entries: EffectivePriority[]) {
  const seen = new Set<string>();
  const result: Array<{ phrase: string; stat: string }> = [];

  for (const entry of entries) {
    const phrase = statPhrase(entry.stat);
    if (!phrase || seen.has(phrase.toLowerCase())) continue;
    seen.add(phrase.toLowerCase());
    result.push({ phrase, stat: entry.stat });
  }

  return result;
}

function priorityEntries(build: Build | undefined, progress: UserProgress | undefined, maxLength: number): SearchEntry[] {
  const collected = new Map<string, Collected>();

  for (const slot of ITEM_CHECK_SLOTS) {
    const priorities = effectivePriorities(build, progress, slot);
    const required = phrasesOf(priorities.filter((entry) => entry.level === "required"));
    const wanted = phrasesOf(priorities.filter((entry) => entry.level === "wanted"));
    const requiredGroups = required.map(({ phrase }) => group([phrase]));
    const add = (kind: Collected["kind"], fitted: Fitted, stats: string[], and: string[] = []) => {
      for (const text of fitted.texts) {
        const key = `${kind}\n${text}`;
        const known = collected.get(key);
        if (known) known.slots.push(slot);
        else collected.set(key, { text, kind, slots: [slot], stats, required: and, truncated: fitted.truncated });
      }
    };

    if (required.length > 0) {
      add("required", fitSearch(requiredGroups, [], maxLength), required.map(({ stat }) => stat));
    }
    if (wanted.length > 0) {
      add(
        "wanted",
        fitSearch(requiredGroups, wanted.map(({ phrase }) => phrase), maxLength),
        wanted.map(({ stat }) => stat),
        required.map(({ stat }) => stat),
      );
    }
  }

  // Texts of one slot set that came out in several parts are numbered per (kind, slots, stats).
  const entries: SearchEntry[] = [];
  const families = new Map<string, Collected[]>();
  for (const item of collected.values()) {
    const family = `${item.kind}|${item.slots.join(",")}|${item.stats.join(",")}|${item.required.join(",")}`;
    families.set(family, [...(families.get(family) ?? []), item]);
  }

  for (const [family, parts] of families) {
    parts.forEach((part, index) => {
      entries.push({
        id: `${part.kind}:${part.slots.join("+")}:${index + 1}:${shortHash(family)}`,
        kind: part.kind,
        text: part.text,
        slots: part.slots,
        stats: part.stats,
        ...(part.kind === "wanted" && part.required.length > 0 && { required: part.required }),
        ...(parts.length > 1 && { part: { index: index + 1, total: parts.length } }),
        ...(part.truncated && { truncated: true }),
      });
    });
  }

  return entries;
}

/** Short stable fingerprint for ids; not for security. */
export function shortHash(text: string): string {
  let hash = 5381;
  for (let index = 0; index < text.length; index += 1) hash = ((hash * 33) ^ text.charCodeAt(index)) >>> 0;
  return hash.toString(36);
}

// ── Base types ──

interface RawBase {
  name: string;
  type: string;
  subType?: string;
  level: number;
}

const BASES = (baseData as { bases: RawBase[] }).bases;
/** Slots whose base is worth searching: what the character holds and wears, not jewellery or flasks. */
const BASE_SLOT = /^(Weapon \d|Helmet|Body Armour|Gloves|Boots)( Swap)?$/;
/** Bases below this many levels under the character are no longer an upgrade. */
const LEVEL_BELOW = 14;
const LEVEL_ABOVE = 2;
/** Most names of one base type; a short list is easier to use than a complete one. */
const MAX_BASE_NAMES = 24;

function plannedBase(item: PobItem) {
  return (item.baseType && findBaseByName(item.baseType)) || findBaseInLine(item.title);
}

/**
 * Names of the bases of one type around the character's level, highest requirement first. Without a
 * subtype armour of any defence counts, and `Staff` means caster staves. The lower bound stops at the
 * highest base there is, so a high-level character still gets the best ones.
 */
export function baseNames(type: string, subType: string | undefined, level: number): string[] {
  const ofType = BASES.filter(
    (base) =>
      isSameType(base, { type, subType }) && (!subType || base.subType === subType) && !/^Runeforged /.test(base.name),
  );
  const highest = ofType.reduce((max, base) => Math.max(max, base.level), 0);
  const lowest = Math.min(level, highest) - LEVEL_BELOW;
  const near = ofType.filter((base) => base.level <= level + LEVEL_ABOVE && base.level >= lowest);
  const names = [...new Set(near.sort((a, b) => b.level - a.level || a.name.localeCompare(b.name)).map((base) => base.name))];
  return names.slice(0, MAX_BASE_NAMES);
}

function baseEntries(build: Build | undefined, progress: UserProgress | undefined, maxLength: number): SearchEntry[] {
  const pob = build?.pob;
  const itemSet = getActivePobItemSet(pob);
  if (!pob || !itemSet) return [];

  const level = progress?.playerLevel ?? 1;
  const wanted = new Map<string, { type: string; subType?: string; slots: string[] }>();

  for (const item of pob.items.filter((entry) => entry.setId === itemSet.id && entry.slot && BASE_SLOT.test(entry.slot))) {
    const base = plannedBase(item);
    if (!base) continue;
    // Defences matter for armour; a weapon has none, but staves and quarterstaves differ only here.
    const subType = ["Helmet", "Body Armour", "Gloves", "Boots", "Shield", "Staff"].includes(base.type) ? base.subType : undefined;
    const key = `${base.type}|${subType ?? ""}`;
    const known = wanted.get(key);
    if (known) known.slots.push(item.slot!);
    else wanted.set(key, { type: base.type, ...(subType && { subType }), slots: [item.slot!] });
  }

  const entries: SearchEntry[] = [];
  for (const [key, { type, subType, slots }] of [...wanted].sort(([a], [b]) => a.localeCompare(b))) {
    const names = baseNames(type, subType, level);
    if (names.length === 0) continue;

    const { texts } = fitSearch([], names, maxLength);
    texts.forEach((text, index) => {
      entries.push({
        id: `base:${key}:${index + 1}`,
        kind: "base",
        text,
        slots: [...new Set(slots)].sort((a, b) => ITEM_CHECK_SLOTS.indexOf(a as never) - ITEM_CHECK_SLOTS.indexOf(b as never)),
        baseType: baseTypeLabel({ type, subType }),
        ...(texts.length > 1 && { part: { index: index + 1, total: texts.length } }),
      });
    });
  }

  return entries;
}

// ── General levelling patterns ──

/** Phrases taken from the game's own stat lines; the text of each is shown in the list. */
export const LEVELING_PATTERNS: ReadonlyArray<{ id: string; phrase: string }> = [
  { id: "movementSpeed", phrase: "increased Movement Speed" },
  { id: "skillLevels", phrase: "to Level of all" },
  { id: "spirit", phrase: "to Spirit" },
  { id: "allResistances", phrase: "to all Elemental Resistances" },
  { id: "maxLife", phrase: "to maximum Life" },
];

function levelingEntries(maxLength: number): SearchEntry[] {
  return LEVELING_PATTERNS.map(({ id, phrase }) => ({
    id: `leveling:${id}`,
    kind: "leveling" as const,
    text: group([phrase]),
    pattern: id,
  })).filter((entry) => entry.text.length <= maxLength);
}

// ── Custom ──

function customEntries(custom: CustomSearch[] | undefined, scope: "build" | "global", maxLength: number): SearchEntry[] {
  return (custom ?? []).map((entry) => ({
    id: `custom:${scope}:${entry.id}`,
    kind: "custom" as const,
    text: entry.text,
    label: entry.label,
    scope,
    ...(entry.text.length > maxLength && { overLimit: true }),
  }));
}

// ── Everything ──

export interface SearchContext {
  build?: Build;
  progress?: UserProgress;
  settings?: Pick<SearchSettings, "maxLength" | "custom">;
}

/** The ordered list the views show and the hotkey walks through. */
export function generateSearchEntries({ build, progress, settings }: SearchContext): SearchEntry[] {
  const maxLength = clampSearchLength(settings?.maxLength ?? SEARCH_MAX_LENGTH);

  return [
    ...priorityEntries(build, progress, maxLength).slice(0, MAX_GENERATED),
    ...baseEntries(build, progress, maxLength),
    ...levelingEntries(maxLength),
    ...customEntries(progress?.customSearches, "build", maxLength),
    ...customEntries(settings?.custom, "global", maxLength),
  ];
}

/** The entry after the one copied last, around to the first; the first when none was copied or it is gone. */
export function nextEntry(entries: SearchEntry[], lastId?: string): SearchEntry | undefined {
  if (entries.length === 0) return undefined;
  const index = lastId ? entries.findIndex((entry) => entry.id === lastId) : -1;
  return entries[(index + 1) % entries.length];
}
