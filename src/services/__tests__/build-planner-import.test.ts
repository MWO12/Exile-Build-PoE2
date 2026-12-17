// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import treeData from "@/data/poe2/tree.json";
import type { Build } from "@/domain/models";
import { getLocale, setLocale } from "@/i18n";
import { createPlannerExport } from "../build-planner-export";
import { groupImportFiles, stripPlannerMarkup } from "../build-planner-import";
import { createImportedBuild, rehydrateImportedBuild } from "../importer";
import { getActivePobItemSet, getActivePobSkillGroups, getSuggestedPobTreeSpecForLevel } from "../pob-selectors";
import { describeOrder, describePassives } from "../pob2-view";

const NODES = Object.entries((treeData as unknown as { nodes: Record<string, { n: string; sid: string; k: string; a?: string }> }).nodes);

/** Ids from the bundled tree by name, so the test survives a data refresh. */
function passive(name: string, kind: string, nth = 0) {
  const [id, node] = NODES.filter(([, entry]) => entry.n === name && entry.k === kind)[nth];
  return { id: Number(id), sid: node.sid };
}

const SMALL = passive("Spell Damage", "small");
const NOTABLE = passive("Open Mind", "notable");
const LATER = passive("Emboldening Lead", "notable");
const CHOICE = passive("Lucid Dreaming", "notable");
const [STR, DEX, INT, OPEN] = [0, 1, 2, 3].map((nth) => passive("Attribute", "attribute", nth));

const gem = (id: string) => `Metadata/Items/Gems/${id}`;
const step = (number: number, more = "") => `<b>{<m>{Allocation Step #${number}}}\r\n<s>{- }<i>{<s>{Next node: Choice of Mana}}${more}`;
const choose = (colour: string, text = "Attribute") =>
  `\r\n\r\n<b>{<m>{Option:}}\r\n<s>{<rgb(${colour})>{${text}} is recommended}`;

/** Two stages of one build as Maxroll writes them, with invented contents. */
const CAMPAIGN = {
  name: "Test Minions - Campaign",
  author: "Someone",
  link: "https://example.com/planner/1",
  description: "<s>{- Uses <rgb(27, 162, 155)>{Unearth}.\r\n- Second <b>{line}",
  ascendancy: "Witch1",
  passives: [
    // Files are not always in the order of the steps.
    { id: NOTABLE.sid, level_interval: [1, 100], additional_text: step(2) },
    { id: SMALL.sid, level_interval: [1, 100], additional_text: step(1) },
    { id: STR.sid, level_interval: [1, 100], additional_text: step(3, choose("200, 103, 110")) },
    { id: DEX.sid, level_interval: [1, 100], additional_text: step(4, choose("134, 189, 163")) },
    { id: INT.sid, level_interval: [1, 100], additional_text: step(5, choose("162, 207, 251")) },
    { id: OPEN.sid, level_interval: [1, 100], additional_text: step(6) },
  ],
  skills: [
    { id: gem("SkillGemFrostBomb"), level_interval: [0, 9] },
    {
      id: gem("SkillGemSummonSpectre"),
      level_interval: [10, 100],
      support_skills: [{ id: gem("SupportGemLastGasp"), level_interval: [10, 100] }, { id: gem("SupportGemMuster"), level_interval: [20, 100] }],
    },
  ],
  inventory_slots: [
    {
      inventory_id: "Weapon1",
      slot_x: 0,
      level_interval: [1, 100],
      additional_text: "Rattling Sceptre\r\n\r\n<b>{<m>{Stat Priority}}\r\n-------------------\r\n<s>{1. # to Spirit}\r\n<s>{2. # to Life}",
    },
    { inventory_id: "Trinket1", slot_x: 2, level_interval: [1, 100], additional_text: "Staunching Charm" },
    { inventory_id: "Belt1", slot_x: 0, level_interval: [1, 100], additional_text: "Anything with Life" },
  ],
};

const LATE = {
  ...CAMPAIGN,
  name: "Test Minions - Late (level 80)",
  passives: [
    { id: SMALL.sid, level_interval: [55, 100], additional_text: step(1) },
    { id: LATER.sid, level_interval: [55, 100], weapon_set: 2, additional_text: step(1) },
    { id: "no_such_passive", level_interval: [55, 100], additional_text: step(2) },
  ],
  skills: [{ id: gem("SkillGemUnearth"), level_interval: [60, 100] }],
  inventory_slots: [
    {
      inventory_id: "Boots1",
      slot_x: 0,
      level_interval: [60, 100],
      unique_name: "Bones of Ullr",
      additional_text: "<rgb(162, 207, 251)>{<b>{<m>{Lattice Sandals (Int Base)}}}",
    },
  ],
};

const importFiles = (...files: unknown[]) => {
  const sources = groupImportFiles(files.map((file) => JSON.stringify(file)));
  expect(sources).toHaveLength(1);
  return createImportedBuild("file", sources[0]);
};

