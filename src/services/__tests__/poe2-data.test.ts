import { describe, expect, it } from "vitest";
import gems from "@/data/poe2/gems.json";
import bases from "@/data/poe2/base-items.json";
import tree from "@/data/poe2/tree.json";
import { POE2_CLASSES, CLASS_ID_TO_NAME, ASCENDANCY_BY_CLASS_ID } from "@/domain/poe2-classes";

/**
 * Spot checks on the generated PoE2 data (`npm run data:poe2`). Values are pinned to
 * the PoB2 commit named in each file's `source`; when that commit is bumped, update
 * the expectations that moved and read the diff of src/data/poe2 first.
 */

const PINNED = { repo: "PathOfBuildingCommunity/PathOfBuilding-PoE2", commit: "3d6df1a" };

type TreeNode = {
  n: string; sid: string; g: number; o: number; oi: number; c: number[]; s?: string[]; k: string; a?: string;
  sw?: string[]; v?: Record<string, { id: number; n: string; s: string[] }>; op?: unknown[]; mc?: string;
  co?: Array<number | null>; vr?: { n: number; e?: number };
};
const nodes = tree.nodes as unknown as Record<string, TreeNode>;

describe("PoE2 data provenance", () => {
  it("every file names the same pinned PoB2 commit", () => {
    for (const file of [gems, bases, tree]) expect(file.source).toMatchObject(PINNED);
  });
});

