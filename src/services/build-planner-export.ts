/**
 * Writes a loadout in the `.build` format of the in-game Build Planner (GGG developer docs,
 * "File Formats", version 1, experimental). Everything the game has no id for is left out
 * and reported, never guessed.
 *
 * One file holds one loadout and no `level_interval`, like PoB2's own exporter
 * (`Modules/BuildExportPoE2.lua`): the game hides entries outside their interval, so passives
 * would vanish as soon as the character outlevels them.
 */

import type { Build, PobData, PobGem, PobItem, PobTreeSpec } from "@/domain/models";
import { POE2_CLASSES } from "@/domain/poe2-classes";
import treeData from "@/data/poe2/tree.json";
import { formatBuildClass, parsePobItemDetailed, sanitizePobInlineText, sanitizePobNotes } from "@/services/pob-display";
import {
  getActivePobItemSet,
  getActivePobMainSkill,
  getActivePobSkillGroups,
  getActivePobTreeSpec,
} from "@/services/pob-selectors";
import { describeSkills, gearAreaOf, getChosenOption, weaponSetName } from "@/services/pob2-view";
import {
  buildPassivePlan,
  nextSteps,
  type PassivePlan,
  type PlanProgress,
  type PlanStep,
  trackLength,
} from "@/services/passive-plan";
import { t } from "@/i18n";

export interface PlannerPassive {
  id: string;
  weapon_set?: number;
  additional_text?: string;
}

export interface PlannerSupport {
  id: string;
  additional_text?: string;
}

export interface PlannerSkill extends PlannerSupport {
  support_skills?: PlannerSupport[];
}

export interface PlannerSlot {
  inventory_id: string;
  slot_x: number;
  slot_y: number;
  unique_name?: string;
  additional_text?: string;
}

export interface PlannerBuild {
  name: string;
  description?: string;
  ascendancy?: string;
  passives: PlannerPassive[];
  skills: PlannerSkill[];
  inventory_slots: PlannerSlot[];
}

export interface PlannerExport {
  build: PlannerBuild;
  /** What the loadout has and the file does not. */
  skipped: {
    /** Node ids the bundled tree does not know. */
    passives: number[];
    skills: string[];
    slots: string[];
  };
}

const { nodes: TREE_NODES, attributeOptions } = treeData as unknown as {
  nodes: Record<string, { sid: string; k: string } | undefined>;
  /** Strength, Dexterity, Intelligence, as the game names them. */
  attributeOptions: Array<{ n: string }>;
};

/**
 * Between build name and loadout title in the file name. Not " - ": that is common in build
 * names ("Lich - Minions"), and the importer must not take two such builds for one.
 */
export const LOADOUT_SEPARATOR = " · ";

/**
 * The attribute names in the files are the game's, whatever language the app speaks: the
 * importer reads them back, also from a file exported in another language.
 */
export const ATTRIBUTE_NAMES = { str: attributeOptions[0].n, dex: attributeOptions[1].n, int: attributeOptions[2].n };

/** The game allocates these itself; they cost no point. */
const START_KINDS = new Set(["classStart", "ascStart", "image"]);

/**
 * PoB slot → GGG inventory, from PoB2's `Data/InventorySlots.lua`, which is generated from the
 * game data. Other planners put charms in `Trinket1`; the game loads that but does not show them.
 */
export const PLANNER_INVENTORIES: Record<string, [id: string, slotX: number]> = {
  "Weapon 1": ["Weapon1", 0],
  "Weapon 2": ["Offhand1", 0],
  "Weapon 1 Swap": ["Weapon2", 0],
  "Weapon 2 Swap": ["Offhand2", 0],
  "Weapon 1 Set 3": ["Weapon3", 0],
  "Weapon 2 Set 3": ["Offhand3", 0],
  Helmet: ["Helm1", 0],
  "Body Armour": ["BodyArmour1", 0],
  Gloves: ["Gloves1", 0],
  Boots: ["Boots1", 0],
  Amulet: ["Amulet1", 0],
  "Ring 1": ["Ring1", 0],
  "Ring 2": ["Ring2", 0],
  "Ring 3": ["Ring3", 0],
  Belt: ["Belt1", 0],
  "Flask 1": ["Flask1", 0],
  "Flask 2": ["Flask1", 1],
  "Charm 1": ["Flask1", 2],
  "Charm 2": ["Flask1", 3],
  "Charm 3": ["Flask1", 4],
};

