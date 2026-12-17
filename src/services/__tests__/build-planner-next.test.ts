// @vitest-environment jsdom
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import treeData from "@/data/poe2/tree.json";
import {
  createNextPlannerFile,
  highlightNext,
  NEXT_FILE_AUTHOR,
  NEXT_FILE_SUFFIX,
  nextFileName,
} from "../build-planner-export";
import { buildPassivePlan } from "../passive-plan";
import { createImportedBuild } from "../importer";

const FIXTURES = path.join(__dirname, "fixtures", "pob2");
const FILES = readdirSync(FIXTURES).filter((file) => file.endsWith(".xml"));
const load = (file: string) => createImportedBuild("code", readFileSync(path.join(FIXTURES, file), "utf8"));
const SID = (treeData as unknown as { nodes: Record<string, { sid: string }> }).nodes;
const balanced = (text: string) => text.split("{").length === text.split("}").length;

describe.each(FILES)("%s", (file) => {
  it("holds the next N passives of every track and nothing else", async () => {
    const build = await load(file);
    const plan = buildPassivePlan(build.pob!);

    for (const count of [1, 3, 5]) {
      const { build: next, steps } = createNextPlannerFile(build, {}, count);
      const json = JSON.parse(JSON.stringify(next));

      for (const key of Object.keys(json)) {
        expect(["ascendancy", "author", "description", "name", "passives"]).toContain(key);
      }
      expect(json).not.toHaveProperty("skills");
      expect(json).not.toHaveProperty("inventory_slots");
      expect(json.author).toBe(NEXT_FILE_AUTHOR);
      expect(json.name).toBe(nextFileName(build));
      expect(json.name.endsWith(NEXT_FILE_SUFFIX)).toBe(true);

      // Each track gives up to `count` passives, in plan order, from its first step.
      const expected = plan.tracks.flatMap((track) => track.steps.slice(0, count));
      expect(steps).toEqual(expected);
      expect(json.passives.map((passive: { id: string }) => passive.id)).toEqual(
        expected.map((step) => SID[step.nodeId].sid),
      );

      for (const [index, passive] of json.passives.entries()) {
        const step = expected[index];
        expect(Object.keys(passive).every((key) => ["id", "weapon_set", "additional_text"].includes(key))).toBe(true);
        expect(passive).not.toHaveProperty("level_interval");
        expect(passive.weapon_set).toBe(step.weaponSet || undefined);
        expect(balanced(passive.additional_text)).toBe(true);
        expect(passive.additional_text).toContain(`${step.step} of ${plan.tracks.find((t) => t.id === step.track)!.steps.length}`);
        // Only the first passive of a track is highlighted.
        expect(passive.additional_text.startsWith("<rgb(")).toBe(step.step === 1);
      }
    }
  });
});

describe("createNextPlannerFile", () => {
  it("starts after the steps taken, per track, and empties a finished track", async () => {
    const build = await load("warrior-warbringer-loadouts-0_5.xml");
    const plan = buildPassivePlan(build.pob!);
    const main = plan.tracks.find((track) => track.id === "main")!;
    const sets = plan.tracks.filter((track) => track.id.startsWith("set"));
    expect(sets.length).toBeGreaterThan(0);

    const { build: next, steps } = createNextPlannerFile(build, { main: 11, [sets[0].id]: sets[0].steps.length }, 2);
    expect(steps.filter((step) => step.track === "main").map((step) => step.step)).toEqual([12, 13]);
    expect(steps.some((step) => step.track === sets[0].id)).toBe(false);
    // The first line says which step it is; attribute choices and weapon sets follow.
    const firstLines = next.passives.slice(0, 2).map((passive) => passive.additional_text?.split("\n")[0]);
    expect(firstLines).toEqual([
      highlightNext(`Next point (step 12 of ${main.steps.length})`, true),
      `After that (step 13 of ${main.steps.length})`,
    ]);

    const setPassive = createNextPlannerFile(build, {}, 1).build.passives.find((passive) => passive.weapon_set);
    expect(setPassive?.additional_text).toContain("Only in weapon set");
  });

  it("keeps the count between 1 and 5 and says when everything is taken", async () => {
    const build = await load("witch-lich-1_0.xml");
    const plan = buildPassivePlan(build.pob!);
    const perTrack = (count: number) => createNextPlannerFile(build, {}, count, { plan }).steps.length;
    expect(perTrack(0)).toBe(perTrack(1));
    expect(perTrack(99)).toBe(perTrack(5));

    const done = Object.fromEntries(plan.tracks.map((track) => [track.id, track.steps.length]));
    const finished = createNextPlannerFile(build, done, 3, { plan }).build;
    expect(finished.passives).toEqual([]);
    expect(finished.description).toContain("is taken");
  });

  it("writes in the locale it is given and exports the ascendancy like the normal export", async () => {
    const build = await load("sorceress-stormweaver-1_0.xml");
    const { build: next } = createNextPlannerFile(build, {}, 1, { translate: (key) => `[${key}]` });
    expect(next.passives[0].additional_text).toContain("[nextFile.next]");
    expect(next.description).toBe("[nextFile.description]");
    expect(next.ascendancy).toMatch(/^Sorceress\d$/);
  });

  it("names the file after the build", () => {
    expect(nextFileName({ name: "  My  build " })).toBe("My build - Next");
  });
});

it("highlights with the markup real files use and drops braces", () => {
  expect(highlightNext("a {b}", true)).toBe("<rgb(240, 87, 58)>{<b>{a b}}");
  expect(highlightNext("a {b}", false)).toBe("a b");
});
