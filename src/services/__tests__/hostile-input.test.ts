// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ascendancyIdsForClass, resolveSpecClass } from "@/domain/poe2-classes";
import { createImportedBuild, rehydrateImportedBuild } from "@/services/importer";
import { MAX_NOTES_LENGTH, sanitizePobNotes, stripMetaTags } from "@/services/pob-display";
import { findBaseInName, lookupGem } from "@/services/pob2-lookup";
import basesData from "@/data/poe2/base-items.json";

/** Text from a stranger's build must neither reach `Object.prototype` nor stall the window. */

const XML = readFileSync(path.join(__dirname, "fixtures", "pob2", "sorceress-stormweaver-1_0.xml"), "utf8");

describe("ids that are names of Object.prototype", () => {
  it("gives no league for an unknown tree version", async () => {
    for (const version of ["__proto__", "constructor"]) {
      const build = await createImportedBuild("code", XML.replace(/treeVersion="[^"]*"/g, `treeVersion="${version}"`));
      expect(build.league).toBeUndefined();
    }
  });

  it("gives no class, ascendancy or gem data", () => {
    expect(resolveSpecClass({ classInternalId: "__proto__", ascendClassId: "toString" })).toEqual({});
    expect(resolveSpecClass({ treeVersion: "__proto__", classId: "constructor", ascendClassId: "name" })).toEqual({});
    expect(ascendancyIdsForClass("__proto__")).toEqual([]);
    expect(lookupGem("x", "y", "constructor")).toEqual({ isSupport: false, isMeta: false, color: undefined });
  });

  it("repairs a build that was stored with objects as texts", async () => {
    const build = await createImportedBuild("code", XML);
    const broken = JSON.parse(JSON.stringify({ ...build, league: {}, className: {}, ascendancy: {} }));
    broken.pob.treeSpecs[0].ascendancy = {};
    const repaired = rehydrateImportedBuild(broken);

    expect(repaired.league).toBe(build.league);
    expect(repaired).toMatchObject({ className: "", ascendancy: "" });
    expect(repaired.labs.every((card) => typeof card.ascendancyChoice === "string")).toBe(true);
  });
});

describe("sanitizePobNotes", () => {
  it("keeps the output of the regex it replaces", () => {
    const old = (value: string) =>
      value
        .replace(/\r\n?/g, "\n")
        .replace(/\^(?:x[0-9a-fA-F]{6}|[0-9])/g, "")
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

    for (const notes of ["", " a \t\r\n\r\n \n\t\nb  c\u00a0\n d ^1 \n", "^xFF00FFTitle  \n  indented\t\n\n\n\nend  ", "\n \n"]) {
      expect(sanitizePobNotes(notes)).toBe(old(notes));
    }
  });

  it("handles a long run of spaces at once and caps the length", () => {
    const start = performance.now();
    expect(sanitizePobNotes(`a${" ".repeat(300_000)}b`).length).toBeLessThanOrEqual(MAX_NOTES_LENGTH);
    expect(performance.now() - start).toBeLessThan(1000);
    expect(sanitizePobNotes("x".repeat(MAX_NOTES_LENGTH + 5))).toHaveLength(MAX_NOTES_LENGTH);
  });
});

describe("findBaseInName", () => {
  it("finds every base, alone and between affixes", () => {
    for (const { name } of (basesData as unknown as { bases: Array<{ name: string }> }).bases) {
      expect(findBaseInName(name)).toBe(name);
    }
    expect(findBaseInName("  Seething Ultimate Life Flask of the Foliage")).toBe("Ultimate Life Flask");
  });

  it("does not stall on a very long name", () => {
    const start = performance.now();
    expect(findBaseInName("word ".repeat(3000))).toBeUndefined();
    expect(performance.now() - start).toBeLessThan(500);
  });
});

describe("stripMetaTags", () => {
  it("drops the tags as before, also with open brackets", () => {
    for (const line of ["{crafted}{range:0.5}+(5-9) to Strength", "a {b", "{}x", "{{a}b}c", "a } {b} {", "plain"]) {
      expect(stripMetaTags(line)).toBe(line.replace(/\{[^}]+\}/g, ""));
    }
  });

  it("stays fast with thousands of open brackets", () => {
    const line = "{".repeat(200_000);
    const start = performance.now();
    expect(stripMetaTags(line)).toBe(line);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