const RARITY_COLORS: Record<string, string> = {
  NORMAL: "200, 200, 200",
  MAGIC: "136, 136, 255",
  RARE: "255, 255, 119",
  UNIQUE: "175, 96, 37",
};

/** Longest description in files the game is known to load. */
const MAX_DESCRIPTION = 1000;

// ── Text ──

/** Braces delimit the game's markup (`<b>{text}`), so plain text must not contain any. */
function plain(text: string) {
  return sanitizePobNotes(text).replace(/[{}]/g, "");
}

/** PoB2 authors may use the game's markup in notes; keep it unless its braces do not add up. */
function noteText(note = "") {
  const text = sanitizePobNotes(note);
  let depth = 0;

  for (const char of text) {
    if (char === "{") depth += 1;
    else if (char === "}") depth -= 1;
    if (depth < 0) break;
  }

  return depth === 0 ? text : plain(text);
}

function joinLines(lines: Array<string | undefined>, separator = "\n") {
  return lines.filter(Boolean).join(separator) || undefined;
}

function itemText(item: Pick<PobItem, "title" | "baseType" | "rarity">, mods: string[]) {
  const title = plain(item.title);
  const base = plain(item.baseType ?? "");
  // PoB calls unnamed items "New Item"; magic items carry the base in their name.
  const name = title === "New Item" && base ? base : title;
  const color = RARITY_COLORS[item.rarity?.toUpperCase() ?? ""] ?? RARITY_COLORS.NORMAL;

  return joinLines([
    `<rgb(${color})>{<b>{${name}}}`,
    name.includes(base) ? undefined : base,
    ...mods.map(plain),
  ]);
}

// ── Parts of the file ──

function exportPassives(spec: PobTreeSpec | undefined) {
  const passives: PlannerPassive[] = [];
  const unknown: number[] = [];
  const setOf = new Map(
    Object.entries(spec?.weaponSetNodes ?? {}).flatMap(([set, ids]) => ids.map((id) => [id, Number(set)] as const)),
  );
  const attributeOf = new Map(
    (["str", "dex", "int"] as const).flatMap((key) =>
      (spec?.attributeNodes?.[key] ?? []).map((id) => [id, ATTRIBUTE_NAMES[key]] as const),
    ),
  );
  const jewelOf = new Map((spec?.sockets ?? []).map((socket) => [socket.nodeId, socket]));

  for (const id of new Set(spec?.nodes)) {
    const node = TREE_NODES[id];

    if (!node) {
      unknown.push(id);
      continue;
    }

    if (START_KINDS.has(node.k)) continue;

    const jewel = jewelOf.get(id);

    passives.push({
      id: node.sid,
      weapon_set: setOf.get(id),
      additional_text: joinLines([
        attributeOf.get(id),
        getChosenOption(id, spec!)?.n,
        jewel?.jewelName &&
          itemText(
            { title: jewel.jewelName, baseType: jewel.jewelBaseType, rarity: jewel.jewelRarity },
            jewel.jewelMods ?? [],
          ),
      ]),
    });
  }

  return { passives, unknown };
}

/** The format has no field for level and quality. Supports have no level in PoE2. */
function gemText(gem: PobGem, hints: Array<string | undefined> = []) {
  const details = [
    gem.level && !gem.isSupport ? t("planner.level", { level: gem.level }) : "",
    gem.quality ? t("planner.quality", { quality: gem.quality }) : "",
  ];

  return joinLines([joinLines(details, ", "), ...hints, noteText(gem.note)]);
}

