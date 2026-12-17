// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Build, PobData } from "@/domain/models";
import { parsePobItemDetailed } from "../pob-display";
import { createImportedBuild } from "../importer";

/**
 * The expected values were read from the XML files themselves, not from the importer's
 * output. See fixtures/pob2/README.md for where the builds come from.
 */

const FIXTURES = path.join(__dirname, "fixtures", "pob2");
const readFixture = (name: string) => readFileSync(path.join(FIXTURES, `${name}.xml`), "utf8");

async function importXml(xml: string): Promise<Build & { pob: PobData }> {
  const build = await createImportedBuild("code", xml);
  if (!build.pob) throw new Error("import returned no PoB data");
  return build as Build & { pob: PobData };
}

const activeTree = (pob: PobData) => pob.treeSpecs.find((spec) => spec.id === pob.activeTreeSpecId)!;
const activeGroups = (pob: PobData) => pob.skillGroups.filter((group) => group.isSelected);
const gemNames = (pob: PobData, label: string) =>
  activeGroups(pob).find((group) => group.label === label)?.gems.map((gem) => gem.name);

function activeItem(pob: PobData, slotName: string) {
  return pob.items.find((item) => item.setId === pob.activeItemSetId && item.slot === slotName);
}

const SUMMARY = [
  { file: "witch-lich-1_0", className: "Witch", ascendancy: "Lich", level: 71, trees: 1, nodes: 125, set1: 21, main: "Essence Drain" },
  { file: "sorceress-stormweaver-1_0", className: "Sorceress", ascendancy: "Stormweaver", level: 42, trees: 1, nodes: 67, set1: 10, main: "Ember Fusillade" },
  { file: "warrior-warbringer-loadouts-0_5", className: "Warrior", ascendancy: "Warbringer", level: 96, trees: 4, nodes: 153, set1: 24, main: "Earthshatter" },
  { file: "monk-leveling-loadouts-0_4", className: "Monk", ascendancy: "", level: 64, trees: 5, nodes: 80, set1: 0, main: "Staggering Palm" },
  { file: "druid-oracle-0_5", className: "Druid", ascendancy: "Oracle", level: 97, trees: 1, nodes: 155, set1: 23, main: "Lightning Bolt" },
];

it("has a summary row for every fixture", () => {
  const files = readdirSync(FIXTURES).filter((file) => file.endsWith(".xml"));
  expect(SUMMARY.map((row) => `${row.file}.xml`).sort()).toEqual(files.sort());
});

describe.each(SUMMARY)("$file", (expected) => {
  let build: Build & { pob: PobData };

  beforeAll(async () => {
    build = await importXml(readFixture(expected.file));
  });

  it("reads class, ascendancy, level and main skill", () => {
    expect(build.className).toBe(expected.className);
    expect(build.ascendancy).toBe(expected.ascendancy);
    expect(build.pob.level).toBe(expected.level);
    expect(build.name).toBe([expected.className, expected.ascendancy, expected.main].filter(Boolean).join(" "));
  });

  it("gets the same class from the tree ids alone", async () => {
    const xml = readFixture(expected.file).replace(/ (className|ascendClassName)="[^"]*"/g, "");
    const fromIds = await importXml(xml);

    expect([fromIds.className, fromIds.ascendancy]).toEqual([expected.className, expected.ascendancy]);
  });

  it("reads the active passive tree", () => {
    const tree = activeTree(build.pob);

    expect(build.pob.treeSpecs).toHaveLength(expected.trees);
    expect(tree.nodes).toHaveLength(expected.nodes);
    expect(tree.weaponSetNodes?.["1"]?.length ?? 0).toBe(expected.set1);
    expect(tree.weaponSetNodes?.["2"]?.length ?? 0).toBe(expected.set1);

    for (const nodes of Object.values(tree.weaponSetNodes ?? {})) {
      expect(tree.nodes).toEqual(expect.arrayContaining(nodes));
    }
  });

  it("sets nothing that only exists in PoE1", () => {
    expect(build.pob).not.toHaveProperty("bandit");
    expect(build.pob).not.toHaveProperty("pantheonMajor");
    expect(build.pob.items.every((item) => item.influences === undefined)).toBe(true);
    expect(
      build.pob.skillGroups.flatMap((group) => group.gems).every((gem) => !gem.isVaal && !gem.isAwakened && !gem.qualityType),
    ).toBe(true);
  });
});

