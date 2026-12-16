/**
 * View models for imported PoB2 builds: resolves passive ids against the bundled tree and
 * sorts skills and gear the way the PoE2 views show them. No React, no i18n.
 */

import type { PobData, PobGem, PobItem, PobItemSet, PobSkillGroup, PobTreeSpec } from "@/domain/models";
import treeData from "@/data/poe2/tree.json";

// ── Passives ──

interface TreeNode {
  n: string;
  k: string;
  s?: string[];
  a?: string;
  v?: Record<string, { n: string; s?: string[] }>;
  op?: Array<{ eid: number; n: string; s?: string[] }>;
  mc?: "parent" | "option" | "variant";
  free?: 1;
}

const { source, attributeOptions, nodes: TREE_NODES } = treeData as unknown as {
  source: { treeVersion: string };
  /** Strength, Dexterity, Intelligence. */
  attributeOptions: Array<{ n: string; s: string[] }>;
  nodes: Record<string, TreeNode | undefined>;
};

/** Version of the bundled tree. Names and stats always come from it, also for older builds. */
export const BUNDLED_TREE_VERSION = source.treeVersion;

export interface PassiveEntry {
  id: number;
  name: string;
  stats: string[];
  /** Not allocated in the loadout before this one. */
  isNew: boolean;
}

export interface PassiveOverview {
  /** Points as the game counts them: both weapon sets share the same points. */
  points: number;
  ascendancyPoints: number;
  weaponSetPoints: number;
  /** `open`: attribute passives the build leaves to the player, absent when there are none. */
  attributes?: { str: number; dex: number; int: number; open?: number };
  keystones: PassiveEntry[];
  ascendancy: PassiveEntry[];
  notables: PassiveEntry[];
  /** Keystones and notables that only count while this weapon set is active. */
  weaponSets: Array<{ set: number; entries: PassiveEntry[] }>;
  /** Keystones and notables of the loadout before this one that are gone here. */
  removed: string[];
  /** Ids the bundled tree does not know (passives removed since the build was made). */
  unknown: number;
}

function isPoint(node: TreeNode) {
  return node.k !== "classStart" && node.k !== "ascStart" && node.k !== "image" && !node.free;
}

/** Worth naming: keystones, notables and the choices of multiple-choice ascendancy passives. */
function isHighlight(node: TreeNode) {
  return node.k === "keystone" || node.k === "notable" || node.mc === "option";
}

/** What a multiple-choice passive is set to. */
export function getChosenOption(id: number, spec: PobTreeSpec) {
  return TREE_NODES[id]?.op?.find((option) => option.eid === spec.variantNodes?.[id]);
}

/** What a "+5 to any attribute" passive is set to. */
function getChosenAttribute(id: number, { attributeNodes }: PobTreeSpec) {
  const index = (["str", "dex", "int"] as const).findIndex((attribute) => attributeNodes?.[attribute].includes(id));
  return attributeOptions[index];
}

/** Name and stats of a passive as this loadout has it: its choices and the variant of its class or ascendancy. */
export function describePassive(id: number, spec: PobTreeSpec) {
  const node = TREE_NODES[id];
  return node && describeNode(node, id, spec);
}

function describeNode(node: TreeNode, id: number, spec: PobTreeSpec) {
  const shown =
    getChosenOption(id, spec) ??
    getChosenAttribute(id, spec) ??
    node.v?.[spec.ascendancy ?? ""] ??
    node.v?.[spec.className ?? ""] ??
    node;

  // One entry can hold several lines ("...\nEnergy Shield does not Recharge").
  return { name: shown.n, stats: (shown.s ?? []).flatMap((line) => line.split("\n")) };
}