function exportSkills(pob: PobData) {
  const skills: PlannerSkill[] = [];
  const skipped: string[] = [];

  for (const { group, skills: actives, supports } of describeSkills(
    getActivePobSkillGroups(pob),
    getActivePobMainSkill(pob),
  ).rows) {
    if (!group.enabled) continue;

    // The planner takes no meta gems. The skills inside one are listed with a hint instead.
    const meta = actives.find((gem) => gem.isMeta);
    const entries = actives.filter((gem) => !gem.isMeta && gem.gemId);

    skipped.push(...actives.filter((gem) => !gem.isMeta && !gem.gemId).map((gem) => gem.name));
    if (entries.length === 0 && meta) skipped.push(meta.name);
    skipped.push(...supports.filter((gem) => !gem.gemId || entries.length === 0).map((gem) => gem.name));

    const hints = [
      meta && t("planner.insideMeta", { name: meta.name }),
      group.weaponSets?.length
        ? t("weaponSet.only", { set: group.weaponSets.map(weaponSetName).join(", ") })
        : undefined,
    ];
    const supportSkills = supports
      .filter((gem) => gem.gemId)
      .map((gem) => ({ id: gem.gemId!, additional_text: gemText(gem) }));

    for (const gem of entries) {
      skills.push({
        id: gem.gemId!,
        additional_text: gemText(gem, hints),
        support_skills: supportSkills.length > 0 ? supportSkills : undefined,
      });
    }
  }

  return { skills, skipped: [...new Set(skipped.map(sanitizePobInlineText))] };
}

function exportSlots(pob: PobData) {
  const itemSet = getActivePobItemSet(pob);
  const slots: PlannerSlot[] = [];
  const skipped: string[] = [];

  for (const slot of itemSet?.slots ?? []) {
    const item = pob.items.find((entry) => entry.setId === itemSet!.id && entry.slot === slot.name);

    // Jewels belong to the passive they are socketed in.
    if ((!item && !slot.note) || gearAreaOf(slot.name) === "jewels") continue;

    const inventory = Object.hasOwn(PLANNER_INVENTORIES, slot.name) ? PLANNER_INVENTORIES[slot.name] : undefined;

    if (!inventory) {
      skipped.push(slot.name);
      continue;
    }

    slots.push({
      inventory_id: inventory[0],
      slot_x: inventory[1],
      slot_y: 0,
      unique_name: item?.rarity?.toUpperCase() === "UNIQUE" ? plain(item.title) : undefined,
      additional_text: joinLines(
        [
          noteText(slot.note),
          item && itemText(item, parsePobItemDetailed(item.rawText).mods.map((mod) => mod.text)),
        ],
        "\n\n",
      ),
    });
  }

  return { slots, skipped };
}

function describeBuild(build: Build, spec: PobTreeSpec | undefined) {
  const ascendancy = spec?.ascendancy ?? build.ascendancy;
  const head = formatBuildClass({ className: spec?.className ?? build.className, ascendancy });
  const text = [head, plain(build.notes)].filter(Boolean).join("\n\n");

  return text.length > MAX_DESCRIPTION ? `${text.slice(0, MAX_DESCRIPTION - 1).trimEnd()}…` : text;
}

/** Internal id such as `Witch3`; ascendancy names are unique across classes. */
function ascendancyId(name: string | undefined) {
  return POE2_CLASSES.flatMap((cls) => cls.ascendancies).find((ascendancy) => ascendancy.name === name)?.internalId;
}

/** Exports one loadout; without `specId` the selected one. */
export function createPlannerExport(build: Build, specId?: string): PlannerExport {
  if (!build.pob) throw new Error("Only imported builds can be exported");

  // Item and skill sets are matched to the selected tree, so select the one to export.
  const pob = specId ? { ...build.pob, activeTreeSpecId: specId } : build.pob;
  const spec = getActivePobTreeSpec(pob);
  const { passives, unknown } = exportPassives(spec);
  const { skills, skipped: skippedSkills } = exportSkills(pob);
  const { slots, skipped: skippedSlots } = exportSlots(pob);
  const title = pob.treeSpecs.length > 1 && spec ? sanitizePobInlineText(spec.title) : "";

  return {
    build: {
      name: [sanitizePobInlineText(build.name), title].filter(Boolean).join(LOADOUT_SEPARATOR),
      description: describeBuild(build, spec),
      ascendancy: ascendancyId(spec?.ascendancy ?? build.ascendancy),
      passives,
      skills,
      inventory_slots: slots,
    },
    skipped: { passives: unknown, skills: skippedSkills, slots: skippedSlots },
  };
}

// ── "Next" file (P8) ──

/**
 * Marks the "Next" files this app writes. The main process only replaces or removes a file in
 * the Build Planner folder that carries both; mirrored in `electron/build-planner.ts`.
 */