/** What the views show for a level. */
function at(build: Build, level: number) {
  const spec = getSuggestedPobTreeSpecForLevel(build.pob, level)!;
  const pob = { ...build.pob!, activeTreeSpecId: spec.id };
  const set = getActivePobItemSet(pob)!;

  return {
    spec,
    skills: getActivePobSkillGroups(pob).map((group) => group.gems.map(({ name }) => name)),
    items: pob.items.filter(({ setId }) => setId === set.id),
    notes: Object.fromEntries(set.slots.map(({ name, note }) => [name, note])),
  };
}

describe("importing .build files", () => {
  it("turns the stages of a build into loadouts by level", async () => {
    // The order in which the files are picked does not matter.
    const build = await importFiles(LATE, CAMPAIGN);

    expect(build).toMatchObject({ name: "Test Minions", className: "Witch", ascendancy: "Infernalist", league: "1.0 Conquerors of Wraeclast" });
    expect(build.pob!.treeSpecs.map(({ title, levelHint }) => [title, levelHint])).toEqual([
      ["Level 1 · Campaign", 1],
      ["Level 10 · Campaign", 10],
      ["Level 20 · Campaign", 20],
      ["Level 55 · Late (level 80)", 55],
      ["Level 60 · Late (level 80)", 60],
    ]);
    expect(at(build, 9).skills).toEqual([["Frost Bomb"]]);
    expect(at(build, 10).skills).toEqual([["Spectre", "Last Gasp"]]);
    expect(at(build, 54).skills).toEqual([["Spectre", "Last Gasp", "Muster"]]);
  });

  it("keeps skills and gear of the stage before until the new ones start", async () => {
    const build = await importFiles(CAMPAIGN, LATE);

    expect(at(build, 55).spec.nodes).toContain(LATER.id);
    expect(at(build, 55).skills).toEqual([["Spectre", "Last Gasp", "Muster"]]);
    expect(at(build, 55).items.map(({ slot }) => slot)).toEqual(["Weapon 1", "Charm 1"]);
    expect(at(build, 60).skills).toEqual([["Unearth"]]);
    expect(at(build, 60).items).toMatchObject([
      { slot: "Boots", title: "Bones of Ullr", baseType: "Lattice Sandals", rarity: "UNIQUE" },
    ]);
  });

  it("starts with what a stage says later on when nothing comes before it", async () => {
    const build = await importFiles(LATE);

    expect(build.pob!.treeSpecs.map(({ title }) => title)).toEqual(["Level 55 · Late (level 80)"]);
    expect(at(build, 55).skills).toEqual([["Unearth"]]);
  });

  it("reads attribute choices, weapon sets and unknown passives", async () => {
    const build = await importFiles(CAMPAIGN, LATE);
    const { spec } = at(build, 1);
    const late = describePassives(at(build, 55).spec);

    expect(spec.attributeNodes).toEqual({ str: [STR.id], dex: [DEX.id], int: [INT.id] });
    expect(describePassives(spec)).toMatchObject({ points: 6, unknown: 0, attributes: { str: 1, dex: 1, int: 1, open: 1 } });
    expect(late).toMatchObject({ points: 2, weaponSetPoints: 1, unknown: 1 });
    expect(late.weaponSets).toMatchObject([{ set: 2, entries: [{ name: "Emboldening Lead" }] }]);
  });

  it("reads the choice of a passive from its own text, not from the line about the next one", async () => {
    const file = {
      name: "Monk",
      ascendancy: "Monk3",
      passives: [{ id: CHOICE.sid, additional_text: step(1, choose("136, 136, 255", "All Flames of Chayula that you manifest are Purple")) }],
    };
    const [spec] = (await importFiles(file)).pob!.treeSpecs;

    expect(spec).toMatchObject({ title: "Monk", levelHint: undefined });
    expect(describePassives(spec).ascendancy[0].stats).toContain("All Flames of Chayula that you manifest are Purple");
  });

  it("describes the order of the passives", async () => {
    const build = await importFiles(CAMPAIGN, LATE);

    expect(describeOrder(at(build, 1).spec)).toEqual([
      { set: 0, legs: [{ from: 1, to: 2, name: "Open Mind" }, { from: 3, to: 6, name: undefined }] },
    ]);
    expect(describeOrder(at(build, 55).spec)).toEqual([
      { set: 0, legs: [{ from: 1, to: 1, name: undefined }] },
      { set: 2, legs: [{ from: 1, to: 1, name: "Emboldening Lead" }] },
    ]);
  });

  it("skips steps of passives that the bundled tree no longer has", async () => {
    const { spec } = at(await importFiles(CAMPAIGN, LATE), 1);
    const stored = { ...spec, allocationSteps: { ...spec.allocationSteps, 999999999: 7 } };

    expect(describeOrder(stored)).toEqual(describeOrder(spec));
  });

  it("splits item texts into base and stats to look for", async () => {
    const { items, notes } = at(await importFiles(CAMPAIGN), 1);

    expect(items).toMatchObject([
      { slot: "Weapon 1", title: "Rattling Sceptre", rarity: "RARE" },
      { slot: "Charm 1", title: "Staunching Charm", rarity: "MAGIC" },
    ]);
    expect(notes).toEqual({ "Weapon 1": "1. # to Spirit\n2. # to Life", "Charm 1": undefined, Belt: "Anything with Life" });
  });

  it("shows the description as notes and not as a checklist, also after a restart", async () => {
    const build = await importFiles(CAMPAIGN);

    expect(build.notes).toBe("Someone\nhttps://example.com/planner/1\n\n- Uses Unearth.\n- Second line");
    expect(build.stages[0].checklist.map(({ type }) => type)).toEqual(["quest", "gem", "gear"]);
    expect(rehydrateImportedBuild(JSON.parse(JSON.stringify(build))).stages).toEqual(build.stages);
  });

  it("imports the same build again from its stored source", async () => {
    const build = await importFiles(CAMPAIGN, LATE);
    const again = await createImportedBuild(build.sourceType, build.sourceValue);

    expect(again.pob).toEqual(build.pob);
  });

  it("makes one build per planner and leaves PoB files alone", () => {
    const other = { ...CAMPAIGN, name: "Other - Campaign", link: "https://example.com/planner/2" };
    const sources = groupImportFiles([CAMPAIGN, other, LATE, CAMPAIGN].map((file) => JSON.stringify(file)).concat("<PathOfBuilding2/>"));

    expect(sources.map((source) => (source.startsWith("<") ? source : [JSON.parse(source)].flat().map(({ name }) => name)))).toEqual([
      ["Test Minions - Campaign", "Test Minions - Late (level 80)"],
      ["Other - Campaign"],
      "<PathOfBuilding2/>",
    ]);
  });

  it("keeps builds apart whose names only share the part before \" - \"", async () => {
    const minions = { name: "Lich - Minions", passives: [SMALL.sid] };
    const chaos = { name: "Lich - Chaos", passives: [NOTABLE.sid] };
    const sources = groupImportFiles([minions, chaos].map((file) => JSON.stringify(file)));

    expect(sources).toHaveLength(2);
    expect((await createImportedBuild("file", sources[0])).name).toBe("Lich - Minions");
  });

  it.each(["{", "[]", "{}", '{"name":"x"}', '{"name":"x","passives":[]}', '{"name":"x","passives":[null,3]}'])("rejects %s", async (source) => {
    await expect(createImportedBuild("file", source)).rejects.toThrow("not a valid .build file");
  });

  it("removes markup, also where a text was cut off", () => {
    expect(stripPlannerMarkup("<b>{<rgb(1, 2, 3)>{a}} < b\r\n<s>{c <i>{d}")).toBe("a < b\nc d");
  });

  it("leaves no open tag behind when removing one reveals another", () => {
    expect(stripPlannerMarkup("<<a>{b>{z")).toBe("z");
    expect(stripPlannerMarkup("<<a>{<b>{c>{z}")).toBe("z");
  });
});

