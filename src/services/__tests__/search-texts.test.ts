// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { Build, StatPriority, UserProgress } from "@/domain/models";
import { createImportedBuild, createInitialProgress } from "@/services/importer";
import { ALL_LOADOUTS, setSlotPriorities } from "@/services/item-check";
import {
  baseNames,
  clampSearchLength,
  DEFAULT_SEARCH_SETTINGS,
  fitSearch,
  generateSearchEntries,
  group,
  LEVELING_PATTERNS,
  nextEntry,
  normalizeSearchSettings,
  statPhrase,
  type SearchEntry,
} from "@/services/search-texts";

/** P10: the generator of search texts: phrases, length, splitting, escaping, determinism. */

const POB = path.join(__dirname, "fixtures", "pob2");
let stormweaver: Build;

beforeAll(async () => {
  stormweaver = await createImportedBuild("code", readFileSync(path.join(POB, "sorceress-stormweaver-1_0.xml"), "utf8"));
});

function priorities(build: Build, bySlot: Record<string, StatPriority[]>, level?: number): UserProgress {
  let table = undefined as UserProgress["statPriorities"];
  for (const [slot, entries] of Object.entries(bySlot)) table = setSlotPriorities(table, ALL_LOADOUTS, slot, entries);
  return { ...createInitialProgress(build), ...(level !== undefined && { playerLevel: level }), statPriorities: table };
}

const BOOTS: StatPriority[] = [
  { stat: "#% increased Movement Speed", level: "required" },
  { stat: "+#% to Cold Resistance", level: "wanted" },
  { stat: "+# to maximum Life", level: "wanted" },
  { stat: "+#% to Fire Resistance", level: "ignore" },
];

/** What the game's search reads as syntax; a phrase must not hold any of it. */
const SYNTAX_IN_PHRASE = /[\\^$.?*+()[\]{}!]/;

describe("statPhrase", () => {
  it("cuts a stat line at numbers and keeps the longest run", () => {
    expect(statPhrase("+# to maximum Life")).toBe("to maximum Life");
    expect(statPhrase("#% increased Movement Speed")).toBe("increased Movement Speed");
    expect(statPhrase("+#% to all Elemental Resistances")).toBe("to all Elemental Resistances");
    expect(statPhrase("Adds # to # Fire Damage to Attacks")).toBe("Fire Damage to Attacks");
    expect(statPhrase("maximum Life")).toBe("maximum Life");
  });

  it("separates 'to maximum Life' from 'increased maximum Life'", () => {
    expect("#% increased maximum Life".toLowerCase().includes(statPhrase("+# to maximum Life")!.toLowerCase())).toBe(false);
  });

  it("never returns search syntax", () => {
    const phrase = statPhrase('+# to (Spell|Minion) Skills! "x" \\d+ [a-z]* Level of all.')!;
    expect(phrase).toBe("Level of all");
    expect(phrase).not.toMatch(SYNTAX_IN_PHRASE);
    expect(phrase).not.toContain('"');
    expect(phrase).not.toContain("|");
  });

  it("gives nothing for a line without a usable word", () => {
    expect(statPhrase("")).toBeUndefined();
    expect(statPhrase("+#%")).toBeUndefined();
    expect(statPhrase("a|b")).toBeUndefined();
  });
});