export const NEXT_FILE_AUTHOR = "Exile Build PoE2 (Next)";
export const NEXT_FILE_SUFFIX = " - Next";

/** Most passives the file may hold per track; the setting stays between 1 and this. */
export const MAX_NEXT_COUNT = 5;

/** Ember red of the app (`--ember` in poe2.css), the colour of "the active thing". */
const NEXT_COLOR = "240, 87, 58";

/**
 * The game's markup (GGG developer docs, "Markup"), limited to the forms real files use:
 * `<b>{…}` and `<rgb(R, G, B)>{…}`. Kept in one place so it can change once tested in the game.
 */
export function highlightNext(text: string, isFirst: boolean) {
  const clean = text.replace(/[{}]/g, "");
  return isFirst ? `<rgb(${NEXT_COLOR})>{<b>{${clean}}}` : clean;
}

/** Like a `.build` export, but without skills, gear and `level_interval`, and with a marker. */
export interface PlannerNextBuild {
  name: string;
  author: string;
  description: string;
  ascendancy?: string;
  passives: PlannerPassive[];
}

export interface PlannerNextFile {
  build: PlannerNextBuild;
  /** The steps in the file, in its order. */
  steps: PlanStep[];
}

interface NextFileOptions {
  /** The plan of the build, when the caller has it already. */
  plan?: PassivePlan;
  /** Translates with the app's current locale; the player reads the text in the game. */
  translate?: typeof t;
}

/** `<Build> - Next`, the name in the file and, made safe, the file name. */
export function nextFileName(build: Pick<Build, "name">) {
  return `${sanitizePobInlineText(build.name)}${NEXT_FILE_SUFFIX}`;
}

function stepText(step: PlanStep, index: number, plan: PassivePlan, pob: PobData, translate: typeof t) {
  const spec = pob.treeSpecs.find((entry) => entry.id === step.specId);
  const attribute = (["str", "dex", "int"] as const).find((key) =>
    spec?.attributeNodes?.[key]?.includes(step.nodeId),
  );
  const values = { step: step.step, total: trackLength(plan, step.track) };

  return joinLines([
    highlightNext(translate(index === 0 ? "nextFile.next" : "nextFile.then", values), index === 0),
    step.track === "asc" ? translate("passives.ascendancy") : undefined,
    step.weaponSet ? translate("weaponSet.only", { set: weaponSetName(step.weaponSet) }) : undefined,
    attribute && translate(`attribute.${attribute}`),
    spec && plain(getChosenOption(step.nodeId, spec)?.n ?? ""),
  ]);
}

/**
 * The next `count` passives of every track of the plan (main tree, each weapon set, ascendancy),
 * after the steps the player has taken, as a `.build` file for the in-game Build Planner.
 */
export function createNextPlannerFile(
  build: Build,
  progress: PlanProgress | undefined,
  count: number,
  { plan: givenPlan, translate = t }: NextFileOptions = {},
): PlannerNextFile {
  if (!build.pob) throw new Error("Only imported builds can be exported");

  const pob = build.pob;
  const plan = givenPlan ?? buildPassivePlan(pob);
  const limit = Math.max(1, Math.min(MAX_NEXT_COUNT, Math.round(count) || 1));
  const steps = nextSteps(plan, progress ?? {}, limit);
  const spec = getActivePobTreeSpec(pob);
  const passives: PlannerPassive[] = [];

  for (const { id: track } of plan.tracks) {
    steps
      .filter((step) => step.track === track)
      .forEach((step, index) => {
        const node = TREE_NODES[step.nodeId];
        if (!node) return;
        passives.push({
          id: node.sid,
          weapon_set: step.weaponSet || undefined,
          additional_text: stepText(step, index, plan, pob, translate),
        });
      });
  }

  const name = nextFileName(build);

  return {
    build: {
      name,
      author: NEXT_FILE_AUTHOR,
      description: translate(passives.length ? "nextFile.description" : "nextFile.done", {
        name: plain(sanitizePobInlineText(build.name)),
      }),
      ascendancy: ascendancyId(spec?.ascendancy ?? build.ascendancy),
      passives,
    },
    steps,
  };
}
