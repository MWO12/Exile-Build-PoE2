import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  findBaseInLine,
  looksLikeItemText,
  MAX_ITEM_TEXT_LENGTH,
  normalizeStat,
  type ParsedItem,
  parseItemText,
  readAdvancedHeader,
  readStatLine,
  statValue,
  typeOfItemClass,
} from "@/services/item-text";

/** Item texts copied in the game (P9): real advanced texts, and the plain form derived from them. */

const DIR = path.join(__dirname, "fixtures", "items");
const FILES = readdirSync(DIR).filter((file) => file.endsWith(".txt"));
const read = (name: string) => readFileSync(path.join(DIR, `${name}.txt`), "utf8");

/** The game copies with CRLF. */
const asCopied = (text: string) => text.replace(/\r?\n/g, "\r\n");

/** The plain form: no `{ … }` lines and no ranges, as the game copies without the advanced setting. */
const toPlain = (text: string) =>
  text
    .split(/\r?\n/)
    .filter((line) => !/^\{.*\}$/.test(line.trim()))
    .map((line) => line.replace(/(\d+(?:\.\d+)?)\(-?\d+(?:\.\d+)?--?\d+(?:\.\d+)?\)/g, "$1"))
    .join("\r\n");

function parse(text: string): ParsedItem {
  const result = parseItemText(text);
  if (result.kind !== "item") throw new Error(`not an item: ${result.kind}`);
  return result.item;
}

const lines = (item: ParsedItem) => item.mods.map((mod) => `${mod.kind}: ${mod.text}`);

