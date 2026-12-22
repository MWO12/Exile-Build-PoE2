// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { PobTreeSpec } from "@/domain/models";
import { createImportedBuild } from "../importer";
import { describePassive, describePassives } from "../pob2-view";
import {
  allocateTree,
  type AllocatedTree,
  ASCENDANCY_AREAS,
  boundsOf,
  edgeWeaponSet,
  nodeAt,
  TREE_BOUNDS,
  TREE_EDGES,
  TREE_NODES,
} from "../pob2-tree";

const FIXTURES = [
  "witch-lich-1_0",
  "sorceress-stormweaver-1_0",
  "warrior-warbringer-loadouts-0_5",
  "monk-leveling-loadouts-0_4",
  "druid-oracle-0_5",
];
const specs: Record<string, PobTreeSpec[]> = {};

beforeAll(async () => {
  for (const name of FIXTURES) {
    const xml = readFileSync(path.join(__dirname, "fixtures", "pob2", `${name}.xml`), "utf8");
    specs[name] = (await createImportedBuild("code", xml)).pob!.treeSpecs;
  }
});

const specOf = (nodes: number[], extra: Partial<PobTreeSpec> = {}): PobTreeSpec => ({
  id: "1",
  title: "Default",
  isActive: true,
  nodes,
  ...extra,
});

/** Sizes of the connected parts of what is allocated, biggest first. */
function partsOf({ allocated, edges }: AllocatedTree) {
  const taken = edges.filter((edge) => edgeWeaponSet(edge, allocated) !== undefined);
  const left = new Set(allocated.keys());
  const sizes: number[] = [];

  for (const first of left) {
    const part = [first];
    left.delete(first);
    for (const id of part) {
      for (const { from, to } of taken) {
        const next = from.id === id ? to.id : to.id === id ? from.id : undefined;
        if (next !== undefined && left.delete(next)) part.push(next);
      }
    }
    sizes.push(part.length);
  }

  return sizes.sort((left, right) => right - left);
}

