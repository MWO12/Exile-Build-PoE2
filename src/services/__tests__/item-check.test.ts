// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Build, StatPriority, UserProgress } from "@/domain/models";
import { createImportedBuild, createInitialProgress } from "@/services/importer";
import {
  ALL_LOADOUTS,
  checkItemText,
  effectivePriorities,
  type ItemCheckResult,
  pobSuggestions,
  priorityScopeOf,
  setSlotPriorities,
  slotsForBaseType,
  statMatches,
} from "@/services/item-check";
import { normalizeStat } from "@/services/item-text";
import { baseNames } from "@/services/search-texts";

/** The item check of P9: real item texts against priorities and PoB2 builds. */

const ITEMS = path.join(__dirname, "fixtures", "items");
const POB = path.join(__dirname, "fixtures", "pob2");
// The game copies with CRLF. A Windows checkout may already have CRLF, so normalise first.
const item = (name: string) => readFileSync(path.join(ITEMS, `${name}.txt`), "utf8").replace(/\r?\n/g, "\r\n");

let stormweaver: Build;
let lich: Build;

beforeAll(async () => {
  stormweaver = await createImportedBuild("code", readFileSync(path.join(POB, "sorceress-stormweaver-1_0.xml"), "utf8"));
  lich = await createImportedBuild("code", readFileSync(path.join(POB, "witch-lich-1_0.xml"), "utf8"));
});

function withPriorities(build: Build, slot: string, entries: StatPriority[], scope = ALL_LOADOUTS, level?: number): UserProgress {
  const progress = createInitialProgress(build);
  return {
    ...progress,
    ...(level !== undefined && { playerLevel: level }),
    statPriorities: setSlotPriorities(undefined, scope, slot, entries),
  };
}

function check(name: string, build?: Build, progress?: UserProgress): ItemCheckResult {
  const result = checkItemText(item(name), { build, progress });
  if (!result) throw new Error("no result");
  return result;
}

const marked = (result: ItemCheckResult) =>
  result.lines.filter((line) => line.mark).map((line) => `${line.mark}: ${line.text}`);

describe("slots and stats", () => {
  it("knows which slots take a base type", () => {
    expect(slotsForBaseType("Body Armour")).toEqual(["Body Armour"]);
    expect(slotsForBaseType("Ring")).toEqual(["Ring 1", "Ring 2", "Ring 3"]);
    expect(slotsForBaseType("Focus")).toEqual(["Weapon 2", "Weapon 2 Swap"]);
    expect(slotsForBaseType("Bow")).toEqual(["Weapon 1", "Weapon 1 Swap"]);
    expect(slotsForBaseType("Wand")[0]).toBe("Weapon 1");
    expect(slotsForBaseType(undefined)).toEqual([]);
  });

  it("matches templates, and stats typed without numbers", () => {
    expect(statMatches(normalizeStat("+# to maximum Life"), "+# to maximum Life")).toBe(true);
    expect(statMatches(normalizeStat("+70 to maximum life"), "+# to maximum Life")).toBe(true);
    expect(statMatches(normalizeStat("maximum Life"), "#% increased maximum Life")).toBe(true);
    expect(statMatches(normalizeStat("+# to maximum Life"), "+# to maximum Mana")).toBe(false);
    expect(statMatches(normalizeStat("#% increased Energy Shield"), "#% increased Armour and Energy Shield")).toBe(false);
  });
});

describe("priorities of a slot", () => {
  it("suggests the explicit mods of the PoB2 item as wanted", () => {
    expect(pobSuggestions(stormweaver.pob, "Body Armour")).toEqual([
      { stat: "+# to maximum Energy Shield", key: "# to maximum energy shield", value: 45 },
      { stat: "#% increased Energy Shield", key: "#% increased energy shield", value: 21 },
      { stat: "+# to maximum Life", key: "# to maximum life", value: 34 },
      { stat: "# Life Regeneration per second", key: "# life regeneration per second", value: 2 },
    ]);
    // Rune mods are the player's choice, not the item's.
    expect(pobSuggestions(lich.pob, "Weapon 1").map((entry) => entry.stat)).not.toContain("#% increased Spell Damage");
    expect(pobSuggestions(stormweaver.pob, "Weapon 2")).toEqual([]);
  });

  it("puts the loadout's own entries first, then those for all loadouts, then PoB2", () => {
    const scope = priorityScopeOf(stormweaver)!;
    const progress = createInitialProgress(stormweaver);
    progress.statPriorities = setSlotPriorities(
      setSlotPriorities(undefined, ALL_LOADOUTS, "Body Armour", [
        { stat: "+# to maximum Life", level: "wanted" },
        { stat: "+#% to Fire Resistance", level: "required" },
      ]),
      scope,
      "Body Armour",
      [
        { stat: "+# to maximum Life", level: "required", min: 60 },
        { stat: "# Life Regeneration per second", level: "ignore" },
      ],
    );

    const priorities = effectivePriorities(stormweaver, progress, "Body Armour");
    expect(priorities.map(({ stat, level, source }) => `${source} ${level}: ${stat}`)).toEqual([
      "user required: +# to maximum Life",
      "user ignore: # Life Regeneration per second",
      "user required: +#% to Fire Resistance",
      "pob wanted: +# to maximum Energy Shield",
      "pob wanted: #% increased Energy Shield",
    ]);
    expect(priorities[0]).toMatchObject({ min: 60, scope });
    expect(priorities[3].hint).toBe(45);
  });

  it("keeps rows that are still being typed and drops empty containers", () => {
    const table = setSlotPriorities(undefined, ALL_LOADOUTS, "Boots", [{ stat: "", level: "wanted" }]);
    expect(table).toEqual({ all: { Boots: [{ stat: "", level: "wanted" }] } });
    expect(setSlotPriorities(table, ALL_LOADOUTS, "Boots", [])).toEqual({});
  });
});

