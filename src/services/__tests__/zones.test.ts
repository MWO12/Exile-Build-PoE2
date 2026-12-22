import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { BY_PERMISSION, validateZone, validateZoneFile, type ZoneData } from "@/domain/zones";
import { collectZones } from "@/data/poe2/zones";
import { actOfArea, findZone, hasLayoutData, isSafeArea, layoutGuideUrl, oppositeDirection, plannedLoadoutFor } from "@/services/zones";
import { directionOf, variantFromMap } from "@/services/zone-map";
import { variantPath } from "@/components/poe2/ZoneCard";

/** P11: the zone files and the rules around them. */

const ROOT = path.join(__dirname, "..", "..", "..");
const DIRS = [
  path.join(ROOT, "src", "data", "poe2", "zones"),
  path.join(ROOT, "data", "community", "zones"),
  path.join(__dirname, "fixtures", "zones"),
];

const files = DIRS.flatMap((dir) => {
  try {
    return readdirSync(dir).filter((name) => name.endsWith(".json")).map((name) => path.join(dir, name));
  } catch {
    return [];
  }
});

const parse = (file: string) => JSON.parse(readFileSync(file, "utf8"));

const valid = (): ZoneData => parse(path.join(__dirname, "fixtures", "zones", "test-fixture.json")).zones[0];

