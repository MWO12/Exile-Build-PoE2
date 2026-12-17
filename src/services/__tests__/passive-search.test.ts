// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { PobData, PobTreeSpec } from "@/domain/models";
import { createImportedBuild } from "../importer";
import { buildPassivePlan, trackLength } from "../passive-plan";
import { buildPassiveSearch, describeNextPassive, SEARCH_MAX_LENGTH, type SearchText } from "../passive-search";
import { TREE_NODES } from "../pob2-tree";

const FIXTURES = [
  "witch-lich-1_0",
  "sorceress-stormweaver-1_0",
  "warrior-warbringer-loadouts-0_5",
  "monk-leveling-loadouts-0_4",
  "druid-oracle-0_5",
];
const builds: Record<string, PobData> = {};

beforeAll(async () => {
  for (const name of FIXTURES) {
    const xml = readFileSync(path.join(__dirname, "fixtures", "pob2", `${name}.xml`), "utf8");
    builds[name] = (await createImportedBuild("code", xml)).pob!;
  }
});

const specOf = (nodes: number[], extra: Partial<PobTreeSpec> = {}): PobTreeSpec => ({
  id: "1",
  title: "Default",
  isActive: true,
  className: "Witch",
  ascendancy: "",
  nodes,
  ...extra,
});

const HEAVY_BUFFER = 27491;
const PRACTICED_SIGNS = 36302;
/** Twelve small passives of the main tree are called "Shock Chance" and give 15% increased chance to Shock. */
const SHOCK_CHANCE = [4, 10354, 12925, 20387, 22271, 22937, 36778, 47939, 47957, 49778, 55554, 57810];
/** A small Stormweaver passive: 20% increased chance to Shock. */
const STORMWEAVER_SHOCK = 7998;
const JEWEL_SOCKET = 344;

/** Every step of every fixture, with the loadout that takes it. */
function everyStep() {
  return FIXTURES.flatMap((name) => {
    const pob = builds[name];
    return buildPassivePlan(pob).tracks.flatMap(({ steps }) =>
      steps.map((step) => ({ name, step, spec: pob.treeSpecs.find(({ id }) => id === step.specId)! })),
    );
  });
}

const groupsOf = (text: string) => [...text.matchAll(/"([^"]*)"/g)].map(([, group]) => group);