describe("real texts (advanced form)", () => {
  it("reads every fixture as an item", () => {
    expect(FILES).toHaveLength(13);
    for (const file of FILES) {
      expect(parseItemText(asCopied(readFileSync(path.join(DIR, file), "utf8"))).kind, file).toBe("item");
    }
  });

  it("rare shield: header, properties, requirements, granted skill, hybrid prefix", () => {
    const item = parse(asCopied(read("rare-shield")));

    expect(item).toMatchObject({
      itemClass: "Crest Shields",
      rarity: "Rare",
      name: "Honour Barrier",
      baseLine: "Sectarian Crest Shield",
      base: { name: "Sectarian Crest Shield", type: "Shield", subType: "Armour/Energy Shield" },
      baseType: "Shield",
      itemLevel: 35,
      requirements: { level: 33, str: 27, int: 27 },
      grantedSkills: ["Raise Shield"],
      advanced: true,
    });
    expect(item.properties).toEqual(["Block chance: 25%", "Armour: 136 (augmented)", "Energy Shield: 44 (augmented)"]);
    expect(lines(item)).toEqual([
      "explicit: +55 to Armour",
      "explicit: +19 to maximum Energy Shield",
      "explicit: 17% increased Armour and Energy Shield",
      "explicit: +53 to maximum Life",
      "explicit: +7 to Intelligence",
      "explicit: +14% to Fire Resistance",
      "explicit: +15% of Armour also applies to Elemental Damage",
    ]);

    const [armour, energyShield, increased] = item.mods;
    expect(armour).toMatchObject({ template: "+# to Armour", values: [55], ranges: [[47, 71]], affix: "prefix", tier: 5, name: "Sanctified" });
    expect(armour.tags).toEqual(["Armour", "Energy Shield"]);
    // One hybrid prefix, two lines.
    expect(energyShield.group).toBe(armour.group);
    expect(increased.group).not.toBe(armour.group);
    expect(item.mods.find((mod) => mod.affix === "suffix")).toMatchObject({ name: "of the Pupil", tier: 8 });
  });

  it("rare body armour: sockets, rune mods, fractured and desecrated mods", () => {
    const item = parse(asCopied(read("rare-body-fractured-desecrated")));

    expect(item).toMatchObject({ sockets: 2, quality: 6, itemLevel: 27, base: { type: "Body Armour", subType: "Energy Shield" } });
    expect(item.mods.filter((mod) => mod.kind === "rune").map((mod) => mod.text)).toEqual([
      "14% increased Armour, Evasion and Energy Shield",
      "Regenerate 0.35% of maximum Life per second",
    ]);
    expect(item.mods.find((mod) => mod.fractured)).toMatchObject({ text: "+36 to Spirit", name: "Baronness'", affix: "prefix" });
    expect(item.mods.find((mod) => mod.desecrated)).toMatchObject({ text: "+17% to Lightning Resistance", affix: "suffix" });
    expect(item.mods.filter((mod) => mod.kind === "explicit")).toHaveLength(7);
  });

  it("rare belt: implicits, thorns range and a range written high to low", () => {
    const item = parse(asCopied(read("rare-belt")));

    expect(lines(item)).toEqual([
      "implicit: 20% increased Flask Charges gained",
      "implicit: Has 1 Charm Slot",
      "explicit: +31 to Armour",
      "explicit: 7 to 8 Physical Thorns damage",
      "explicit: 8% reduced Flask Charges used",
      "explicit: 8% reduced Charm Charges used",
    ]);
    expect(item.mods[3]).toMatchObject({ template: "# to # Physical Thorns damage", values: [7, 8], ranges: [[5, 7], [7, 10]] });
    expect(item.mods[4]).toMatchObject({ template: "#% reduced Flask Charges used", values: [8], ranges: [[8, 10]] });
  });

  it("rare focus: socketed rune and a 'more' mod", () => {
    const item = parse(asCopied(read("rare-focus")));
    expect(item.mods[0]).toMatchObject({ kind: "rune", text: "+30 to maximum Life" });
    expect(item.mods.map((mod) => mod.text)).toContain("12% more Spell Damage");
  });

  it("rare sceptre: spirit, granted minion skill, prefix without tags", () => {
    const item = parse(asCopied(read("rare-sceptre")));
    expect(item.grantedSkills).toEqual(["Level 8 Skeletal Warrior Minion"]);
    expect(item.properties).toContain("Spirit: 118 (augmented)");
    expect(item.mods[0]).toMatchObject({ name: "Counselor's", tier: 6 });
    expect(item.mods[0].tags).toBeUndefined();
    expect(item.mods[3]).toMatchObject({ values: [3.7], ranges: [[3.1, 4]] });
  });

  it("rare jewel: no requirements, the usage line is no mod", () => {
    const item = parse(asCopied(read("rare-jewel")));
    expect(item).toMatchObject({ baseType: "Jewel", itemLevel: 28, requirements: {} });
    expect(item.mods).toHaveLength(3);
  });

  it("unique ring: implicit, unique modifiers, no flavour text", () => {
    const item = parse(asCopied(read("unique-ring-blackheart")));
    expect(item).toMatchObject({ name: "Blackheart", base: { name: "Iron Ring", type: "Ring" } });
    expect(lines(item)).toEqual([
      "implicit: Adds 1 to 4 Physical Damage to Attacks",
      "explicit: 5.5 Life Regeneration per second",
      "explicit: Adds 5 to 10 Chaos Damage to Attacks",
      "explicit: +20% of Armour also applies to Chaos Damage",
      "explicit: 25% chance to Intimidate Enemies for 4 seconds on Hit",
    ]);
    expect(item.mods[1].unique).toBe(true);
  });

  it("magic items: the base is found inside the name line", () => {
    expect(parse(read("magic-focus")).base).toEqual({ name: "Tonal Focus", type: "Focus" });
    expect(parse(read("magic-charm")).base).toEqual({ name: "Sapphire Charm", type: "Charm" });
    expect(parse(read("magic-life-flask")).base).toEqual({ name: "Colossal Life Flask", type: "Flask", subType: "Life" });
  });

  it("magic charm: charge lines are properties, the trigger is the implicit", () => {
    const item = parse(read("magic-charm"));
    expect(item.properties).toContain("+25% to Cold Resistance");
    expect(lines(item)).toEqual([
      "implicit: Used when you take Cold damage from a Hit",
      "explicit: Recover 23 Mana when Used",
      "explicit: 25% increased maximum Charges",
    ]);
  });

  it("magic life flask: one prefix with two lines", () => {
    const item = parse(read("magic-life-flask"));
    expect(item.mods[0].group).toBe(item.mods[1].group);
    expect(item.mods[1].text).toBe("Removes 15% of Life Recovered from Mana when used");
  });

  it("stackables and uncut gems have no mods", () => {
    for (const name of ["currency-crimson-iron", "currency-scroll-of-wisdom", "uncut-support-gem"]) {
      const item = parse(read(name));
      expect(item.mods, name).toEqual([]);
      expect(item.baseType, name).toBeUndefined();
    }
    expect(parse(read("uncut-support-gem")).rarity).toBe("Currency");
  });
});