describe("PoE2 gems", () => {
  const actives = gems.actives as Record<string, { id: string; attr: string; types: string[]; spirit?: number; meta?: boolean }>;
  const supports = gems.supports as Record<string, { id: string; attr: string; requires: string[]; excludes: string[]; family?: string; lineage?: boolean }>;

  it("has the expected volume", () => {
    expect(Object.keys(actives)).toHaveLength(314);
    expect(Object.keys(supports)).toHaveLength(628);
  });

  it("reads Spirit reservation and attribute", () => {
    expect(actives["Herald of Ice"]).toMatchObject({ id: "HeraldOfIcePlayer", attr: "int", spirit: 30 });
    expect(actives["Herald of Ice"].types).toContain("HasReservation");
  });

  it("flags meta gems, which the Build Planner does not accept", () => {
    expect(actives["Cast on Critical"].meta).toBe(true);
    expect(actives["Herald of Ice"].meta).toBeUndefined();
  });

  it("keeps support requirements and exclusions", () => {
    expect(supports["Aftershock I"]).toMatchObject({ id: "SupportAftershockChancePlayer", attr: "str", requires: ["Slam"], family: "Aftershock" });
    expect(supports["Aftershock I"].excludes).toContain("Triggered");
  });

  it("holds only well-formed entries and no placeholder names", () => {
    for (const [name, gem] of [...Object.entries(actives), ...Object.entries(supports)]) {
      expect(name).not.toMatch(/[{}]/);
      expect(["str", "dex", "int", "none"]).toContain(gem.attr);
      expect(gem.id).toMatch(/^[A-Za-z][A-Za-z0-9_]*$/);
    }
    const ids = [...Object.values(actives), ...Object.values(supports)].map((gem) => gem.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("PoE2 base items", () => {
  const list = bases.bases as { id: string; name: string; type: string; subType?: string; level: number; str?: number; sockets?: number; armour?: Record<string, number>; weapon?: Record<string, number> }[];

  it("has the expected volume and unique metadata ids", () => {
    expect(list).toHaveLength(1594);
    expect(new Set(list.map((base) => base.id)).size).toBe(list.length);
    // The game data itself mixes cases (e.g. "Metadata/items/Weapons/..." for the
    // Demigods bases), so any id comparison against GGG ids must ignore case.
    for (const base of list) expect(base.id).toMatch(/^Metadata\/Items\//i);
  });

  it("carries requirements, defences and weapon stats", () => {
    const plate = list.find((base) => base.name === "Steel Plate");
    expect(plate).toMatchObject({ id: "Metadata/Items/Armours/BodyArmours/FourBodyStr6", type: "Body Armour", subType: "Armour", level: 27, str: 45, sockets: 4 });
    expect(plate?.armour).toMatchObject({ Armour: 228 });

    const crossbow = list.find((base) => base.name === "Makeshift Crossbow");
    expect(crossbow).toMatchObject({ id: "Metadata/Items/Weapons/TwoHandWeapons/Crossbows/FourCrossbow1", type: "Crossbow", level: 0 });
    expect(crossbow?.weapon).toMatchObject({ PhysicalMin: 6, PhysicalMax: 11 });
  });

  it("includes the PoE2-only item types", () => {
    const types = new Set(list.map((base) => base.type));
    for (const type of ["Crossbow", "Spear", "Flail", "Focus", "Talisman", "Trap", "Quiver", "Charm"]) expect(types).toContain(type);
  });
});

describe("PoE2 passive tree", () => {
  it("has the expected volume", () => {
    expect(Object.keys(nodes)).toHaveLength(5422);
    expect(Object.keys(tree.groups)).toHaveLength(2046);
  });

  it("decodes a plain node and a keystone with a real line break", () => {
    expect(nodes["4"]).toMatchObject({ n: "Shock Chance", sid: "lightning14", k: "small", s: ["15% increased chance to Shock"] });
    expect(nodes["52"]).toMatchObject({ n: "Zealot's Oath", sid: "passive_keystone_zealots_oath", k: "keystone" });
    expect(nodes["52"].s?.[0]).toContain("\n");
    expect(nodes["52"].s?.[0]).not.toContain("\\n");
  });

  it("resolves every connection and group, and ids are unique stringIds", () => {
    const groups = tree.groups as Record<string, [number, number]>;
    const sids = new Set<string>();
    for (const [id, node] of Object.entries(nodes)) {
      for (const target of node.c) expect(nodes[target], `node ${id} -> ${target}`).toBeDefined();
      expect(groups[node.g], `node ${id} group`).toBeDefined();
      sids.add(node.sid);
    }
    expect(sids.size).toBe(Object.keys(nodes).length);
  });

  it("models attribute choices once and class-specific variants per node", () => {
    expect(tree.attributeOptions.map((option) => option.n)).toEqual(["Strength", "Dexterity", "Intelligence"]);
    expect(Object.values(nodes).filter((node) => node.k === "attribute")).toHaveLength(305);
    expect(nodes["97"].v).toMatchObject({ Duelist: { id: 15734 }, Mercenary: { id: 13874 } });
  });

  it("keeps how connections are drawn, in the order of the connections", () => {
    const drawn = Object.values(nodes).filter((node) => node.co);

    expect(drawn.length).toBe(1786);
    expect(drawn.every((node) => node.co!.length === node.c.length)).toBe(true);
    // Arc radii are orbit numbers; null forces a straight line.
    expect(drawn.flatMap((node) => node.co!).every((orbit) => orbit === null || Math.abs(orbit) < tree.orbitRadii.length)).toBe(true);
    expect(nodes["144"]).toMatchObject({ c: [26598, 26098], co: [null, 0] });
  });

  it("names the choice that brings a warband passive, and what Abyssal Lich has instead", () => {
    expect(nodes["2349"].vr).toEqual({ n: 635, e: 20051 });
    expect(nodes["2714"].vr).toEqual({ n: 635 });
    expect(nodes["2516"]).toMatchObject({ n: "Price of Power", v: { "Abyssal Lich": { n: "Steward of Kulemak" } } });
  });

  it("models switchable ascendancy nodes (Lich / Abyssal Lich)", () => {
    expect(nodes["59"]).toMatchObject({ n: "Incessant Cacophony", a: "Lich", sw: ["Abyssal Lich"] });
  });
});

describe("PoE2 classes", () => {
  it("lists the 10 PoE2 classes with ids from PoB2", () => {
    expect(POE2_CLASSES.map((cls) => cls.name)).toEqual(["Witch", "Ranger", "Duelist", "Shadow", "Warrior", "Sorceress", "Huntress", "Mercenary", "Monk", "Druid"]);
    expect(CLASS_ID_TO_NAME["7"]).toBe("Sorceress");
    expect(CLASS_ID_TO_NAME["5"]).toBeUndefined();
  });

  it("keeps ascendancies in PoB order, including the Lich replacement", () => {
    expect(ASCENDANCY_BY_CLASS_ID["1"]).toEqual({ "1": "Infernalist", "2": "Blood Mage", "3": "Lich", "4": "Abyssal Lich" });
    expect(ASCENDANCY_BY_CLASS_ID["11"]).toEqual({ "1": "Oracle", "2": "Shaman" });
  });

  it("points every class and ascendancy at a start node of the right kind", () => {
    for (const cls of POE2_CLASSES) {
      expect(nodes[String(cls.startNode)].k, cls.name).toBe("classStart");
      for (const asc of cls.ascendancies) {
        if (asc.replaces) continue;
        expect(nodes[String(asc.startNode)]?.k, asc.name).toBe("ascStart");
        expect(nodes[String(asc.startNode)].a).toBe(asc.id);
      }
    }
  });
});
