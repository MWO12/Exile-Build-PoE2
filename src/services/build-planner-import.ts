/**
 * Reads `.build` files of the in-game Build Planner (the counterpart of
 * `build-planner-export.ts`; format: GGG developer docs, "File Formats").
 *
 * Planners write one file per stage ("... - Campaign", "... - Late") and level intervals inside
 * each. PoB data has no intervals, so the files of a build become one loadout per level at which
 * something changes. Passives, skills and gear can change at different levels.
 */

import type { PobData, PobGem, PobItem, PobItemSet, PobSkillGroup, PobTreeSpec } from "@/domain/models";
import { POE2_CLASSES, type Poe2Class } from "@/domain/poe2-classes";
import treeData from "@/data/poe2/tree.json";
import { ATTRIBUTE_NAMES, LOADOUT_SEPARATOR, PLANNER_INVENTORIES } from "@/services/build-planner-export";
import { findBaseInName, lookupGem, lookupGemItem } from "@/services/pob2-lookup";
import { BUNDLED_TREE_VERSION, gearAreaOf } from "@/services/pob2-view";
import { t } from "@/i18n";

interface Entry {
  id?: string;
  level_interval?: number | [number, number];
  weapon_set?: number;
  additional_text?: string;
  support_skills?: Entry[];
  inventory_id?: string;
  slot_x?: number;
  unique_name?: string;
}

interface PlannerFile {
  name: string;
  author?: string;
  link?: string;
  description?: string;
  ascendancy?: string;
  passives: Entry[];
  skills: Entry[];
  inventory_slots: Entry[];
}

const SECTIONS = ["passives", "skills", "inventory_slots"] as const;
type Section = (typeof SECTIONS)[number];

interface Loadout extends Record<Section, Entry[]> {
  title: string;
  /** Internal id such as `Witch1`, absent before the first ascendancy. */
  ascendancy?: string;
}

interface TreeNode {
  sid: string;
  k: string;
  op?: Array<{ eid: number; n: string; s?: string[] }>;
}

const TREE_NODES = (treeData as unknown as { nodes: Record<string, TreeNode> }).nodes;
const NODE_IDS = new Map(Object.entries(TREE_NODES).map(([id, node]) => [node.sid, Number(id)]));

// ── Files ──