describe("plain form", () => {
  it("reads the same lines from every fixture without the advanced lines", () => {
    for (const file of FILES) {
      const text = readFileSync(path.join(DIR, file), "utf8");
      const advanced = parse(text);
      const plain = parse(toPlain(text));

      expect(plain.advanced, file).toBe(false);
      expect(lines(plain), file).toEqual(lines(advanced));
      expect(plain.mods.map((mod) => mod.values), file).toEqual(advanced.mods.map((mod) => mod.values));
      expect(plain.mods.every((mod) => mod.affix === undefined && mod.ranges === undefined), file).toBe(true);
    }
  });

  it("reads the markers of the game's plain form", () => {
    const text = [
      "Item Class: Belts",
      "Rarity: Rare",
      "Ghoul Bond",
      "Wide Belt",
      "--------",
      "Item Level: 15",
      "--------",
      "20% increased Flask Charges gained (implicit)",
      "--------",
      "+31 to Armour",
      "+40 to maximum Life (crafted)",
      "+12% to Cold Resistance (desecrated)",
      "+10% to Fire Resistance (fractured)",
      "--------",
      "Corrupted",
    ].join("\r\n");
    const item = parse(text);

    expect(lines(item)).toEqual([
      "implicit: 20% increased Flask Charges gained",
      "explicit: +31 to Armour",
      "explicit: +40 to maximum Life",
      "explicit: +12% to Cold Resistance",
      "explicit: +10% to Fire Resistance",
    ]);
    expect(item.mods[2].crafted).toBe(true);
    expect(item.mods[3].desecrated).toBe(true);
    expect(item.mods[4].fractured).toBe(true);
    expect(item.corrupted).toBe(true);
  });

  it("reads the older requirements block and an unidentified item", () => {
    const item = parse(
      [
        "Item Class: Gloves",
        "Rarity: Rare",
        "Intricate Gloves",
        "--------",
        "Energy Shield: 42",
        "--------",
        "Requirements:",
        "Level: 40",
        "Int: 52",
        "--------",
        "Item Level: 44",
        "--------",
        "Unidentified",
      ].join("\n"),
    );

    expect(item).toMatchObject({ requirements: { level: 40, int: 52 }, unidentified: true, baseType: "Gloves" });
    expect(item.name).toBeUndefined();
    expect(item.mods).toEqual([]);
  });

  it("finds the type from the item class when the base is unknown", () => {
    const item = parse(["Item Class: Wands", "Rarity: Rare", "Doom Song", "Wand Of The Future", "--------", "Item Level: 80"].join("\n"));
    expect(item.base).toBeUndefined();
    expect(item.baseType).toBe("Wand");
    expect(typeOfItemClass("Life Flasks")).toBe("Flask");
    expect(typeOfItemClass("Bucklers")).toBe("Shield");
    expect(typeOfItemClass("Stackable Currency")).toBeUndefined();
  });

  it("ignores the letter case of the base", () => {
    expect(parse(["Item Class: Rings", "Rarity: Rare", "Foo Bar", "iron ring", "--------", "Item Level: 1"].join("\n")).base?.name).toBe(
      "Iron Ring",
    );
    expect(findBaseInLine("Shining tonal focus of the Whelpling")?.name).toBe("Tonal Focus");
  });
});

describe("what is not an English item text", () => {
  it("reports item texts of other languages as foreign", () => {
    const german = ["Gegenstandsklasse: Ringe", "Seltenheit: Selten", "Unheil Schlinge", "Eisenring", "--------", "Gegenstandsstufe: 8"].join(
      "\r\n",
    );
    expect(looksLikeItemText(german)).toBe(true);
    expect(parseItemText(german)).toEqual({ kind: "foreign" });
  });

  it("ignores everything else", () => {
    const samples = [
      "",
      "hello world",
      "https://pobb.in/abc123",
      "eNrtfWtz2ziy6Gf7V6j8ae9WbVkPy7JmK6dKkmnHM7ajo0cye77sRSRIQ0yRJAFSv36BkSTL",
      '{"name": "Build", "passives": []}',
      "Note: something\n--------\nmore",
      "Item Class: Rings\nRarity: Rare\nno separator line",
      `Item Class: Rings\nRarity: Rare\nFoo\n--------\n${"x".repeat(MAX_ITEM_TEXT_LENGTH)}`,
    ];

    for (const sample of samples) {
      expect(parseItemText(sample).kind, sample.slice(0, 40)).toBe("none");
    }
  });

  it("never throws on odd input", () => {
    for (const sample of ["Item Class: X\nRarity: Rare\n--------", "Item Class: X\nRarity:\n--------\n--------", "A: b\nC: d\n--------\n{ }"]) {
      expect(() => parseItemText(sample)).not.toThrow();
    }
  });
});