describe("skills", () => {
  it("keeps supports apart from an active skill of the same name", async () => {
    const { pob } = await importXml(readFixture("witch-lich-1_0"));
    const gems = activeGroups(pob).flatMap((group) => group.gems).filter((gem) => gem.name === "Unleash");

    expect(gems.map((gem) => Boolean(gem.isSupport))).toEqual([false, true]);
  });

  it("names skills that an item grants and links them to the item", async () => {
    const { pob } = await importXml(readFixture("witch-lich-1_0"));
    const group = activeGroups(pob)[0];

    expect(group.gems.map((gem) => gem.name)).toEqual(["Chaos Bolt", "Withering Touch", "Rapid Casting II"]);
    expect(group.gems.map((gem) => Boolean(gem.isSupport))).toEqual([false, true, true]);
    expect(group.grantedBy).toBe("Corruption Edge, Withered Wand");
    expect(group.weaponSets).toEqual([1]);
  });

  it("recognises meta gems", async () => {
    const { pob } = await importXml(readFixture("witch-lich-1_0"));
    const gems = activeGroups(pob).flatMap((group) => group.gems);

    expect(gems.find((gem) => gem.name === "Blasphemy")?.isMeta).toBe(true);
    expect(gems.find((gem) => gem.name === "Essence Drain")?.isMeta).toBeUndefined();
  });

  it("uses the second active skill when the export says so", async () => {
    const { pob } = await importXml(readFixture("warrior-warbringer-loadouts-0_5"));

    expect(gemNames(pob, "Earthshatter")?.slice(0, 2)).toEqual(["Ancestral Warrior Totem", "Earthshatter"]);
  });

  it("does not invent a third weapon set for exports that only know two", async () => {
    const { pob } = await importXml(readFixture("warrior-warbringer-loadouts-0_5"));
    const groups = activeGroups(pob);

    expect(groups.find((group) => group.label === "Furious Slam")?.weaponSets).toEqual([1]);
    expect(groups.find((group) => group.label === "Scavenged Plating")?.weaponSets).toBeUndefined();
  });

  it("skips groups the author removed and groups without gems", async () => {
    const monk = await importXml(readFixture("monk-leveling-loadouts-0_4"));
    const warrior = await importXml(readFixture("warrior-warbringer-loadouts-0_5"));

    expect(activeGroups(monk.pob)).toHaveLength(6);
    expect(activeGroups(warrior.pob)).toHaveLength(
      [...readFixture("warrior-warbringer-loadouts-0_5").matchAll(/<SkillSet\b[^>]*id="4"[\s\S]*?<\/SkillSet>/g)][0][0]
        .split("<Skill ").slice(1).filter((skill) => !/^[^>]*removed="true"/.test(skill)).length,
    );
  });

  it("keeps disabled gems, marked as disabled", async () => {
    const { pob } = await importXml(readFixture("monk-leveling-loadouts-0_4"));
    const gems = activeGroups(pob)[0].gems;

    expect(gems.filter((gem) => !gem.enabled).map((gem) => gem.name)).toEqual(["Physical Mastery"]);
  });
});

describe("loadouts", () => {
  it("matches trees, item sets and skill sets by title", async () => {
    const { pob } = await importXml(readFixture("warrior-warbringer-loadouts-0_5"));
    const titles = ["Default", "Currency Grind", "Expensive Defenses", "Final Touches"];

    expect(pob.treeSpecs.map((spec) => spec.title)).toEqual(titles);
    expect(pob.itemSets.map((set) => set.title)).toEqual(titles);
    expect([...new Set(pob.skillGroups.map((group) => group.setTitle))]).toEqual(titles);
    expect(activeTree(pob).title).toBe("Final Touches");
    expect(pob.itemSets.find((set) => set.isActive)?.title).toBe("Final Touches");
  });

  it("picks the last tree when it is the active one", async () => {
    const { pob } = await importXml(readFixture("monk-leveling-loadouts-0_4"));

    expect(activeTree(pob).title).toBe("INTERDULIO");
    expect(activeTree(pob).attributeNodes?.str).toHaveLength(12);
  });
});