describe("tree geometry", () => {
  it("places every node inside the bounds and leaves out pure artwork", () => {
    expect(TREE_NODES.size).toBe(5422 - 435);
    expect([...TREE_NODES.values()].every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
    // The start of Witch and Sorceress is at the top, that of Marauder and Warrior at the lower left.
    expect(TREE_NODES.get(54447)!.y).toBeLessThan(-1400);
    expect(TREE_NODES.get(47175)).toMatchObject({ kind: "classStart", x: expect.closeTo(-1271, 0), y: expect.closeTo(733, 0) });
  });

  it("draws arcs through both of their nodes, the short way round", () => {
    const arcs = TREE_EDGES.filter((edge) => edge.arc);
    expect(arcs.length).toBeGreaterThan(2500);

    for (const { from, to, arc } of arcs) {
      const { x, y, radius, start, end } = arc!;
      const ends = [start, end].map((angle) => [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius]);
      const distance = ([px, py]: number[], node: { x: number; y: number }) => Math.hypot(px - node.x, py - node.y);

      expect(Math.min(distance(ends[0], from), distance(ends[0], to))).toBeLessThan(0.1);
      expect(Math.min(distance(ends[1], from), distance(ends[1], to))).toBeLessThan(0.1);
      expect((end - start + 2 * Math.PI) % (2 * Math.PI)).toBeLessThanOrEqual(Math.PI + 1e-6);
    }
  });

  it("never bridges the gap between the tree and an ascendancy", () => {
    expect(TREE_EDGES.every(({ from, to }) => from.ascendancy === to.ascendancy)).toBe(true);
    expect(ASCENDANCY_AREAS).toHaveLength(26);
    expect(ASCENDANCY_AREAS.find(({ names }) => names[0] === "Lich")!.names).toEqual(["Lich", "Abyssal Lich"]);
  });

  it("finds the nearest node and tolerates a near miss", () => {
    const start = TREE_NODES.get(54447)!;
    const nodes = [...TREE_NODES.values()];

    expect(nodeAt(nodes, start.x, start.y, 0)).toBe(start);
    expect(nodeAt([start], start.x + start.radius + 5, start.y, 0)).toBeUndefined();
    expect(nodeAt([start], start.x + start.radius + 5, start.y, start.radius + 10)).toBe(start);
  });
});

describe("allocateTree", () => {
  it("accounts for every passive of every loadout: placed or counted as unknown", () => {
    for (const spec of FIXTURES.flatMap((name) => specs[name])) {
      const { allocated, visible } = allocateTree(spec);
      const shown = new Set(visible.map(({ id }) => id));

      expect(allocated.size + describePassives(spec).unknown).toBe(new Set(spec.nodes).size);
      expect([...allocated.keys()].every((id) => shown.has(id))).toBe(true);
    }
  });

  it("binds the passives of each weapon set to that set", () => {
    for (const spec of FIXTURES.flatMap((name) => specs[name])) {
      const { allocated, weaponSets } = allocateTree(spec);

      expect(weaponSets).toEqual(Object.keys(spec.weaponSetNodes ?? {}).map(Number).sort());
      for (const [id, set] of allocated) {
        expect(spec.weaponSetNodes?.[set]?.includes(id) ?? false).toBe(set > 0);
      }
    }
  });

  it("knows the choice of every allocated attribute passive", () => {
    for (const spec of FIXTURES.flatMap((name) => specs[name])) {
      const { allocated, attributes } = allocateTree(spec);

      for (const id of allocated.keys()) {
        expect(attributes.has(id)).toBe(TREE_NODES.get(id)!.kind === "attribute");
      }
    }
  });

  it("gives an unbroken path for builds made on the bundled tree", () => {
    // One part is the tree from the class start, the other the ascendancy.
    expect(partsOf(allocateTree(specs["witch-lich-1_0"][0]))).toEqual([116, 9]);
    expect(partsOf(allocateTree(specs["sorceress-stormweaver-1_0"][0]))).toEqual([62, 5]);
  });

  it("shows the passives Oracle unlocks only once they are unlocked", () => {
    const locked = (spec: PobTreeSpec) => allocateTree(spec).visible.filter((node) => node.unlockedBy?.includes(5571)).length;

    expect(locked(specs["witch-lich-1_0"][0])).toBe(0);
    expect(locked(specOf([5571]))).toBe([...TREE_NODES.values()].filter((node) => node.unlockedBy?.includes(5571)).length);
  });

  it("shows the passives of the chosen warband only", () => {
    const shown = (spec: PobTreeSpec) =>
      allocateTree(spec).visible.flatMap(({ option }) => (option ? [option.effect] : []));

    expect(shown(specOf([]))).toEqual([undefined, undefined, undefined, undefined]);
    expect(shown(specOf([635], { variantNodes: { 635: 20051 } }))).toEqual([20051, 20051, 20051, 20051]);
  });

  it("survives a loadout without passives and one with unknown ids only", () => {
    for (const spec of [specOf([]), specOf([1, 2, 99_999_999], { weaponSetNodes: { 1: [2] } }), { ...specOf([]), nodes: undefined }]) {
      const { allocated, weaponSets } = allocateTree(spec);
      expect(allocated.size).toBe(0);
      expect(weaponSets).toEqual([]);
    }
    expect(boundsOf([])).toBeUndefined();
    expect(boundsOf(TREE_NODES.values())).toEqual(TREE_BOUNDS);
  });
});

describe("edgeWeaponSet", () => {
  it("takes the set of either end, but never joins two sets", () => {
    const edge = TREE_EDGES[0];
    const between = (from?: number, to?: number) =>
      edgeWeaponSet(
        edge,
        new Map([[edge.from.id, from], [edge.to.id, to]].filter((entry): entry is [number, number] => entry[1] !== undefined)),
      );

    expect(between(0, 0)).toBe(0);
    expect(between(0, 2)).toBe(2);
    expect(between(1, 1)).toBe(1);
    expect(between(1, 2)).toBeUndefined();
    expect(between(0)).toBeUndefined();
  });
});

describe("describePassive", () => {
  it("names the chosen attribute", () => {
    const spec = specOf([722], { attributeNodes: { str: [], dex: [722], int: [] } });

    expect(describePassive(722, spec)).toEqual({ name: "Dexterity", stats: ["+5 to Dexterity"] });
    expect(describePassive(722, specOf([722]))).toEqual({ name: "Attribute", stats: ["+5 to any Attribute"] });
    expect(describePassive(99_999_999, spec)).toBeUndefined();
  });

  it("names what Abyssal Lich has in place of Lich", () => {
    expect(describePassive(2516, specOf([2516], { ascendancy: "Lich" }))!.name).toBe("Price of Power");
    expect(describePassive(2516, specOf([2516], { ascendancy: "Abyssal Lich" }))!.name).toBe("Steward of Kulemak");
  });
});