describe("zone files", () => {
  it("finds the act 1 file and the fixture", () => {
    expect(files.some((file) => file.endsWith("act1.json"))).toBe(true);
    expect(files.some((file) => file.endsWith("test-fixture.json"))).toBe(true);
  });

  for (const file of files) {
    it(`${path.relative(ROOT, file)} passes the schema`, () => {
      expect(validateZoneFile(parse(file), path.basename(file))).toEqual([]);
    });
  }

  it("describes the layout of a zone once per source", () => {
    const ids = files.flatMap((file) => parse(file).zones.filter(hasLayoutData).map((zone: ZoneData) => `${zone.author} ${zone.areaId}`));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("merges two sources of a zone, each layout with its own credit", () => {
    const zone = (author: string): ZoneData => ({ ...valid(), areaId: "X", source: "community", license: "MIT-0", sourceUrl: "x", author });
    const count = valid().variants.length;
    const empty = { ...zone("c"), variants: [], rules: [], tells: [], pois: [] };
    const merged = collectZones({ a: { zones: [zone("a")] }, b: { zones: [zone("b")] }, c: { zones: [empty] } }).get("X")!;
    expect(merged.author).toBe("a");
    expect(merged.variants).toHaveLength(count * 2);
    expect(new Set(merged.variants.map(({ id }) => id)).size).toBe(count * 2);
    expect(merged.variants.map(({ credit }) => credit?.author)).toEqual([...Array(count).fill(undefined), ...Array(count).fill("b")]);
    expect(collectZones({ c: { zones: [empty] }, d: { zones: [zone("d")] } }).get("X")?.author).toBe("d");
  });

  it("holds the redrawn layouts of acts 1 to 4 with directions that fit the map", () => {
    const zones = [1, 2, 3, 4].flatMap((act) => parse(path.join(ROOT, "data", "community", "zones", `act${act}-layouts.json`)).zones as ZoneData[]);
    expect(zones).toHaveLength(60);
    for (const { variants, name, license, verified } of zones) {
      expect([license, verified.inGame]).toEqual([BY_PERMISSION, false]);
      for (const { id, entry, exit, map } of variants) {
        expect(variantFromMap(id, map!), `${name} ${id}`).toMatchObject({ entry, exit });
      }
    }
  });

  it("keeps own data GPL, community data under another licence with a source, and the fixture out of the shipped data", () => {
    for (const file of files) {
      const inCommunity = file.includes(`${path.sep}community${path.sep}`);
      for (const zone of parse(file).zones as ZoneData[]) {
        if (inCommunity) {
          expect(zone.source).toBe("community");
          expect(zone.license).not.toBe("GPL-3.0-only");
        }
        if (zone.source === "own") expect(zone.license).toBe("GPL-3.0-only");
      }
    }
    const shipped = collectZones(Object.fromEntries(files.filter((file) => !file.includes("fixtures")).map((file) => [file, parse(file)])));
    expect(shipped.has("TEST_FIXTURE_ZONE")).toBe(false);
    expect(shipped.get("G1_2")?.name).toBe("Clearfell");
  });

  it("draws act 1 zones from the recorded runs, marked as unconfirmed, with directions that fit the map", () => {
    const zones = (parse(path.join(ROOT, "data", "community", "zones", "act1-runs.json")) as { zones: ZoneData[] }).zones;
    expect(zones).toHaveLength(8);
    for (const zone of zones) {
      expect(zone.confidence).toBe("low");
      expect(zone.verified.inGame).toBe(false);
      for (const { map, entry, exit, id } of zone.variants) {
        const at = (types: string[]) => map!.points.find((point) => types.includes(point.type))!;
        const from = at(["entry"]);
        const to = at(["exit"]) ?? at(["boss"]);
        expect([directionOf([from.x, from.y]), directionOf([to.x, to.y])], `${zone.name} ${id}`).toEqual([entry, exit]);
        const way = map!.paths.find((entry) => entry.main)!.points;
        expect(way[0], zone.name).toEqual([from.x, from.y]);
        expect(way.at(-1), zone.name).toEqual([to.x, to.y]);
        // Every point and every bend stands on the drawn area.
        for (const [x, y] of [...map!.points.map((point) => [point.x, point.y]), ...map!.paths.flatMap((entry) => entry.points)]) {
          const near = map!.area.some((row, r) => [...row].some((cell, c) => cell === "#" && Math.abs(c + 0.5 - x) <= 0.85 && Math.abs(r + 0.5 - y) <= 0.85));
          expect(near, `${zone.name} ${id} ${x}/${y}`).toBe(true);
        }
      }
    }
  });

  it("holds no invented layout in the shipped act 1 file (variants stay empty until observed in game)", () => {
    for (const zone of parse(path.join(ROOT, "src", "data", "poe2", "zones", "act1.json")).zones as ZoneData[]) {
      if (zone.variants.length) expect(zone.verified.inGame || zone.confidence === "low").toBe(true);
      expect(zone.verified.inGame).toBe(false);
    }
  });
});

describe("validateZone", () => {
  it("accepts the fixture", () => expect(validateZone(valid())).toEqual([]));

  it("names missing and wrong fields", () => {
    const zone = valid() as unknown as Record<string, unknown>;
    expect(validateZone({ ...zone, areaId: "" })).toEqual(expect.arrayContaining([expect.stringContaining("areaId")]));
    expect(validateZone({ ...zone, confidence: "sure" })).toEqual(expect.arrayContaining([expect.stringContaining("confidence")]));
    expect(validateZone({ ...zone, verified: { by: "x" } })).toEqual(expect.arrayContaining([expect.stringContaining("verified")]));
    expect(validateZone({ ...zone, source: "own", license: "CC BY-NC-SA 3.0" })).toEqual(expect.arrayContaining([expect.stringContaining("GPL")]));
    expect(validateZone(null)).toHaveLength(1);
  });

  it("rejects bad directions, shapes, duplicate variant ids and equal entry and exit", () => {
    const zone = valid();
    const bad = (variants: unknown[]) => validateZone({ ...zone, variants });
    expect(bad([{ id: "A", entry: "X", exit: "N", shape: "straight" }]).join()).toContain("entry");
    expect(bad([{ id: "A", entry: "S", exit: "up", shape: "straight" }]).join()).toContain("exit");
    expect(bad([{ id: "A", entry: "S", exit: "N", shape: "round" }]).join()).toContain("shape");
    expect(bad([{ id: "A", entry: "N", exit: "N", shape: "straight" }]).join()).toContain("same entry and exit");
    expect(
      bad([
        { id: "A", entry: "S", exit: "N", shape: "straight" },
        { id: "A", entry: "W", exit: "E", shape: "l" },
      ]).join(),
    ).toContain("used twice");
  });

  it("demands a source and author for community data, and rejects a repeated areaId in a file", () => {
    const zone = valid();
    expect(validateZone({ ...zone, source: "community", license: "CC BY-NC-SA 3.0" }).join()).toContain("sourceUrl");
    expect(validateZoneFile({ zones: [zone, zone] }).join()).toContain("used twice");
    expect(validateZoneFile({})).toHaveLength(1);
  });

  it("collectZones lets an entry with a layout replace one without, whatever the order", () => {
    const empty = { ...valid(), name: "Empty", variants: [], rules: [], tells: [], pois: [] };
    for (const [first, second] of [[empty, valid()], [valid(), empty]]) {
      const zones = collectZones({ "a.json": { zones: [first] }, "b.json": { zones: [second] } });
      expect(zones.get("TEST_FIXTURE_ZONE")?.variants).toHaveLength(3);
    }
  });

  it("collectZones skips an invalid file and keeps the first of a repeated id", () => {
    const zones = collectZones({ "a.json": { zones: [valid()] }, "b.json": { zones: [{ ...valid(), name: "Other" }] }, "c.json": { nope: 1 } });
    expect(zones.size).toBe(1);
    expect(zones.get("TEST_FIXTURE_ZONE")?.name).toContain("Test Fixture");
  });
});

describe("zone helpers", () => {
  it("shows no card in towns and hideouts, but in zones", () => {
    for (const id of ["G1_town", "G2_town", "HideoutFelled", "Hideout_Ruin"]) expect(isSafeArea(id)).toBe(true);
    for (const id of ["G1_2", "G1_13_1", "Conquerors_Caravan", "G2_3a"]) expect(isSafeArea(id)).toBe(false);
  });

  it("reads the act from the id", () => {
    expect(actOfArea("G2_4_1")).toBe(2);
    expect(actOfArea("Conquerors_Prison")).toBeUndefined();
  });

  it("offers the layout guide link for act 1 only", () => {
    expect(layoutGuideUrl(1)).toBe("https://mobalytics.gg/poe-2/guides/campaign-layout-act-1");
    expect(layoutGuideUrl(2)).toBeUndefined();
    expect(layoutGuideUrl(undefined)).toBeUndefined();
  });

  it("tells a zone without notes from one with notes", () => {
    expect(hasLayoutData(undefined)).toBe(false);
    expect(hasLayoutData(findZone("G1_1"))).toBe(false);
    expect(hasLayoutData(findZone("G1_2"))).toBe(true);
    expect(hasLayoutData(valid())).toBe(true);
  });

  it("picks the loadout for a zone level from the level in the titles", () => {
    const specs = [
      { id: "1", title: "Level 30 · Campaign", levelHint: 30 },
      { id: "2", title: "Level 45 · Campaign", levelHint: 45 },
      { id: "3", title: "Endgame" },
    ];
    expect(plannedLoadoutFor(specs, 44)).toEqual({ specId: "1", title: "Level 30 · Campaign", level: 30 });
    expect(plannedLoadoutFor(specs, 45)?.specId).toBe("2");
    expect(plannedLoadoutFor(specs, 3)?.specId).toBe("1");
    expect(plannedLoadoutFor([{ id: "9", title: "Endgame" }], 10)).toBeUndefined();
    expect(plannedLoadoutFor(undefined, 10)).toBeUndefined();
    expect(plannedLoadoutFor(specs, undefined)).toBeUndefined();
  });

  it("turns directions around and draws entry to exit", () => {
    expect(oppositeDirection("N")).toBe("S");
    expect(oppositeDirection("NE")).toBe("SW");
    expect(variantPath("S", "N", "straight")).toEqual([[0, 28], [0, -28]]);
    expect(variantPath("W", "N", "l")).toEqual([[-28, 0], [0, 0], [0, -28]]);
    expect(variantPath("E", "S", "u")).toHaveLength(4);
  });
});