describe("buildPassiveSearch", () => {
  it("finds a notable by a stat only it has", () => {
    expect(buildPassiveSearch(HEAVY_BUFFER, specOf([]))).toEqual({
      text: '"5% of Damage taken bypasses Energy Shield"',
      matches: 1,
      basis: "stat",
    });
  });

  it("counts every visible passive the text finds and names a notable to look for", () => {
    const search = buildPassiveSearch(SHOCK_CHANCE[0], specOf([]))!;

    expect(search.basis).toBe("stat");
    expect(search.text).toContain("15% increased chance to Shock");
    expect(search.matches).toBeGreaterThanOrEqual(SHOCK_CHANCE.length);
    expect(search.near).toBeDefined();
    expect(["notable", "keystone"]).toContain(TREE_NODES.get(search.near!.nodeId)!.kind);
    expect(search.near!.nodeId).not.toBe(SHOCK_CHANCE[0]);
  });

  it("tells small passives with the same name and stats apart by the notable next to them", () => {
    const spec = specOf([]);
    const searches = SHOCK_CHANCE.map((id) => buildPassiveSearch(id, spec)!);
    const distance = (from: number, to: number) => {
      const [left, right] = [TREE_NODES.get(from)!, TREE_NODES.get(to)!];
      return Math.hypot(left.x - right.x, left.y - right.y);
    };

    // The same text for all of them, so only the landmark helps.
    expect(new Set(searches.map(({ text }) => text)).size).toBe(1);
    expect(new Set(searches.map(({ near }) => near?.name)).size).toBeGreaterThan(SHOCK_CHANCE.length / 2);

    // Where it can, the landmark is closer to its own passive than to any of the others.
    const closest = SHOCK_CHANCE.filter((id, index) =>
      SHOCK_CHANCE.every((other) => other === id || distance(searches[index].near!.nodeId, id) < distance(searches[index].near!.nodeId, other)),
    );
    expect(closest.length).toBeGreaterThan(SHOCK_CHANCE.length / 2);
  });

  it("counts only the ascendancy of the loadout", () => {
    const own = buildPassiveSearch(STORMWEAVER_SHOCK, specOf([], { className: "Sorceress", ascendancy: "Stormweaver" }))!;
    const other = buildPassiveSearch(STORMWEAVER_SHOCK, specOf([], { className: "Sorceress", ascendancy: "Chronomancer" }))!;

    expect(own.text).toBe(other.text);
    expect(own.matches).toBe(other.matches + 1);
  });

  it("searches a name only when it alone finds the passive, with a stat text as fallback", () => {
    const search = buildPassiveSearch(PRACTICED_SIGNS, specOf([]))!;

    expect(search).toMatchObject({ text: '"Practiced Signs"', matches: 1, basis: "name" });
    expect(search.fallback).toMatchObject({ text: '"8% increased Cast Speed"', basis: "stat" });
    expect(search.fallback!.matches).toBeGreaterThan(1);
  });

  it("falls back to the name for passives without stats", () => {
    const search = buildPassiveSearch(JEWEL_SOCKET, specOf([]))!;

    expect(search).toMatchObject({ text: '"Jewel Socket"', basis: "name" });
    expect(search.fallback).toBeUndefined();
    expect(search.matches).toBeGreaterThan(1);
    expect(search.near).toBeDefined();
  });

  it("leaves out unknown passives", () => {
    expect(buildPassiveSearch(999_999, specOf([]))).toBeUndefined();
  });

  it("keeps every text within the length limit", { timeout: 30_000 }, () => {
    expect(SEARCH_MAX_LENGTH).toBe(250);

    for (const maxLength of [50, 24]) {
      for (const { step, spec } of everyStep().filter(({ name }) => name === "witch-lich-1_0")) {
        const search = buildPassiveSearch(step.nodeId, spec, { maxLength });
        for (const text of [search, search?.fallback].filter(Boolean) as SearchText[]) {
          expect(text.text.length, `${step.nodeId} at ${maxLength}`).toBeLessThanOrEqual(maxLength);
        }
      }
    }
  });

  it("gives every passive of the fixtures a text, without search syntax inside", { timeout: 30_000 }, () => {
    for (const { name, step, spec } of everyStep()) {
      const search = buildPassiveSearch(step.nodeId, spec);
      expect(search, `${name} ${step.nodeId}`).toBeDefined();

      for (const { text, matches } of [search!, search!.fallback].filter(Boolean) as SearchText[]) {
        const groups = groupsOf(text);
        expect(text.length).toBeLessThanOrEqual(SEARCH_MAX_LENGTH);
        expect(groups.map((group) => `"${group}"`).join(" ")).toBe(text);
        for (const group of groups) expect(group).not.toMatch(/[\\^$.|?*+()[\]{}!"]|^\s|\s$/);
        expect(matches).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("is deterministic", { timeout: 30_000 }, () => {
    const { treeSpecs } = builds["witch-lich-1_0"];
    const spec = treeSpecs.at(-1)!;
    const ids = (spec.nodes ?? []).slice(0, 40);
    const first = ids.map((id) => buildPassiveSearch(id, spec));
    const reversed = [...ids].reverse().map((id) => buildPassiveSearch(id, spec)).reverse();
    const copied = ids.map((id) => buildPassiveSearch(id, structuredClone(spec)));

    expect(reversed).toEqual(first);
    expect(copied).toEqual(first);
  });
});

describe("describeNextPassive", () => {
  const witch = () => builds["witch-lich-1_0"];

  it("starts with the first step of the main tree and counts the points to the next notable", () => {
    const pob = witch();
    const plan = buildPassivePlan(pob);
    const next = describeNextPassive(pob, {}, { plan })!;
    const steps = plan.tracks[0].steps;

    expect(next.step).toBe(steps[0]);
    expect(next.total).toBe(trackLength(plan, "main"));
    expect(next.name).toBeTruthy();
    expect(next.search).toBeDefined();

    const goal = steps.findIndex(({ nodeId }) => ["notable", "keystone"].includes(TREE_NODES.get(nodeId)!.kind));
    expect(next.target).toMatchObject({ nodeId: steps[goal].nodeId, points: goal + 1 });
  });

  it("follows the step counter", () => {
    const pob = witch();
    const plan = buildPassivePlan(pob);
    const steps = plan.tracks[0].steps;
    const notable = steps.findIndex(({ nodeId }) => TREE_NODES.get(nodeId)!.kind === "notable");
    const next = describeNextPassive(pob, { main: notable }, { plan })!;

    expect(next.step.step).toBe(notable + 1);
    expect(next.kind).toBe("notable");
    expect(next.target).toMatchObject({ nodeId: next.step.nodeId, points: 1 });
  });

  it("moves on to the weapon sets when the main tree is done", () => {
    const pob = witch();
    const plan = buildPassivePlan(pob);
    const next = describeNextPassive(pob, { main: trackLength(plan, "main") }, { plan })!;

    expect(next.step.track).toBe("set1");
    expect(next.step.weaponSet).toBe(1);
    expect(next.total).toBe(trackLength(plan, "set1"));
  });

  it("has nothing left once every track is done", () => {
    const pob = witch();
    const plan = buildPassivePlan(pob);
    const done = Object.fromEntries(plan.tracks.map(({ id, steps }) => [id, steps.length]));

    expect(describeNextPassive(pob, done, { plan })).toBeUndefined();
  });

  it("names the chosen attribute of an attribute passive", () => {
    const pob = witch();
    const plan = buildPassivePlan(pob);
    const steps = plan.tracks[0].steps;
    const index = steps.findIndex(({ nodeId }) => TREE_NODES.get(nodeId)!.kind === "attribute");
    const next = describeNextPassive(pob, { main: index }, { plan })!;

    expect(next.kind).toBe("attribute");
    expect(["Strength", "Dexterity", "Intelligence", "Attribute"]).toContain(next.name);
    expect(next.search!.matches).toBeGreaterThan(1);
    expect(next.search!.near).toBeDefined();
  });
});