describe("texts for builds without named loadouts", () => {
  const texts = (build: Build) => [
    build.summary.nextUpgrade,
    ...build.labs.map((card) => card.ascendancyChoice),
    ...build.stages.flatMap((stage) => [
      stage.title,
      stage.summary,
      ...stage.passives.map((passive) => passive.targetName),
      ...stage.checklist.map((item) => item.text),
    ]),
  ];

  it("leaves out PoB2's name for an untitled set", async () => {
    const build = await importXml(readFixture("witch-lich-1_0"));

    expect(texts(build).filter((text) => /Default/.test(text))).toEqual([]);
    expect(build.stages[0].title).toBe("Whole build");
    expect(build.stages[0].checklist[0].text).toBe("Follow the passive tree");
  });

  it("keeps it when the build has several loadouts to tell apart", async () => {
    const xml = readFixture("warrior-warbringer-loadouts-0_5")
      .replace(/activeSpec="4"/, 'activeSpec="1"')
      .replace(/activeItemSet="4"/, 'activeItemSet="1"');
    const build = await importXml(xml);

    expect(build.stages[0].title).toBe("Default");
    expect(build.stages[0].checklist.map((item) => item.text)).toContain("Review gear from set Default");
  });
});

describe("items", () => {
  it("reads name, base and rune sockets", async () => {
    const { pob } = await importXml(readFixture("witch-lich-1_0"));

    expect(activeItem(pob, "Weapon 1")).toMatchObject({
      title: "Corruption Edge",
      baseType: "Withered Wand",
      itemLevel: 55,
      runeSockets: 1,
      runes: ["Greater Iron Rune"],
    });
  });

  it("finds the base inside a magic item's name", async () => {
    const { pob } = await importXml(readFixture("witch-lich-1_0"));

    expect(activeItem(pob, "Charm 1")?.baseType).toBe("Staunching Charm");
    expect(activeItem(pob, "Flask 1")?.baseType).toBe("Transcendent Life Flask");
  });

  it("reads twice corrupted items and all their runes", async () => {
    const { pob } = await importXml(readFixture("druid-oracle-0_5"));

    expect(activeItem(pob, "Weapon 1")).toMatchObject({ corrupted: true, quality: 20, runeSockets: 5 });
    expect(activeItem(pob, "Weapon 1")?.runes).toContain("Legacy of Lifesprig");
  });

  it("tells runes, implicits and the special mod kinds apart", async () => {
    const { pob } = await importXml(readFixture("witch-lich-1_0"));
    const { mods } = parsePobItemDetailed(activeItem(pob, "Weapon 1")!.rawText);

    expect(mods.map((mod) => mod.source)).toEqual([
      "rune", "rune", "implicit", "fractured", "unknown", "unknown", "unknown", "desecrated", "desecrated", "crafted",
    ]);
    expect(mods[2].text).toBe("Grants Skill: Level 13 Chaos Bolt");
  });

  it("drops the lines of unselected variants and still counts implicits correctly", () => {
    const { mods } = parsePobItemDetailed(
      [
        "Rarity: UNIQUE", "Test Ring", "Ruby Ring",
        "Variant: A", "Variant: B", "Variant: C",
        "Selected Variant: 2", "Has Alt Variant: true", "Selected Alt Variant: 3",
        "Implicits: 2", "{variant:1}first", "{variant:2}second", "{variant:1}third", "{variant:3}fourth", "fifth",
      ].join("\n"),
    );

    expect(mods).toEqual([
      { text: "second", source: "implicit" },
      { text: "fourth", source: "unknown" },
      { text: "fifth", source: "unknown" },
    ]);
  });
});

describe("notes", () => {
  it("removes the colour codes and turns a trial into a checklist entry", async () => {
    const build = await importXml(readFixture("monk-leveling-loadouts-0_4"));
    const checklist = build.stages.flatMap((stage) => stage.checklist);

    expect(build.pob.notes).toContain("Glacial Cascade");
    expect(build.pob.notes).not.toMatch(/\^x?[0-9A-F]/);
    expect(checklist.find((item) => item.type === "trial")?.text).toContain("Trial of the Sekhemas");
    expect(checklist.some((item) => item.type === "lab")).toBe(false);
  });
});

describe("rejected input", () => {
  it("shows the main process's message without Electron's wrapper", async () => {
    window.desktop = {
      resolvePobSource: () =>
        Promise.reject(new Error("Error invoking remote method 'pob:resolve-source': Error: Invalid Pastebin link.")),
    } as unknown as typeof window.desktop;

    try {
      const message = await createImportedBuild("link", "https://pastebin.com/").catch((error: Error) => error.message);
      expect(message).toBe("Invalid Pastebin link.");
    } finally {
      delete (window as Partial<Window>).desktop;
    }
  });

  it("refuses a Path of Exile 1 export", async () => {
    await expect(
      importXml('<?xml version="1.0"?><PathOfBuilding><Build level="1" className="Witch"/></PathOfBuilding>'),
    ).rejects.toThrow(/Path of Exile 1/);
  });
});