export function isPlannerSource(source: string) {
  return /^\uFEFF?\s*[[{]/.test(source);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value : undefined);

/** Entries may also be a bare id. */
function readEntries(value: unknown): Entry[] {
  if (!Array.isArray(value)) return [];

  return value.flatMap((entry: unknown): Entry[] => {
    if (typeof entry === "string") return [{ id: entry }];
    if (!isRecord(entry)) return [];

    const x = Number(entry.slot_x ?? 0);
    const interval = entry.level_interval;

    return [
      {
        id: text(entry.id),
        level_interval:
          typeof interval === "number" || (Array.isArray(interval) && interval.every((level) => typeof level === "number"))
            ? (interval as Entry["level_interval"])
            : undefined,
        weapon_set: typeof entry.weapon_set === "number" ? entry.weapon_set : undefined,
        additional_text: text(entry.additional_text),
        support_skills: readEntries(entry.support_skills),
        inventory_id: text(entry.inventory_id),
        slot_x: Number.isInteger(x) ? x : 0,
        unique_name: text(entry.unique_name),
      },
    ];
  });
}

function readFile(value: unknown): PlannerFile {
  const name = isRecord(value) ? text(value.name) : undefined;

  if (!isRecord(value) || !name || !SECTIONS.some((section) => Array.isArray(value[section]))) {
    throw new Error(t("importer.invalidBuildFile"));
  }

  return {
    name,
    author: text(value.author),
    link: text(value.link),
    description: text(value.description),
    ascendancy: text(value.ascendancy),
    passives: readEntries(value.passives).filter((entry) => entry.id),
    skills: readEntries(value.skills).filter((entry) => entry.id),
    inventory_slots: readEntries(value.inventory_slots).filter((entry) => entry.inventory_id),
  };
}

function parseSource(source: string): unknown[] {
  try {
    const value: unknown = JSON.parse(source.replace(/^\uFEFF/, ""));
    return Array.isArray(value) ? value : [value];
  } catch (error) {
    throw new Error(t("importer.invalidBuildFile"), { cause: error });
  }
}

/**
 * Build and stage of a file. Planners that link their build write "Minion Army - Late"; this
 * app writes "Minion Army · ATO 1" (`LOADOUT_SEPARATOR`). Any other name belongs to the build
 * as a whole: " - " is common in build names ("Lich - Minions").
 */
function splitName({ name, link }: Pick<PlannerFile, "name" | "link">) {
  const [at, length] = link
    ? [name.lastIndexOf(" - "), 3]
    : [name.indexOf(LOADOUT_SEPARATOR), LOADOUT_SEPARATOR.length];

  return at > 0
    ? { build: name.slice(0, at).trim(), stage: name.slice(at + length).trim() }
    : { build: name.trim(), stage: "" };
}

/**
 * Turns the contents of the chosen files into one import source per build. The stages of a
 * planner build share its link; the loadouts of this app's export share the name in front of
 * `LOADOUT_SEPARATOR`. Other files stay builds of their own, and non-planner files stay as they are.
 */
export function groupImportFiles(contents: string[]): string[] {
  const groups = new Map<string, unknown[]>();

  for (const content of new Set(contents)) {
    if (!isPlannerSource(content)) {
      groups.set(content, []);
      continue;
    }

    for (const value of parseSource(content)) {
      const file = readFile(value);
      const key = JSON.stringify(file.link ? [file.link] : [splitName(file).build, file.author]);
      groups.set(key, [...(groups.get(key) ?? []), value]);
    }
  }

  return [...groups].map(([key, files]) =>
    files.length === 0 ? key : JSON.stringify(files.length === 1 ? files[0] : files),
  );
}

// ── Levels ──

function rangeOf({ level_interval: interval }: Entry): [from: number, to: number] {
  const [from, to = 100] = Array.isArray(interval) ? interval : [interval ?? 1];
  return [Math.max(1, from), to];
}

function isActive(entry: Entry, level: number) {
  const [from, to] = rangeOf(entry);
  return from <= level && level <= to;
}

const startOf = (entries: Entry[]) => Math.min(...entries.map((entry) => rangeOf(entry)[0]));

const allEntries = (file: PlannerFile) => SECTIONS.flatMap((section) => file[section]);

/** What a section says at a level. Intervals usually run to 100, so the stage that starts last wins. */
function pickSection(files: PlannerFile[], section: Section, level: number) {
  let best: { file: PlannerFile; entries: Entry[]; start: number } | undefined;

  for (const file of files) {
    const entries = file[section].filter((entry) => isActive(entry, level));
    const start = startOf(file[section]);

    if (entries.length > 0 && (!best || start >= best.start)) best = { file, entries, start };
  }

  return best;
}

/** The loadouts of stages that follow each other. */
function createTimeline(files: PlannerFile[]): Loadout[] {
  const entries = files.flatMap(allEntries).flatMap((entry) => [entry, ...(entry.support_skills ?? [])]);
  const levels = new Set(entries.flatMap((entry) => [rangeOf(entry)[0], rangeOf(entry)[1] + 1]));
  const steps = [...levels]
    .filter((level) => level <= 100)
    .sort((left, right) => left - right)
    .map((level) => ({
      level,
      picks: Object.fromEntries(
        SECTIONS.map((section) => [section, pickSection(files, section, level)]),
      ) as Record<Section, ReturnType<typeof pickSection>>,
    }));

  // A stage can name its passives before its gear: until then the gear before it stays on.
  for (const section of SECTIONS) {
    let last = steps.find(({ picks }) => picks[section])?.picks[section];
    for (const { picks } of steps) last = picks[section] ??= last;
  }

  const loadouts: Array<Loadout & { level: number; stage: string }> = [];
  let before = "";

  for (const { level, picks } of steps) {
    const content = {
      passives: picks.passives?.entries ?? [],
      skills: (picks.skills?.entries ?? []).map((skill) => ({
        ...skill,
        support_skills: (skill.support_skills ?? []).filter((support) => isActive(support, level)),
      })),
      inventory_slots: picks.inventory_slots?.entries ?? [],
    };
    const key = JSON.stringify(content);

    if (key === before) continue;
    before = key;

    const source = (picks.passives ?? picks.skills ?? picks.inventory_slots)?.file ?? files[0];
    const { build, stage } = splitName(source);
    loadouts.push({ ...content, level, stage: stage || build, title: "", ascendancy: source.ascendancy });
  }

  // Sets are matched by title and the level is read from it, so it comes first: a stage can be
  // called "Campaign (level 52)".
  return loadouts.map(({ level, stage, ...loadout }) => ({
    ...loadout,
    title: loadouts.length === 1 && level === 1 ? stage : `Level ${level} · ${stage}`,
  }));
}

function createLoadouts(files: PlannerFile[]) {
  const starts = files.map((file) => startOf(allEntries(file)));
  const areStages = new Set(starts).size === files.length;

  // Files that cover the same levels (PoB2 and this app export without intervals) are alternatives.
  return areStages ? createTimeline(files) : files.flatMap((file) => createTimeline([file]));
}

// ── Contents ──

/** Removes the game's markup: `<b>{<rgb(1, 2, 3)>{text}}` → `text`. */
export function stripPlannerMarkup(markup = "") {
  let result = markup.replace(/\r\n?/g, "\n");
  let before: string;

  do {
    before = result;
    result = result.replace(/<[^<>{}]+>\{([^{}]*)\}/g, "$1");
  } while (result !== before);

  // Long texts are cut off, which leaves tags open. Removing one open tag can join the pieces
  // around it into another, so this repeats until nothing changes, like the loop above.
  do {
    before = result;
    result = result.replace(/<[^<>{}]+>\{/g, "");
  } while (result !== before);

  return result
    // Text itself contains no braces.
    .replace(/[{}]/g, "")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Maxroll marks the choice of an attribute passive by the attribute's colour only. */
const ATTRIBUTE_COLOURS: Record<string, "str" | "dex" | "int"> = {
  "200,103,110": "str",
  "134,189,163": "dex",
  "162,207,251": "int",
};

function chosenAttribute(markup: string) {
  const colour = markup.match(/<rgb\(([\d, ]+)\)>\{Attribute\} is recommended/)?.[1].replace(/ /g, "");
  if (colour) return ATTRIBUTE_COLOURS[colour];

  // This app writes the game's names; files of earlier versions have the app's language.
  const [first] = stripPlannerMarkup(markup).split("\n");
  return (["str", "dex", "int"] as const).find((key) => first === ATTRIBUTE_NAMES[key] || first === t(`attribute.${key}`));
}

/**
 * The format names the ascendancy only. A character without one gets its class from another
 * stage, or from the first line of the description, where this app's own export puts it.
 */
function findClass(files: PlannerFile[]) {
  const ids = files.map((file) => file.ascendancy);
  const firstLines = files.map((file) => stripPlannerMarkup(file.description).split("\n")[0]);

  return (
    POE2_CLASSES.find(({ ascendancies }) => ascendancies.some(({ internalId }) => ids.includes(internalId))) ??
    POE2_CLASSES.find(({ name }) => firstLines.includes(name))
  );
}

function createTreeSpec(loadout: Loadout, index: number, cls?: Poe2Class): PobTreeSpec {
  const ascendancy = cls?.ascendancies.find((entry) => entry.internalId === loadout.ascendancy);
  const replaced = cls?.ascendancies.find((entry) => entry.name === ascendancy?.replaces);
  // The files leave out the start nodes, which every PoB tree contains.
  const nodes = [cls?.startNode, ascendancy?.startNode ?? replaced?.startNode].filter((id) => id !== undefined);
  const weaponSetNodes: Record<string, number[]> = {};
  const attributeNodes = { str: [] as number[], dex: [] as number[], int: [] as number[] };
  const variantNodes: Record<string, number> = {};
  const steps: Record<string, number> = {};
  let unknown = 0;

  for (const { id: sid, weapon_set: set, additional_text: markup = "" } of loadout.passives) {
    // Ids the tree does not know stay in the list as ids no node has, so the view can count them.
    const id = NODE_IDS.get(sid!) ?? (unknown -= 1);
    const node = TREE_NODES[id];
    const step = Number(markup.match(/Allocation Step #(\d+)/)?.[1]);

    nodes.push(id);
    if (set) (weaponSetNodes[set] ??= []).push(id);
    if (step && node) steps[id] = step;

    if (node?.k === "attribute") {
      const attribute = chosenAttribute(markup);
      if (attribute) attributeNodes[attribute].push(id);
    }

    if (node?.op) {
      // The line about the next passive can name that one's choice.
      const own = stripPlannerMarkup(markup).split("\n").filter((line) => !line.includes("Next node:")).join("\n");
      const matches = node.op.filter(({ n, s = [] }) => [n, ...s].some((line) => own.includes(line)));
      if (matches.length === 1) variantNodes[id] = matches[0].eid;
    }
  }

  return {
    id: String(index + 1),
    title: loadout.title,
    levelHint: Number(loadout.title.match(/^Level (\d+) · /)?.[1]) || undefined,
    treeVersion: BUNDLED_TREE_VERSION,
    className: cls?.name,
    ascendancy: ascendancy?.name ?? "",
    nodes,
    weaponSetNodes: Object.keys(weaponSetNodes).length > 0 ? weaponSetNodes : undefined,
    attributeNodes: Object.values(attributeNodes).some((ids) => ids.length > 0) ? attributeNodes : undefined,
    variantNodes: Object.keys(variantNodes).length > 0 ? variantNodes : undefined,
    allocationSteps: Object.keys(steps).length > 0 ? steps : undefined,
    isActive: index === 0,
  };
}

function createGem({ id = "", additional_text: markup }: Entry, gemId: string): PobGem {
  const item = lookupGemItem(id);
  // "Metadata/Items/Gems/SkillGemFrostBomb" → "Frost Bomb"
  const fallback = (id.split("/").at(-1) ?? id)
    .replace(/^(?:Skill|Support)Gem/, "")
    .replace(/([a-z])([A-Z])/g, "$1 $2");
  const name = item?.name ?? fallback;
  const info = lookupGem(item?.skillId ?? "", id, name);

  return {
    id: gemId,
    name,
    rawName: item?.skillId ?? name,
    enabled: true,
    isSupport: info.isSupport || undefined,
    isMeta: info.isMeta || undefined,
    gemId: id,
    note: stripPlannerMarkup(markup) || undefined,
    gemColor: info.color,
  };
}

function createSkillGroups({ title, skills }: Loadout, index: number): PobSkillGroup[] {
  const setId = String(index + 1);

  return skills.map((skill, groupIndex) => {
    const id = `${setId}-${groupIndex + 1}`;
    const gems = [skill, ...(skill.support_skills ?? [])].map((entry, gemIndex) =>
      createGem(entry, `${id}-${gemIndex + 1}`),
    );

    return { id, setId, setTitle: title, label: gems[0].name, enabled: true, isSelected: index === 0, gems };
  });
}

const SLOT_NAMES = new Map<string, string>(
  Object.entries(PLANNER_INVENTORIES).flatMap(([slot, [inventory, x]]) => [
    [`${inventory}:${x}`, slot] as const,
    // Other planners keep charms in an inventory of their own, with the same positions.
    ...(slot.startsWith("Charm") ? [[`Trinket1:${x}`, slot] as const] : []),
  ]),
);

/** Text lines such as "Rattling Sceptre", "Painted Crest Shield (Str/Int Base)", then the stats to look for. */
function createItem(entry: Entry, slot: string, set: PobItemSet): { item?: PobItem; note?: string } {
  const [head = "", ...rest] = stripPlannerMarkup(entry.additional_text).split("\n");
  const base = head.replace(/\s*\([^()]*\bBase\)$/, "");
  const isBase = findBaseInName(base) !== undefined || (entry.unique_name !== undefined && rest[0] === "");
  // "Stat Priority" and the line under it are a heading the view does not need.
  const lines = (isBase ? rest : [head, ...rest]).filter((line) => line !== "Stat Priority" && !/^-{3,}$/.test(line));
  const note = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim() || undefined;
  const title = entry.unique_name ?? (isBase ? base : undefined);

  if (!title) return { note };

  const rarity = entry.unique_name ? "UNIQUE" : ["flasks", "charms"].includes(gearAreaOf(slot)) ? "MAGIC" : "RARE";

  return {
    note,
    item: {
      id: `${set.id}-${slot}`,
      setId: set.id,
      setTitle: set.title,
      slot,
      title,
      baseType: isBase && base !== title ? base : undefined,
      rarity,
      rawText: [`Rarity: ${rarity}`, title, isBase && base !== title && base].filter(Boolean).join("\n"),
    },
  };
}

function createItemSet({ title, inventory_slots: entries }: Loadout, index: number) {
  const itemSet: PobItemSet = { id: String(index + 1), title, isActive: index === 0, slots: [] };
  const items: PobItem[] = [];

  for (const entry of entries) {
    const slot = SLOT_NAMES.get(`${entry.inventory_id}:${entry.slot_x}`) ?? entry.inventory_id!;
    const { item, note } = createItem(entry, slot, itemSet);

    itemSet.slots.push({ name: slot, itemId: item?.id, note });
    if (item) items.push(item);
  }

  return { itemSet, items };
}

/** Same result as the importer's reader for PoB XML. `source` is a file or a JSON list of the files of one build. */
export function parsePlannerData(source: string) {
  const files = parseSource(source)
    .map(readFile)
    .sort((left, right) => startOf(allEntries(left)) - startOf(allEntries(right)));

  if (files.length === 0 || files.every((file) => allEntries(file).length === 0)) {
    throw new Error(t("importer.invalidBuildFile"));
  }

  const loadouts = createLoadouts(files);
  const cls = findClass(files);
  const treeSpecs = loadouts.map((loadout, index) => createTreeSpec(loadout, index, cls));
  const itemSets = loadouts.map(createItemSet);
  const unique = (values: Array<string | undefined>) => [...new Set(values.filter(Boolean))];
  const notes = [
    [unique(files.map((file) => file.author)).join(", "), ...unique(files.map((file) => file.link))].filter(Boolean).join("\n"),
    ...unique(files.map((file) => stripPlannerMarkup(file.description))),
  ]
    .filter(Boolean)
    .join("\n\n");

  const pob: PobData = {
    origin: "planner",
    level: treeSpecs[0].levelHint ?? 1,
    activeTreeSpecId: "1",
    activeItemSetId: "1",
    activeSkillSetId: "1",
    treeSpecs,
    skillGroups: loadouts.flatMap(createSkillGroups),
    itemSets: itemSets.map((entry) => entry.itemSet),
    items: itemSets.flatMap((entry) => entry.items),
    notes,
  };

  return {
    name: splitName(files[0]).build,
    className: treeSpecs[0].className ?? t("importer.unknownClass"),
    ascendancy: treeSpecs[0].ascendancy ?? "",
    notes,
    pob,
  };
}
