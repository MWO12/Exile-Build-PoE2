#!/usr/bin/env node
/**
 * Converts the PoE2 passive tree of Path of Building 2 (pinned commit, see
 * scripts/lib/pob2.mjs; file src/TreeData/<version>/tree.lua) into two JSON files:
 *
 *   src/data/poe2/tree.json         nodes, groups, orbit geometry, jewel slots
 *   src/data/poe2/classes-poe2.json classes, ascendancies, start nodes
 *
 * The Lua file is read with a data-only evaluator (nothing is executed) and every
 * value that reaches the output is checked against the shape real tree data has.
 *
 * tree.json format (all keys short on purpose, the file holds ~5400 nodes):
 *   nodes[id] = {
 *     n   name                     sid  stringId (PoB's stable string id of the passive)
 *     g   group id                 o    orbit            oi  orbit index
 *     c   connected node ids       s    stat lines (omitted when none)
 *     co  how each connection in `c` is drawn, same order (omitted when all are 0):
 *           0     an arc around the group if both nodes share group and orbit, else a straight line
 *           +-n   an arc with the radius of orbit n; the sign says on which side its centre lies
 *           null  always a straight line
 *     k   kind: small | notable | keystone | socket | attribute | classStart | ascStart | image
 *     a   ascendancy name (omitted for the main tree)
 *     sw  ascendancies that show this node as a switchable variant
 *     v   variants { <ClassName or ascendancy>: { id, n, s } } (start-region nodes shared by two classes,
 *         and the nodes Abyssal Lich has in place of Lich)
 *     op  choice options [{ eid, n, s }] (Master at Arms style choices)
 *     mc  "parent" | "option" | "variant" for multiple-choice nodes
 *     vr  { n, e? } only there while node n is set to option e (no e: while it has no option)
 *     free 1 if the node is allocated for free     unlock { n, a? } unlock constraint: node ids (and ascendancy) that must be allocated
 *   }
 *   groups[id] = [x, y]
 * Attribute nodes (+5 Str / Dex / Int) all share the choices in `attributeOptions`.
 * Orbit indexes are evenly spaced, clockwise from the top (checked against PoB's angles).
 * Not carried: icons, overlays and sprite coordinates (they only serve GGG's graphics, which
 * this project does not ship), flavour text.
 *
 * Usage:  node scripts/convert-pob2-tree.mjs [treeVersion]   (default 1_0)
 *
 * Passive tree data (c) Grinding Gear Games.
 */

import { writeFileSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";
import { POB2_SOURCE, fetchPob2, parseLua, evalReturnedTable } from "./lib/pob2.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const TREE_VERSION = process.argv[2] ?? "1_0";
const TREE_OUT = resolve(__dirname, "../src/data/poe2/tree.json");
const CLASSES_OUT = resolve(__dirname, "../src/data/poe2/classes-poe2.json");

if (!/^\d+_\d+$/.test(TREE_VERSION)) throw new Error(`Bad tree version: ${TREE_VERSION}`);

/** Text shown in the UI: no control characters except a line break, bounded length. */
function text(value, what, max = 600) {
  if (typeof value !== "string" || value.length > max || /[\u0000-\u0009\u000b-\u001f\u007f]/.test(value)) {
    throw new Error(`Unexpected ${what}: ${JSON.stringify(value)}`);
  }
  return value;
}

function int(value, what) {
  if (!Number.isInteger(value)) throw new Error(`Unexpected ${what}: ${JSON.stringify(value)}`);
  return value;
}

const round = (value) => Math.round(value * 100) / 100;

function stats(list, what) {
  if (list === undefined) return undefined;
  if (!Array.isArray(list)) throw new Error(`Unexpected ${what} stats`);
  return list.map((line) => text(line, `${what} stat`));
}

function kindOf(node) {
  if (node.isAscendancyStart) return "ascStart";
  if (node.classesStart) return "classStart";
  if (node.isOnlyImage) return "image";
  if (node.isKeystone) return "keystone";
  if (node.isNotable) return "notable";
  if (node.isJewelSocket) return "socket";
  if (node.isAttribute) return "attribute";
  return "small";
}

/** Orbit value the tree uses for "draw a straight line". */
const STRAIGHT = 2147483647;

function connectionOrbit(link, orbitCount) {
  const orbit = int(link.orbit, "connection orbit");
  if (orbit === STRAIGHT) return null;
  if (Math.abs(orbit) >= orbitCount) throw new Error(`Unexpected connection orbit: ${orbit}`);
  return orbit;
}

function convertNode(id, raw, orbitCount) {
  if (int(raw.skill, "skill") !== id) throw new Error(`Node key ${id} != skill ${raw.skill}`);

  const node = {
    n: text(raw.name, "node name", 120),
    sid: text(raw.stringId, "stringId", 120),
    g: int(raw.group, "group"),
    o: int(raw.orbit, "orbit"),
    oi: int(raw.orbitIndex, "orbitIndex"),
    c: (raw.connections ?? []).map((link) => int(link.id, "connection")),
  };

  const orbits = (raw.connections ?? []).map((link) => connectionOrbit(link, orbitCount));
  if (orbits.some((orbit) => orbit !== 0)) node.co = orbits;

  const s = stats(raw.stats, `node ${id}`);
  if (s && s.length > 0) node.s = s;
  node.k = kindOf(raw);
  if (raw.ascendancyName) node.a = text(raw.ascendancyName, "ascendancyName", 60);

  if (raw.isMultipleChoice) node.mc = "parent";
  else if (raw.isMultipleChoiceOption) node.mc = "option";
  else if (raw.isMultipleChoiceVariant) node.mc = "variant";
  if (raw.isFreeAllocate) node.free = 1;

  if (raw.variantRequirement) {
    node.vr = { n: int(raw.variantRequirement.nodeId, "variant node") };
    if (raw.variantRequirement.effectId !== undefined) {
      node.vr.e = int(raw.variantRequirement.effectId, "variant effectId");
    }
  }

  if (raw.unlockConstraint) {
    // Two shapes occur: { ascendancy, nodes } and { nodes } (no ascendancy).
    node.unlock = { n: (raw.unlockConstraint.nodes ?? []).map((nodeId) => int(nodeId, "unlock node")) };
    if (raw.unlockConstraint.ascendancy !== undefined) {
      node.unlock.a = text(raw.unlockConstraint.ascendancy, "unlock ascendancy", 60);
    }
  }

  const options = raw.isAttribute ? undefined : raw.options;
  if (Array.isArray(options)) {
    node.op = options.map((option) => ({
      eid: int(option.effectId, "effectId"),
      n: text(option.name, "option name", 120),
      s: stats(option.stats, "option") ?? [],
    }));
  } else if (options && typeof options === "object") {
    for (const [key, value] of Object.entries(options)) {
      const isSwitch = value && typeof value === "object" && "ascendancyName" in value;
      if (isSwitch) (node.sw ??= []).push(text(value.ascendancyName, "switch ascendancy", 60));

      if (value && typeof value === "object" && "id" in value) {
        (node.v ??= {})[text(key, "variant class", 40)] = {
          id: int(value.id, "variant id"),
          n: text(value.name, "variant name", 120),
          s: stats(value.stats, "variant") ?? [],
        };
      } else if (!isSwitch) {
        throw new Error(`Unknown option shape on node ${id}: ${key}`);
      }
    }
  }

  return node;
}

async function main() {
  const lua = await fetchPob2(`TreeData/${TREE_VERSION}/tree.lua`);
  const tree = evalReturnedTable(parseLua(lua));

  const { orbitRadii, skillsPerOrbit, orbitAnglesByOrbit } = tree.constants;
  skillsPerOrbit.forEach((count, orbit) => {
    for (let index = 0; index < count; index += 1) {
      if (Math.abs(orbitAnglesByOrbit[orbit][index] - (2 * Math.PI * index) / count) > 1e-9) {
        throw new Error(`Orbit ${orbit} is not evenly spaced`);
      }
    }
  });

  const nodes = {};
  const kindCount = {};
  for (const [key, raw] of Object.entries(tree.nodes)) {
    const id = Number(key);
    const node = convertNode(id, raw, orbitRadii.length);
    nodes[id] = node;
    kindCount[node.k] = (kindCount[node.k] ?? 0) + 1;
  }

  // `groups` is keyed 1..n in Lua, so the evaluator hands it over as a 0-based array.
  const rawGroups = Array.isArray(tree.groups)
    ? Object.fromEntries(tree.groups.map((group, index) => [index + 1, group]))
    : tree.groups;

  // Integrity: every connection and group must resolve, and each group's own node
  // list must agree with the group id the node carries (this proves the re-keying).
  for (const [id, node] of Object.entries(nodes)) {
    for (const target of node.c) {
      if (!nodes[target]) throw new Error(`Node ${id} connects to missing node ${target}`);
    }
    if (node.oi >= skillsPerOrbit[node.o]) throw new Error(`Node ${id} is outside its orbit`);
    if (node.vr && !nodes[node.vr.n]) throw new Error(`Node ${id} depends on missing node ${node.vr.n}`);
    if (!rawGroups[node.g]) throw new Error(`Node ${id} has missing group ${node.g}`);
  }
  for (const [groupId, group] of Object.entries(rawGroups)) {
    for (const nodeId of group.nodes ?? []) {
      if (!nodes[nodeId] || nodes[nodeId].g !== Number(groupId)) {
        throw new Error(`Group ${groupId} lists node ${nodeId}, which belongs to group ${nodes[nodeId]?.g}`);
      }
    }
  }

  const groups = {};
  for (const [key, group] of Object.entries(rawGroups)) {
    groups[int(Number(key), "group id")] = [round(group.x), round(group.y)];
  }

  const attributeNode = Object.values(tree.nodes).find((node) => node.isAttribute);
  const attributeOptions = attributeNode.options.map((option) => ({
    id: int(option.id, "attribute option id"),
    n: text(option.name, "attribute option name", 40),
    s: stats(option.stats, "attribute option") ?? [],
  }));
  for (const node of Object.values(tree.nodes)) {
    if (node.isAttribute && JSON.stringify(node.options) !== JSON.stringify(attributeNode.options)) {
      throw new Error("Attribute nodes do not share the same options");
    }
  }

  const treeJson = {
    source: { ...POB2_SOURCE, treeVersion: TREE_VERSION },
    bounds: [round(tree.min_x), round(tree.min_y), round(tree.max_x), round(tree.max_y)],
    orbitRadii,
    skillsPerOrbit,
    jewelSlots: tree.jewelSlots.map((id) => int(id, "jewel slot")),
    attributeOptions,
    groups,
    nodes,
  };

  // Classes. A start node can be shared by two classes (e.g. Shadow and Monk).
  const startNodeByClass = {};
  for (const [id, node] of Object.entries(tree.nodes)) {
    for (const name of node.classesStart ?? []) startNodeByClass[name] = Number(id);
  }
  const ascStartByName = {};
  for (const [id, node] of Object.entries(tree.nodes)) {
    if (node.isAscendancyStart) ascStartByName[node.ascendancyName] = Number(id);
  }

  const classes = tree.classes.map((cls) => {
    const startNode = startNodeByClass[cls.name];
    if (startNode === undefined) throw new Error(`No start node for class ${cls.name}`);
    return {
      id: int(cls.integerId, "class id"),
      name: text(cls.name, "class name", 40),
      startNode,
      base: { str: int(cls.base_str, "base_str"), dex: int(cls.base_dex, "base_dex"), int: int(cls.base_int, "base_int") },
      ascendancies: cls.ascendancies.map((asc, index) => {
        const entry = {
          index: index + 1,
          id: text(asc.id, "ascendancy id", 60),
          name: text(asc.name, "ascendancy name", 60),
          internalId: text(asc.internalId, "ascendancy internalId", 40),
        };
        if (asc.replace) entry.replaces = text(asc.replace, "ascendancy replace", 60);
        if (asc.replaceBy) entry.replacedBy = text(asc.replaceBy, "ascendancy replaceBy", 60);
        if (ascStartByName[asc.id] !== undefined) entry.startNode = ascStartByName[asc.id];
        return entry;
      }),
    };
  });

  const classesJson = { source: { ...POB2_SOURCE, treeVersion: TREE_VERSION }, classes };

  const treeText = JSON.stringify(treeJson);
  writeFileSync(TREE_OUT, treeText + "\n");
  writeFileSync(CLASSES_OUT, JSON.stringify(classesJson, null, 1) + "\n");

  console.log(`  nodes ${Object.keys(nodes).length}, groups ${Object.keys(groups).length}, jewel slots ${treeJson.jewelSlots.length}`);
  console.log(`  kinds ${JSON.stringify(kindCount)}`);
  console.log(`  classes ${classes.length}, ascendancies ${classes.reduce((sum, cls) => sum + cls.ascendancies.length, 0)}`);
  console.log(`\nWritten ${(treeText.length / 1024).toFixed(0)} KB to ${TREE_OUT}`);
  console.log(`Written classes to ${CLASSES_OUT}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