describe("checking an item", () => {
  it("marks wanted stats from the PoB2 item and compares the base", () => {
    const result = check("rare-body-fractured-desecrated", stormweaver, createInitialProgress(stormweaver));

    expect(result).toMatchObject({
      status: "ok",
      slot: "Body Armour",
      name: "Chimeric Ward",
      baseName: "Silk Robe",
      requirements: { level: 22, int: 37 },
      typeCheck: { planned: "Body Armour (Energy Shield)", item: "Body Armour (Energy Shield)", ok: true },
      counts: { required: 0, requiredMet: 0, wanted: 4, wantedMet: 3 },
      fractured: true,
    });
    expect(marked(result)).toEqual([
      "wanted: +19 to maximum Life",
      "wanted: +6 to maximum Energy Shield",
      "wanted: 11% increased Energy Shield",
    ]);
    expect(result.resistances).toEqual({ fire: 11, lightning: 17 });
  });

  it("counts required stats, checks minimums and lists what is missing", () => {
    const progress = withPriorities(stormweaver, "Body Armour", [
      { stat: "+# to maximum Life", level: "required", min: 15 },
      { stat: "+# to Spirit", level: "required", min: 40 },
      { stat: "+#% to Cold Resistance", level: "required" },
      { stat: "+#% to Lightning Resistance", level: "wanted" },
    ]);
    const result = check("rare-body-fractured-desecrated", stormweaver, progress);

    expect(result.counts).toEqual({ required: 3, requiredMet: 1, wanted: 4, wantedMet: 3 });
    const byStat = Object.fromEntries(result.stats.map((stat) => [stat.stat, stat]));
    expect(byStat["+# to maximum Life"]).toMatchObject({ present: true, met: true, value: 19, min: 15 });
    expect(byStat["+# to Spirit"]).toMatchObject({ present: true, met: false, value: 36, min: 40 });
    expect(byStat["+#% to Cold Resistance"]).toMatchObject({ present: false, met: false });
    expect(marked(result)).toContain("required: +36 to Spirit");
    expect(marked(result)).toContain("wanted: +17% to Lightning Resistance");
  });

  it("sums a stat over several lines, implicit and rune lines included", () => {
    const text = [
      "Item Class: Foci",
      "Rarity: Rare",
      "Woe Song",
      "Tonal Focus",
      "--------",
      "Item Level: 25",
      "--------",
      "+30 to maximum Life (rune)",
      "--------",
      "+40 to maximum Life",
      "+11 to maximum Mana",
    ].join("\r\n");
    const progress = withPriorities(lich, "Weapon 2", [{ stat: "maximum Life", level: "required", min: 60 }]);
    const result = checkItemText(text, { build: lich, progress })!;

    expect(result.slot).toBe("Weapon 2");
    expect(result.stats[0]).toMatchObject({ value: 70, met: true });
    expect(marked(result)).toEqual(["required: +30 to maximum Life", "required: +40 to maximum Life"]);
  });

  it("keeps the lines of a hybrid mod together and marks each for its own stat", () => {
    const progress = withPriorities(lich, "Weapon 2", [
      { stat: "+# to Armour", level: "required" },
      { stat: "+# to maximum Energy Shield", level: "wanted", min: 15 },
    ]);
    const result = check("rare-shield", lich, progress);
    const [armour, energyShield] = result.lines;

    expect(armour).toMatchObject({ mark: "required", affix: "prefix", tier: 5 });
    expect(energyShield).toMatchObject({ mark: "wanted", group: armour.group });
    expect(result.counts).toEqual({ required: 1, requiredMet: 1, wanted: 1, wantedMet: 1 });
  });

  it("an ignored stat silences the PoB2 suggestion", () => {
    const progress = withPriorities(stormweaver, "Body Armour", [{ stat: "+# to maximum Life", level: "ignore" }]);
    const result = check("rare-body-fractured-desecrated", stormweaver, progress);

    expect(result.lines.find((line) => line.text === "+19 to maximum Life")?.mark).toBe("ignored");
    expect(result.counts.wanted).toBe(3);
  });

  it("puts a ring into the ring slot it fits best", () => {
    const progress = withPriorities(lich, "Ring 2", [{ stat: "Life Regeneration per second", level: "required" }]);
    expect(check("unique-ring-blackheart", lich, progress)).toMatchObject({ slot: "Ring 2", counts: { requiredMet: 1 } });
  });

  it("says when the weapon type differs from the plan", () => {
    const result = check("rare-sceptre", lich, createInitialProgress(lich));
    expect(result.slot).toBe("Weapon 1");
    expect(result.typeCheck).toEqual({ planned: "Wand", item: "Sceptre", ok: false });
  });

  describe("staves", () => {
    const staff = (base: string) =>
      ["Item Class: Staves", "Rarity: Rare", "Doom Pillar", base, "--------", "Item Level: 60", "--------", "+20 to maximum Mana"].join("\r\n");
    const planning = (bySlot: Record<string, string>): Build => {
      const pob = lich.pob!;
      const template = pob.items.find((entry) => entry.slot === "Weapon 1")!;
      const items = Object.entries(bySlot).map(([slot, baseType]) => ({ ...template, slot, title: "Test", baseType, rawText: "" }));
      return { ...lich, pob: { ...pob, items } };
    };

    it("are not the same type as quarterstaves", () => {
      const build = planning({ "Weapon 1": "Hefty Quarterstaff" });
      expect(checkItemText(staff("Dark Staff"), { build })?.typeCheck).toEqual({ planned: "Quarterstaff", item: "Staff", ok: false });
      expect(checkItemText(staff("Gothic Quarterstaff"), { build })?.typeCheck?.ok).toBe(true);
    });

    it("go to the slot that plans the same kind", () => {
      const build = planning({ "Weapon 1": "Hefty Quarterstaff", "Weapon 1 Swap": "Dark Staff" });
      expect(checkItemText(staff("Roaring Staff"), { build })?.slot).toBe("Weapon 1 Swap");
      expect(checkItemText(staff("Gothic Quarterstaff"), { build })?.slot).toBe("Weapon 1");
    });

    it("leave armour as it was: one shared defence is enough", () => {
      const build = planning({ Helmet: baseNames("Helmet", "Armour/Evasion", 60)[0] });
      const helmet = (subType: string) => staff(baseNames("Helmet", subType, 60)[0]);
      expect(checkItemText(helmet("Armour"), { build })?.typeCheck?.ok).toBe(true);
      expect(checkItemText(helmet("Energy Shield"), { build })?.typeCheck?.ok).toBe(false);
    });
  });

  it("counts both resistances of a double line, chaos included", () => {
    const ring = ["Item Class: Rings", "Rarity: Rare", "Doom Loop", "Iron Ring", "--------", "Item Level: 60", "--------"];
    const lines = ["+13% to Fire and Chaos Resistances", "+10% to Cold and Lightning Resistances", "+5% to Chaos Resistance"];
    expect(checkItemText([...ring, ...lines].join("\r\n"), {})?.resistances).toEqual({ fire: 13, chaos: 18, cold: 10, lightning: 10 });
  });

  it("compares the level requirement with the character's level", () => {
    expect(check("rare-shield", lich, withPriorities(lich, "Weapon 2", [], ALL_LOADOUTS, 30))).toMatchObject({
      playerLevel: 30,
      levelOk: false,
    });
    expect(check("rare-shield", lich, withPriorities(lich, "Weapon 2", [], ALL_LOADOUTS, 33)).levelOk).toBe(true);
  });

  it("shows the item without marks when no build is chosen", () => {
    const result = check("rare-jewel");
    expect(result).toMatchObject({ status: "no-build", slot: "Jewel", counts: { required: 0, wanted: 0 } });
    expect(result.lines).toHaveLength(3);
  });

  it("gives no popup for currency and uncut gems, and says when the client is not English", () => {
    for (const name of ["currency-crimson-iron", "currency-scroll-of-wisdom", "uncut-support-gem"]) {
      expect(checkItemText(item(name), { build: lich }), name).toBeNull();
    }
    expect(checkItemText("just some text", { build: lich })).toBeNull();
    expect(checkItemText("Gegenstandsklasse: Ringe\nSeltenheit: Selten\nFoo\n--------\nBar", { build: lich })?.status).toBe("foreign");
  });

  it("reads the plain form the same way", () => {
    const plain = item("rare-body-fractured-desecrated")
      .split("\r\n")
      .filter((line) => !line.startsWith("{"))
      .map((line) => line.replace(/(\d+)\(\d+-\d+\)/g, "$1"))
      .join("\r\n");
    const result = checkItemText(plain, { build: stormweaver, progress: createInitialProgress(stormweaver) })!;
    expect(result.counts).toEqual({ required: 0, requiredMet: 0, wanted: 4, wantedMet: 3 });
  });
});
