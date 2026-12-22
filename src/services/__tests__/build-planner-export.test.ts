// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import treeData from "@/data/poe2/tree.json";
import { createPlannerExport } from "../build-planner-export";
import { createImportedBuild } from "../importer";

/** The format has no public schema file, so this checks the documented fields by hand. */
const FIXTURES = path.join(__dirname, "fixtures", "pob2");
const FILES = readdirSync(FIXTURES).filter((file) => file.endsWith(".xml"));
const load = (file: string) => createImportedBuild("code", readFileSync(path.join(FIXTURES, file), "utf8"));
const SIDS = new Set(Object.values((treeData as unknown as { nodes: Record<string, { sid: string }> }).nodes).map((n) => n.sid));

type Entry = Record<string, unknown>;
const GEM_ID = /^Metadata\/Items\/Gems?\/\w+$/i;

function checkEntry(entry: Entry, fields: Record<string, (value: any) => boolean>, required: string[]) {
  expect(Object.keys(entry)).toEqual(expect.arrayContaining(required));
  for (const [key, value] of Object.entries(entry)) {
    expect(fields[key]?.(value), `${key}: ${JSON.stringify(value)}`).toBe(true);
  }
}

const isText = (value: unknown) =>
  typeof value === "string" && value !== "" && value.split("{").length === value.split("}").length;

function checkBuild(build: any) {
  const gem = { id: (id: string) => GEM_ID.test(id), additional_text: isText };
  checkEntry(
    build,
    { name: isText, description: isText, ascendancy: (id) => /^[A-Z][a-z]+\d$/.test(id), passives: Array.isArray, skills: Array.isArray, inventory_slots: Array.isArray },
    ["name"],
  );
  for (const passive of build.passives) {
    checkEntry(passive, { id: (id) => SIDS.has(id), weapon_set: (set) => [1, 2, 3].includes(set), additional_text: isText }, ["id"]);
  }
  for (const skill of build.skills) {
    checkEntry(skill, { ...gem, support_skills: (list) => list.length > 0 }, ["id"]);
    for (const support of skill.support_skills ?? []) checkEntry(support, gem, ["id"]);
  }
  for (const slot of build.inventory_slots) {
    checkEntry(
      slot,
      { inventory_id: (id) => /^(Weapon|Offhand|Ring)[123]$|^(Helm|BodyArmour|Gloves|Boots|Amulet|Belt|Flask)1$/.test(id), slot_x: Number.isInteger, slot_y: (y) => y === 0, unique_name: isText, additional_text: isText },
      ["inventory_id", "slot_x", "slot_y"],
    );
  }
  const places = build.inventory_slots.map((slot: Entry) => `${slot.inventory_id}:${slot.slot_x}`);
  expect(new Set(places).size).toBe(places.length);
}

describe.each(FILES)("%s", (file) => {
  it("writes every loadout in the documented format", async () => {
    const build = await load(file);
    for (const spec of build.pob!.treeSpecs) {
      const { build: exported, skipped } = createPlannerExport(build, spec.id);
      checkBuild(JSON.parse(JSON.stringify(exported)));
      // Only start nodes may be missing without being reported.
      expect(new Set(spec.nodes).size - exported.passives.length - skipped.passives.length).toBeLessThanOrEqual(3);
    }
  });
});

describe("createPlannerExport", () => {
  it("exports weapon sets, uniques, charms and item-bound skills of the Lich", async () => {
    const { build } = createPlannerExport(await load("witch-lich-1_0.xml"));
    expect(build.ascendancy).toBe("Witch3");
    expect(build.passives.filter((passive) => passive.weapon_set === 1)).toHaveLength(21);
    expect(build.passives.filter((passive) => passive.weapon_set === 2)).toHaveLength(21);
    expect(build.skills[0].id).toBe("Metadata/Items/Gems/SkillGemEssenceDrain");
    expect(build.inventory_slots.find((slot) => slot.inventory_id === "Helm1")?.unique_name).toBe("Atziri's Disdain");
    expect(build.inventory_slots.filter((slot) => slot.inventory_id === "Flask1").map((slot) => slot.slot_x).sort()).toEqual([0, 1, 2, 3, 4]);
  });

  it("gives each loadout its own name and content, and leaves the build alone", async () => {
    const build = await load("monk-leveling-loadouts-0_4.xml");
    const before = JSON.stringify(build);
    const names = build.pob!.treeSpecs.map((spec) => createPlannerExport(build, spec.id).build.name);
    expect(new Set(names).size).toBe(5);
    expect(names[0]).toBe("Monk Staggering Palm · ATO 1");
    expect(JSON.stringify(build)).toBe(before);
  });

  it("never writes meta gems, but the skills inside them", async () => {
    const build = await load("witch-lich-1_0.xml");
    const group = build.pob!.skillGroups.find((entry) => entry.gems[0]?.name === "Essence Drain")!;
    group.gems.unshift({ id: "m", name: "Test Meta", rawName: "m", enabled: true, isMeta: true, gemId: "Metadata/Items/Gems/SkillGemTestMeta" });
    const skill = createPlannerExport(build).build.skills.find((entry) => entry.id.endsWith("EssenceDrain"));
    expect(skill?.additional_text).toContain("Test Meta");
    expect(JSON.stringify(createPlannerExport(build).build)).not.toContain("SkillGemTestMeta");
  });

  it("reports what it cannot map", async () => {
    const build = await load("druid-oracle-0_5.xml");
    build.pob!.treeSpecs[0].nodes!.push(9999999);
    const { skipped } = createPlannerExport(build);
    expect(skipped.passives).toHaveLength(2);
    expect(skipped.passives).toContain(9999999);
    expect(skipped.slots).toContain("Arm 1");
  });

  it("keeps markup in notes only when the braces add up", async () => {
    const build = await load("witch-lich-1_0.xml");
    const slot = build.pob!.itemSets[0].slots.find((entry) => entry.name === "Helmet")!;
    const helmText = () => createPlannerExport(build).build.inventory_slots.find((entry) => entry.inventory_id === "Helm1")!.additional_text!;
    slot.note = "<b>{Buy early}";
    expect(helmText()).toMatch(/^<b>\{Buy early\}/);
    slot.note = "}broken{";
    expect(helmText()).toMatch(/^broken\n/);
  });
});
