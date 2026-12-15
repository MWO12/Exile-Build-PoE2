// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { PobData } from "@/domain/models";
import { createImportedBuild } from "../importer";
import { getActivePobItemSet, getActivePobSkillGroups, getActivePobTreeSpec } from "../pob-selectors";
import { getBuildTabs, resolveBuildTab } from "../build-tabs";
import { describeGear, describePassives, describeSkills, gearAreaOf, getPreviousTreeSpec } from "../pob2-view";

async function importFixture(name: string): Promise<PobData> {
  const xml = readFileSync(path.join(__dirname, "fixtures", "pob2", `${name}.xml`), "utf8");
  return (await createImportedBuild("code", xml)).pob!;
}

describe("describePassives", () => {
  it("counts points like the game: both weapon sets share them, start nodes are free", async () => {
    const pob = await importFixture("witch-lich-1_0");
    const overview = describePassives(getActivePobTreeSpec(pob)!);

    // Level 71: 70 points from levels and 24 from quests.
    expect(overview.points).toBe(94);
    expect(overview.weaponSetPoints).toBe(21);
    expect(overview.ascendancyPoints).toBe(8);
    expect(overview.unknown).toBe(0);
  });

  it("separates keystones, ascendancy and weapon-set notables", async () => {
    const pob = await importFixture("witch-lich-1_0");
    const overview = describePassives(getActivePobTreeSpec(pob)!);
    const inSets = overview.weaponSets.flatMap(({ entries }) => entries);

    expect(overview.keystones).toHaveLength(1);
    expect(overview.ascendancy).toHaveLength(4);
    expect(overview.notables.length + inSets.length).toBe(22);
    expect(overview.notables.every((entry) => entry.name && entry.stats.length > 0)).toBe(true);
  });

  it("marks what changed since the loadout before", async () => {
    const pob = await importFixture("monk-leveling-loadouts-0_4");
    const [first, second] = pob.treeSpecs;

    expect(getPreviousTreeSpec(pob, first)).toBeUndefined();
    expect(getPreviousTreeSpec(pob, second)).toBe(first);
    expect(describePassives(first).notables.some((entry) => entry.isNew)).toBe(false);

    const overview = describePassives(second, first);
    const kept = overview.notables.filter((entry) => !entry.isNew).length;

    expect(overview.notables).toHaveLength(8);
    expect(kept + overview.removed.length).toBe(describePassives(first).notables.length);
  });

  it("reports passives the bundled tree no longer has", async () => {
    const pob = await importFixture("monk-leveling-loadouts-0_4");
    expect(describePassives(pob.treeSpecs[3]).unknown).toBe(8);
  });
});

describe("describeSkills", () => {
  it("puts the main skill first and lists gemless skills apart", async () => {
    const pob = await importFixture("warrior-warbringer-loadouts-0_5");
    const { rows, automatic } = describeSkills(getActivePobSkillGroups(pob), pob.mainSkill);

    expect(rows[0].isMain).toBe(true);
    expect(rows.filter((row) => row.isMain)).toHaveLength(1);
    // The totem is the meta gem that holds the main skill.
    expect(rows[0].skills.map((gem) => gem.name)).toEqual(["Ancestral Warrior Totem", "Earthshatter"]);
    expect(automatic).toContain("Thorns");
  });

  it("keeps switched-off gems out of the supports", async () => {
    const pob = await importFixture("monk-leveling-loadouts-0_4");
    const row = describeSkills(getActivePobSkillGroups(pob), pob.mainSkill).rows[0];

    expect(row.unused.map((gem) => gem.name)).toEqual(["Physical Mastery"]);
    expect(row.supports).toHaveLength(4);
  });

  it("loses no gem", async () => {
    const pob = await importFixture("druid-oracle-0_5");
    const groups = getActivePobSkillGroups(pob);
    const { rows, automatic } = describeSkills(groups, pob.mainSkill);
    const shown = new Set([
      ...automatic,
      ...rows.flatMap((row) => [...row.skills, ...row.supports, ...row.unused]).map((gem) => gem.name),
    ]);

    expect(groups.flatMap((group) => group.gems).filter((gem) => !shown.has(gem.name))).toEqual([]);
  });
});

describe("describeGear", () => {
  it.each([
    ["Weapon 1", "weapons1"],
    ["Weapon 2 Swap", "weapons2"],
    ["Body Armour", "armour"],
    ["Ring 3", "jewellery"],
    ["Charm 2", "charms"],
    ["Gloves Jewel Socket 1", "jewels"],
    ["Leg 1", "other"],
    [undefined, "other"],
  ])("sorts %s into %s", (slot, area) => {
    expect(gearAreaOf(slot)).toBe(area);
  });

  it("shows every item of the set exactly once", async () => {
    const pob = await importFixture("druid-oracle-0_5");
    const { areas, missing } = describeGear(pob, getActivePobItemSet(pob));
    const shown = Object.values(areas).flat();

    expect(shown).toHaveLength(21);
    expect(new Set(shown.map((item) => item.id)).size).toBe(21);
    expect(areas.weapons2.map((item) => item.slot)).toEqual(["Weapon 1 Swap", "Weapon 2 Swap"]);
    expect(missing).toEqual([]);
  });

  it("names the slots a levelling set leaves open", async () => {
    const pob = await importFixture("monk-leveling-loadouts-0_4");
    const { missing } = describeGear(pob, pob.itemSets.at(-1));

    expect(missing).toEqual(["Helmet", "Boots", "Amulet", "Ring 1", "Ring 2", "Belt"]);
  });
});

describe("build tabs", () => {
  it("hides the character cards for imported builds and falls back from them", () => {
    expect(getBuildTabs({ sourceType: "code" })).toEqual(["overview", "tree", "gems", "gear", "notes"]);
    expect(getBuildTabs({ sourceType: "random" })).toContain("labs");
    expect(resolveBuildTab({ sourceType: "link" }, "labs")).toBe("overview");
    expect(resolveBuildTab({ sourceType: "random" }, "labs")).toBe("labs");
  });
});