describe("fitSearch", () => {
  it("joins AND groups with a space and puts alternatives in one group", () => {
    expect(fitSearch([group(["a one"]), group(["b two"])], [], 250).texts).toEqual(['"a one" "b two"']);
    expect(fitSearch([group(["a one"])], ["x y", "z w"], 250).texts).toEqual(['"a one" "x y|z w"']);
  });

  it("splits an OR list over texts that each fit, without losing an alternative", () => {
    const alternatives = Array.from({ length: 30 }, (_, index) => `Alternative ${String(index).padStart(2, "0")}`);
    for (const maxLength of [40, 80, 120, 250]) {
      const { texts, dropped } = fitSearch(['"prefix"'], alternatives, maxLength);
      expect(dropped).toBe(0);
      expect(texts.length).toBeGreaterThan(maxLength === 250 ? 0 : 1);
      for (const text of texts) {
        expect(text.length).toBeLessThanOrEqual(maxLength);
        expect(text.startsWith('"prefix" "')).toBe(true);
      }
      // The union of the texts is the whole list, in order.
      const joined = texts.flatMap((text) => text.slice('"prefix" "'.length, -1).split("|"));
      expect(joined).toEqual(alternatives);
    }
  });

  it("leaves out later AND groups instead of splitting them", () => {
    const groups = ['"first group"', '"second group"', '"third group"'];
    const result = fitSearch(groups, [], 27);
    expect(result.texts).toEqual(['"first group"']);
    expect(result.truncated).toBe(true);

    const withOr = fitSearch(groups, ["alt"], 40);
    expect(withOr.truncated).toBe(true);
    for (const text of withOr.texts) expect(text.length).toBeLessThanOrEqual(40);
    expect(withOr.texts[0]).toContain('"first group"');
    expect(withOr.texts[0]).toContain('"alt"');
  });

  it("drops an alternative that cannot fit even alone and says so", () => {
    const result = fitSearch([], ["short", "x".repeat(100)], 30);
    expect(result.texts).toEqual(['"short"']);
    expect(result.dropped).toBe(1);
  });

  it("gives nothing for nothing", () => {
    expect(fitSearch([], [], 250)).toEqual({ texts: [], truncated: false, dropped: 0 });
  });
});

describe("limit setting", () => {
  it("defaults to 250 and stays within 20 to 250", () => {
    expect(DEFAULT_SEARCH_SETTINGS.maxLength).toBe(250);
    expect(clampSearchLength(50)).toBe(50);
    expect(clampSearchLength(5)).toBe(20);
    expect(clampSearchLength(9999)).toBe(250);
    expect(clampSearchLength("nope")).toBe(250);
    expect(normalizeSearchSettings(undefined)).toEqual({ maxLength: 250, custom: [] });
  });

  it("drops broken saved texts", () => {
    const settings = normalizeSearchSettings({
      custom: [
        { id: "a", label: "ok", text: '"x y"' },
        { id: "a", label: "twice", text: "z" },
        { id: "b", label: "empty", text: "  " },
        null as never,
        { id: 3 as never, label: "x", text: "y" },
      ],
    });
    expect(settings.custom).toEqual([{ id: "a", label: "ok", text: '"x y"' }]);
  });
});