export function describePassives(spec: PobTreeSpec, previous?: PobTreeSpec): PassiveOverview {
  const setOf = new Map(
    Object.entries(spec.weaponSetNodes ?? {}).flatMap(([set, ids]) => ids.map((id) => [id, Number(set)] as const)),
  );
  const before = new Set(previous?.nodes);
  const now = new Set(spec.nodes);
  const bySet = new Map<number, PassiveEntry[]>();
  const pointsPerSet = new Map<number, number>();
  const overview: PassiveOverview = {
    points: 0,
    ascendancyPoints: 0,
    weaponSetPoints: 0,
    keystones: [],
    ascendancy: [],
    notables: [],
    weaponSets: [],
    removed: [],
    unknown: 0,
  };

  for (const id of now) {
    const node = TREE_NODES[id];

    if (!node) {
      overview.unknown += 1;
      continue;
    }

    const set = setOf.get(id);

    if (isPoint(node)) {
      if (node.a) overview.ascendancyPoints += 1;
      else if (set) pointsPerSet.set(set, (pointsPerSet.get(set) ?? 0) + 1);
      else overview.points += 1;
    }

    if (!isHighlight(node)) continue;

    const entry = { id, ...describeNode(node, id, spec), isNew: Boolean(previous) && !before.has(id) };

    if (node.a) overview.ascendancy.push(entry);
    else if (set) bySet.set(set, [...(bySet.get(set) ?? []), entry]);
    else if (node.k === "keystone") overview.keystones.push(entry);
    else overview.notables.push(entry);
  }

  overview.weaponSetPoints = Math.max(0, ...pointsPerSet.values());
  overview.points += overview.weaponSetPoints;
  overview.weaponSets = [...bySet.entries()]
    .sort(([left], [right]) => left - right)
    .map(([set, entries]) => ({ set, entries: sortEntries(entries) }));
  overview.notables = sortEntries(overview.notables);
  overview.keystones = sortEntries(overview.keystones);

  if (previous) {
    overview.removed = [...before]
      .filter((id) => !now.has(id))
      .flatMap((id) => {
        const node = TREE_NODES[id];
        return node && isHighlight(node) ? [describeNode(node, id, previous).name] : [];
      })
      .sort((left, right) => left.localeCompare(right));
  }

  if (spec.attributeNodes) {
    const { str, dex, int } = spec.attributeNodes;
    const chosen = new Set([...str, ...dex, ...int]);
    const open = [...now].filter((id) => TREE_NODES[id]?.k === "attribute" && !chosen.has(id)).length;
    overview.attributes = { str: str.length, dex: dex.length, int: int.length, ...(open > 0 && { open }) };
  }

  return overview;
}

export interface AllocationOrder {
  /** 0 for the passives that always count, otherwise the weapon set, which has steps of its own. */
  set: number;
  /** Steps that lead to a passive worth naming. The last entry can be without a name. */
  legs: Array<{ from: number; to: number; name?: string }>;
}

/** The order the author takes the passives in, if the build has one. */
export function describeOrder(spec: PobTreeSpec): AllocationOrder[] {
  const setOf = new Map(
    Object.entries(spec.weaponSetNodes ?? {}).flatMap(([set, ids]) => ids.map((id) => [id, Number(set)] as const)),
  );
  const bySet = new Map<number, Array<[step: number, id: number]>>();

  for (const [key, step] of Object.entries(spec.allocationSteps ?? {})) {
    const id = Number(key);
    // A stored build can name passives that a newer bundled tree no longer has.
    if (!TREE_NODES[id]) continue;
    const set = setOf.get(id) ?? 0;
    if (!bySet.has(set)) bySet.set(set, []);
    bySet.get(set)!.push([step, id]);
  }

  return [...bySet]
    .sort(([left], [right]) => left - right)
    .map(([set, steps]) => {
      const legs: AllocationOrder["legs"] = [];
      let from: number | undefined;

      steps.sort(([left], [right]) => left - right);
      for (const [index, [step, id]] of steps.entries()) {
        const node = TREE_NODES[id]!;
        const named = isHighlight(node);

        from ??= step;
        if (!named && index < steps.length - 1) continue;
        legs.push({ from, to: step, name: named ? describeNode(node, id, spec).name : undefined });
        from = undefined;
      }

      return { set, legs };
    });
}

/** What is new in this loadout comes first, then by name. */
function sortEntries(entries: PassiveEntry[]) {
  return [...entries].sort(
    (left, right) => Number(right.isNew) - Number(left.isNew) || left.name.localeCompare(right.name),
  );
}

/** The loadout listed before this one, which is how authors order their progression. */
export function getPreviousTreeSpec(pob: PobData, spec: PobTreeSpec) {
  const previous = pob.treeSpecs[pob.treeSpecs.indexOf(spec) - 1];
  return previous?.className === spec.className ? previous : undefined;
}

// ── Skills ──

const ROMAN = ["", "I", "II", "III"];