describe("importing the app's own export", () => {
  const FIXTURES = path.join(__dirname, "fixtures", "pob2");
  const locale = getLocale();

  afterEach(() => setLocale(locale));

  it("reads the attribute choices back, also when the app spoke another language at export", async () => {
    const original = await createImportedBuild("code", readFileSync(path.join(FIXTURES, "witch-lich-1_0.xml"), "utf8"));
    setLocale("de");
    const exported = createPlannerExport(original).build;
    setLocale("en");
    const build = await importFiles(exported);

    expect(original.pob!.treeSpecs[0].attributeNodes).toBeDefined();
    expect(build.pob!.treeSpecs[0].attributeNodes).toEqual(original.pob!.treeSpecs.find(({ isActive }) => isActive)!.attributeNodes);
  });

  it.each(readdirSync(FIXTURES).filter((file) => file.endsWith(".xml")))("%s", async (file) => {
    const original = await createImportedBuild("code", readFileSync(path.join(FIXTURES, file), "utf8"));
    const specs = original.pob!.treeSpecs;
    const build = await importFiles(...specs.map(({ id }) => createPlannerExport(original, id).build));

    // The files have no levels, so they stay loadouts side by side.
    expect(build.pob!.treeSpecs).toHaveLength(specs.length);
    for (const [index, spec] of build.pob!.treeSpecs.entries()) {
      const [before, after] = [describePassives(specs[index]), describePassives(spec)];

      expect(spec).toMatchObject({ className: specs[index].className, ascendancy: specs[index].ascendancy });
      expect(after).toMatchObject({ points: before.points, ascendancyPoints: before.ascendancyPoints, weaponSetPoints: before.weaponSetPoints });
      expect(after.notables.map(({ name }) => name)).toEqual(before.notables.map(({ name }) => name));
    }
  });
});