describe("generated texts from priorities", () => {
  it("make one text for the required stats and one that adds the wanted ones", () => {
    const entries = generateSearchEntries({ build: stormweaver, progress: priorities(stormweaver, { Boots: BOOTS }) });
    const boots = entries.filter((entry) => entry.slots?.includes("Boots"));
    const required = boots.find((entry) => entry.kind === "required")!;
    const wanted = boots.find((entry) => entry.kind === "wanted")!;

    expect(required.text).toBe('"increased Movement Speed"');
    // The planned item's own mods count as wanted too, after the player's.
    expect(wanted.text.startsWith('"increased Movement Speed" "to Cold Resistance|to maximum Life')).toBe(true);
    expect(required.stats).toEqual(["#% increased Movement Speed"]);
    // An ignored stat is never searched for.
    expect(boots.some((entry) => /fire resistance/i.test(entry.text))).toBe(false);
  });

  it("list slots with the same texts once", () => {
    const ring: StatPriority[] = [{ stat: "+# to maximum Life", level: "required" }];
    const entries = generateSearchEntries({
      build: stormweaver,
      progress: priorities(stormweaver, { "Ring 1": ring, "Ring 2": ring }),
    });
    const required = entries.filter((entry) => entry.kind === "required");
    expect(required).toHaveLength(1);
    expect(required[0].slots).toEqual(["Ring 1", "Ring 2"]);
  });

  it("only offer wanted stats when nothing is required", () => {
    const entries = generateSearchEntries({
      build: stormweaver,
      progress: priorities(stormweaver, { Amulet: [{ stat: "+# to Spirit", level: "wanted" }] }),
    });
    expect(entries.find((entry) => entry.kind === "wanted" && entry.slots?.includes("Amulet"))?.text.startsWith('"to Spirit')).toBe(true);
    expect(entries.some((entry) => entry.kind === "required")).toBe(false);
  });

  it("keep to the length for every limit and escape syntax typed by the player", () => {
    const nasty: StatPriority[] = [
      { stat: '+# to (Spell|Minion) Skills "Level" of all.', level: "required" },
      ...Array.from({ length: 12 }, (_, index) => ({ stat: `Stat number${"x".repeat(index)} line`, level: "wanted" as const })),
    ];
    for (const maxLength of [20, 50, 120, 250]) {
      const entries = generateSearchEntries({
        build: stormweaver,
        progress: priorities(stormweaver, { Helmet: nasty }),
        settings: { maxLength, custom: [] },
      });
      for (const entry of entries) {
        if (entry.kind === "custom") continue;
        expect(entry.text.length, `${entry.id} at ${maxLength}`).toBeLessThanOrEqual(maxLength);
        // Inside quotes only letters, spaces and the OR bar; quotes pair up.
        expect(entry.text.replace(/"[^"|]*(\|[^"|]*)*"/g, "").trim(), entry.text).toBe("");
        for (const phrase of entry.text.match(/"[^"]*"/g) ?? []) expect(phrase).not.toMatch(SYNTAX_IN_PHRASE);
      }
    }
  });

  it("number the parts of a long OR list", () => {
    const many: StatPriority[] = Array.from({ length: 14 }, (_, index) => ({
      stat: `Wanted stat ${String.fromCharCode(97 + index).repeat(8)} here`,
      level: "wanted",
    }));
    const entries = generateSearchEntries({
      build: stormweaver,
      progress: priorities(stormweaver, { Gloves: many }),
      settings: { maxLength: 100, custom: [] },
    }).filter((entry) => entry.kind === "wanted" && entry.slots?.includes("Gloves"));

    expect(entries.length).toBeGreaterThan(1);
    entries.forEach((entry, index) => expect(entry.part).toEqual({ index: index + 1, total: entries.length }));
    expect(new Set(entries.map((entry) => entry.id)).size).toBe(entries.length);
    const alternatives = entries.flatMap((entry) => entry.text.match(/"([^"]*)"$/)![1].split("|"));
    for (let index = 0; index < 14; index += 1) {
      expect(alternatives).toContain(`Wanted stat ${String.fromCharCode(97 + index).repeat(8)} here`);
    }
  });

  it("say when AND groups were left out", () => {
    const many: StatPriority[] = Array.from({ length: 8 }, (_, index) => ({
      stat: `Required stat ${String.fromCharCode(97 + index).repeat(10)}`,
      level: "required",
    }));
    const [entry] = generateSearchEntries({
      build: stormweaver,
      progress: priorities(stormweaver, { Belt: many }),
      settings: { maxLength: 60, custom: [] },
    }).filter((candidate) => candidate.kind === "required");
    expect(entry.truncated).toBe(true);
    expect(entry.text.length).toBeLessThanOrEqual(60);
  });
});

describe("determinism", () => {
  it("gives the same list for the same input, ids included", () => {
    const progress = priorities(stormweaver, { Boots: BOOTS, Helmet: [{ stat: "+# to Spirit", level: "wanted" }] }, 30);
    const first = generateSearchEntries({ build: stormweaver, progress });
    const second = generateSearchEntries({ build: structuredClone(stormweaver), progress: structuredClone(progress) });
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
    expect(new Set(first.map((entry) => entry.id)).size).toBe(first.length);
  });

  it("lists priorities, then bases, then levelling patterns, then saved texts", () => {
    const progress = {
      ...priorities(stormweaver, { Boots: BOOTS }, 30),
      customSearches: [{ id: "b1", label: "mine", text: '"my text"' }],
    };
    const entries = generateSearchEntries({
      build: stormweaver,
      progress,
      settings: { maxLength: 250, custom: [{ id: "g1", label: "all", text: '"global"' }] },
    });
    const kinds = entries.map((entry) => entry.kind);
    // Priorities come slot by slot, required before wanted.
    const order = ["required", "required", "base", "leveling", "custom"];
    order[1] = "wanted";
    const rank = (kind: string) => (kind === "wanted" ? 0 : order.indexOf(kind));
    expect(kinds.map(rank)).toEqual([...kinds.map(rank)].sort((a, b) => a - b));
    expect(entries.at(-2)).toMatchObject({ kind: "custom", scope: "build", label: "mine" });
    expect(entries.at(-1)).toMatchObject({ kind: "custom", scope: "global", label: "all" });
  });

  it("works without a build", () => {
    const entries = generateSearchEntries({});
    expect(entries.map((entry) => entry.kind)).toEqual(LEVELING_PATTERNS.map(() => "leveling"));
  });
});

describe("base types", () => {
  it("name the bases around the character's level, highest first, without runeforged ones", () => {
    const names = baseNames("Bow", undefined, 40);
    expect(names.length).toBeGreaterThan(0);
    expect(names).toContain("Zealot Bow");
    expect(names.some((name) => name.startsWith("Runeforged"))).toBe(false);
    expect(names).not.toContain("Crude Bow");
    // Names, not the bare word: "bow" alone would also hit crossbows.
    expect(names.every((name) => name.length > 3)).toBe(true);
  });

  it("still name the best bases at the highest levels", () => {
    expect(baseNames("Bow", undefined, 100)[0]).toBe(baseNames("Bow", undefined, 85)[0]);
    for (const type of ["Bow", "Wand", "Sceptre", "Staff", "Focus", "Crossbow", "Spear", "Flail"]) {
      expect(baseNames(type, undefined, 100).length, type).toBeGreaterThan(0);
    }
    expect(baseNames("Staff", "Warstaff", 100)).toContain("Aegis Quarterstaff");
    expect(baseNames("Body Armour", "Armour/Evasion/Energy Shield", 100).length).toBeGreaterThan(0);
    // The bound stops at the highest base, it does not open up to the low ones.
    expect(baseNames("Wand", undefined, 100)).toEqual(baseNames("Wand", undefined, 61));
  });

  it("keep quarterstaves and caster staves apart", () => {
    const caster = baseNames("Staff", undefined, 60);
    const quarter = baseNames("Staff", "Warstaff", 60);
    expect(caster).toContain("Dark Staff");
    expect(caster.some((name) => name.includes("Quarterstaff"))).toBe(false);
    expect(quarter.length).toBeGreaterThan(0);
    expect(quarter.every((name) => name.includes("Quarterstaff"))).toBe(true);

    const pob = stormweaver.pob!;
    const planned = { ...pob.items.find((item) => item.slot === "Weapon 1")!, title: "Test", baseType: "Hefty Quarterstaff" };
    const build = { ...stormweaver, pob: { ...pob, items: [planned] } };
    const bases = generateSearchEntries({ build, progress: { ...createInitialProgress(build), playerLevel: 60 } }).filter(
      (entry) => entry.kind === "base",
    );
    expect(bases.length).toBeGreaterThan(0);
    expect(bases.every((entry) => entry.baseType === "Quarterstaff")).toBe(true);
    expect(bases.map((entry) => entry.text).join()).not.toContain("Dark Staff");
  });

  it("add an entry for each planned weapon and armour base", () => {
    const entries = generateSearchEntries({ build: stormweaver, progress: { ...createInitialProgress(stormweaver), playerLevel: 60 } });
    const bases = entries.filter((entry) => entry.kind === "base");
    expect(bases.length).toBeGreaterThan(0);
    for (const entry of bases) {
      expect(entry.baseType).toBeTruthy();
      expect(entry.slots?.length).toBeGreaterThan(0);
      expect(entry.text.length).toBeLessThanOrEqual(250);
    }
  });
});

describe("cycling", () => {
  const entries = [{ id: "a" }, { id: "b" }, { id: "c" }] as SearchEntry[];

  it("goes to the next one and around", () => {
    expect(nextEntry(entries, undefined)?.id).toBe("a");
    expect(nextEntry(entries, "a")?.id).toBe("b");
    expect(nextEntry(entries, "c")?.id).toBe("a");
  });

  it("starts again when the last one is gone, and survives an empty list", () => {
    expect(nextEntry(entries, "gone")?.id).toBe("a");
    expect(nextEntry([], "a")).toBeUndefined();
  });
});

describe("saved texts", () => {
  it("flag a text over the limit and leave it as it is", () => {
    const long = `"${"word ".repeat(80).trim()}"`;
    const entries = generateSearchEntries({
      settings: { maxLength: 250, custom: [{ id: "x", label: "long", text: long }] },
    });
    const custom = entries.find((entry) => entry.kind === "custom")!;
    expect(custom.text).toBe(long);
    expect(custom.overLimit).toBe(true);
  });
});