describe("made-up long texts", () => {
  const head = "Item Class: Rings\nRarity: Magic\n";
  const tail = "\n--------\nItem Level: 8\n--------\n";
  const fill = (piece: string, used: number) => piece.repeat(Math.floor((MAX_ITEM_TEXT_LENGTH - used) / piece.length));
  const room = head.length + tail.length + 40;

  it.each([
    ["words in the name", `${head}${fill("a ", room)}${tail}+5 to Strength`],
    ["spaces in a mod line", `${head}Iron Ring${tail}+5 to${fill(" ", room)}Strength`],
    ["open brackets in a modifier line", `${head}Iron Ring${tail}{ Prefix ${fill("(", room)} }\n+5 to Strength`],
    ["digits in a mod line", `${head}Iron Ring${tail}+5 to Strength ${fill("1", room)}`],
    ["ranges in a mod line", `${head}Iron Ring${tail}+5 to Strength ${fill("1(1-", room)}`],
    ["short lines", `${head}Iron Ring${tail}${fill("5\n", room)}`],
  ])("are read quickly: many %s", (_name, text) => {
    expect(text.length).toBeLessThanOrEqual(MAX_ITEM_TEXT_LENGTH);
    const start = performance.now();
    expect(parseItemText(text).kind).toBe("item");
    // Milliseconds in fact; the bound is wide so a busy machine does not fail the test.
    expect(performance.now() - start).toBeLessThan(500);
  });

  it("looks for the base in the first 20 words only", () => {
    expect(findBaseInLine(`${"word ".repeat(18)}Iron Ring`)?.name).toBe("Iron Ring");
    expect(findBaseInLine(`${"word ".repeat(20)}Iron Ring`)).toBeUndefined();
    expect(findBaseInLine("Shining Tonal Focus of the Whelpling")?.name).toBe("Tonal Focus");
  });
});

describe("stat lines", () => {
  it("splits values and ranges from the template", () => {
    expect(readStatLine("+55(47-71) to Armour")).toEqual({ text: "+55 to Armour", template: "+# to Armour", values: [55], ranges: [[47, 71]] });
    expect(readStatLine("8(10-8)% reduced Charm Charges used")).toMatchObject({ text: "8% reduced Charm Charges used", ranges: [[8, 10]] });
    expect(readStatLine("Allies in your Presence Regenerate 3.7(3.1-4) Life per second").values).toEqual([3.7]);
    expect(readStatLine("-10% to Fire Resistance")).toMatchObject({ template: "-#% to Fire Resistance", values: [10] });
    // PoB writes unrolled values as bare ranges; they count with their middle.
    expect(readStatLine("Adds (4-6) to (8-10) Chaos Damage to Attacks")).toMatchObject({
      template: "Adds # to # Chaos Damage to Attacks",
      values: [5, 9],
    });
  });

  it("compares stats without numbers, plus sign and letter case", () => {
    expect(normalizeStat("+50 to maximum Life")).toBe("# to maximum life");
    expect(normalizeStat("+# to Maximum Life")).toBe("# to maximum life");
    expect(normalizeStat("  #%  increased   Energy Shield ")).toBe("#% increased energy shield");
  });

  it("takes the middle of '# to #' as the value", () => {
    expect(statValue([7, 8])).toBe(7.5);
    expect(statValue([53])).toBe(53);
    expect(statValue([])).toBe(0);
  });

  it("reads advanced headers", () => {
    expect(readAdvancedHeader('{ Desecrated Suffix Modifier "of the Storm" (Tier: 6) — Elemental, Lightning, Resistance }')).toEqual({
      kind: "explicit",
      affix: "suffix",
      name: "of the Storm",
      tier: 6,
      tags: ["Elemental", "Lightning", "Resistance"],
      desecrated: true,
    });
    expect(readAdvancedHeader("{ Implicit Modifier — Charm }")).toEqual({ kind: "implicit", tags: ["Charm"] });
    expect(readAdvancedHeader("{ Unique Modifier }")).toEqual({ kind: "explicit", unique: true });
  });
});