/** Weapon sets carry roman numerals, as in the game. */
export function weaponSetName(set: number) {
  return ROMAN[set] ?? String(set);
}

export interface SkillRow {
  group: PobSkillGroup;
  /** Active skills in use. A meta gem comes first, then the skills it holds. */
  skills: PobGem[];
  supports: PobGem[];
  /** Gems the author left switched off in PoB, usually alternatives. */
  unused: PobGem[];
  isMain: boolean;
}

export interface SkillOverview {
  rows: SkillRow[];
  /** Names of skills that need no gem and take no supports (item effects, default attacks). */
  automatic: string[];
}

export function describeSkills(groups: PobSkillGroup[], mainSkill?: string): SkillOverview {
  const rows: SkillRow[] = [];
  const automatic = new Set<string>();
  let mainFound = false;

  for (const group of groups) {
    if (group.gems.every((gem) => !gem.gemId && !gem.isSupport)) {
      group.gems.forEach((gem) => automatic.add(gem.name));
      continue;
    }

    const enabled = group.gems.filter((gem) => gem.enabled);
    const skills = enabled.filter((gem) => !gem.isSupport);
    const isMain: boolean = !mainFound && group.enabled && skills.some((gem) => gem.name === mainSkill);
    mainFound ||= isMain;

    rows.push({
      group,
      skills: [...skills].sort((left, right) => Number(right.isMeta ?? false) - Number(left.isMeta ?? false)),
      supports: enabled.filter((gem) => gem.isSupport),
      unused: group.gems.filter((gem) => !gem.enabled),
      isMain,
    });
  }

  // The main skill is what people look for first; the rest keeps the author's order.
  rows.sort((left, right) => Number(right.isMain) - Number(left.isMain));

  return { rows, automatic: [...automatic] };
}

// ── Gear ──

export const GEAR_AREAS = ["weapons1", "weapons2", "armour", "jewellery", "flasks", "charms", "jewels", "other"] as const;
export type GearArea = (typeof GEAR_AREAS)[number];

const SLOT_ORDER = ["Weapon 1", "Weapon 2", "Helmet", "Body Armour", "Gloves", "Boots", "Amulet", "Ring", "Belt"];
const EXPECTED_SLOTS = ["Weapon 1", "Helmet", "Body Armour", "Gloves", "Boots", "Amulet", "Ring 1", "Ring 2", "Belt"];

export function gearAreaOf(slot = ""): GearArea {
  if (/jewel/i.test(slot)) return "jewels";
  if (/^Weapon \d+ Swap$/i.test(slot)) return "weapons2";
  if (/^Weapon \d+$/i.test(slot)) return "weapons1";
  if (/^(Helmet|Body Armour|Gloves|Boots)$/i.test(slot)) return "armour";
  if (/^(Amulet|Ring \d+|Belt)$/i.test(slot)) return "jewellery";
  if (/^Flask \d+$/i.test(slot)) return "flasks";
  if (/^Charm \d+$/i.test(slot)) return "charms";
  return "other";
}

export interface GearOverview {
  areas: Record<GearArea, PobItem[]>;
  /** Author's notes by slot name, also for slots without an item. */
  notes: Record<string, string>;
  /** Slots every character has and this set leaves empty. */
  missing: string[];
}

export function describeGear(pob: PobData, itemSet?: PobItemSet): GearOverview {
  const items = itemSet ? pob.items.filter((item) => item.setId === itemSet.id) : [];
  const areas = Object.fromEntries(GEAR_AREAS.map((area) => [area, [] as PobItem[]])) as Record<GearArea, PobItem[]>;
  const rank = (slot = "") => SLOT_ORDER.findIndex((prefix) => slot.startsWith(prefix));

  for (const item of [...items].sort(
    (left, right) => rank(left.slot) - rank(right.slot) || (left.slot ?? "").localeCompare(right.slot ?? ""),
  )) {
    areas[gearAreaOf(item.slot)].push(item);
  }

  const filled = new Set(items.map((item) => item.slot));

  return {
    areas,
    notes: Object.fromEntries((itemSet?.slots ?? []).flatMap((slot) => (slot.note ? [[slot.name, slot.note]] : []))),
    missing: EXPECTED_SLOTS.filter((slot) => !filled.has(slot)),
  };
}
