// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import treeData from "@/data/poe2/tree.json";
import type { PobData, PobTreeSpec } from "@/domain/models";
import { groupImportFiles } from "../build-planner-import";
import { createImportedBuild } from "../importer";
import {
  buildPassivePlan,
  nextSteps,
  type PassivePlan,
  PLAN_TRACKS,
  type PlanStep,
  type PlanTrackId,
  planLoadouts,
  trackLength,
} from "../passive-plan";

interface RawNode {
  n: string;
  sid: string;
  k: string;
  a?: string;
  c: number[];
  free?: 1;
  mc?: string;
  v?: Record<string, { id: number }>;
}

const NODES = (treeData as unknown as { nodes: Record<string, RawNode> }).nodes;

/** Undirected connections, as the plan reads them. */
const ADJACENT = new Map<number, Set<number>>();
for (const [key, node] of Object.entries(NODES)) {
  for (const other of node.c) {
    for (const [from, to] of [[Number(key), other], [other, Number(key)]]) {
      if (!ADJACENT.has(from)) ADJACENT.set(from, new Set());
      ADJACENT.get(from)!.add(to);
    }
  }
}
const linked = (id: number, allocated: Set<number>) => [...(ADJACENT.get(id) ?? [])].some((other) => allocated.has(other));

const costsPoint = (node: RawNode) =>
  !["classStart", "ascStart", "image"].includes(node.k) && !node.free && node.mc !== "option";

// Witch start, a line of small passives to the notable Raw Power, and a second way out of the start.
const WITCH_START = 54447;
const LINE = [4739, 18845, 1755, 41965, 51184];
const OTHER_EXIT = 44871;
const BLOOD_MAGE_START = 59822;
const SANGUIMANCY = 8415;

const FIXTURES = [
  { file: "witch-lich-1_0", unknown: 0, refunds: 0, connected: true },
  { file: "sorceress-stormweaver-1_0", unknown: 0, refunds: 0, connected: true },
  { file: "warrior-warbringer-loadouts-0_5", unknown: 3, refunds: 58, connected: false },
  { file: "monk-leveling-loadouts-0_4", unknown: 8, refunds: 0, connected: false },
  { file: "druid-oracle-0_5", unknown: 1, refunds: 0, connected: false },
];
const builds: Record<string, PobData> = {};

beforeAll(async () => {
  for (const { file } of FIXTURES) {
    const xml = readFileSync(path.join(__dirname, "fixtures", "pob2", `${file}.xml`), "utf8");
    builds[file] = (await createImportedBuild("code", xml)).pob!;
  }
});

const spec = (id: string, nodes: number[], extra: Partial<PobTreeSpec> = {}): PobTreeSpec => ({
  id,
  title: `Loadout ${id}`,
  className: "Witch",
  ascendancy: "",
  isActive: false,
  nodes,
  ...extra,
});

const pobOf = (...treeSpecs: PobTreeSpec[]) =>
  ({ treeSpecs, activeTreeSpecId: treeSpecs.at(-1)?.id }) as unknown as PobData;

const stepsOf = (plan: PassivePlan, track: PlanTrackId) => plan.tracks.find(({ id }) => id === track)?.steps ?? [];
const idsOf = (plan: PassivePlan, track: PlanTrackId) => stepsOf(plan, track).map(({ nodeId }) => nodeId);

/**
 * Walks the plan like a player would and returns the steps that are not next to anything
 * allocated at that moment, following the rules of the module header.
 */
function unlinkedSteps(pob: PobData, plan: PassivePlan) {
  const bySpec = new Map<string, PlanStep[]>();
  for (const track of plan.tracks) {
    for (const step of track.steps) bySpec.set(step.specId, [...(bySpec.get(step.specId) ?? []), step]);
  }

  const taken = new Set<number>();
  const unlinked: PlanStep[] = [];

  for (const loadout of planLoadouts(pob)) {
    const now = new Set(loadout.nodes);
    const setOf = new Map(
      Object.entries(loadout.weaponSetNodes ?? {}).flatMap(([set, ids]) => ids.map((id) => [id, Number(set)] as const)),
    );
    const base = [...now].filter((id) => NODES[id] && (taken.has(id) || !costsPoint(NODES[id])));
    const steps = bySpec.get(loadout.id) ?? [];

    for (const track of PLAN_TRACKS) {
      const allocated = new Set(
        base.filter((id) => {
          const node = NODES[id];
          if (track === "asc") return Boolean(node.a);
          const set = setOf.get(id) ?? 0;
          return !node.a && (set === 0 || `set${set}` === track);
        }),
      );
      if (track.startsWith("set")) {
        for (const id of now) if (NODES[id] && !NODES[id].a && !setOf.get(id)) allocated.add(id);
      }

      for (const step of steps.filter((entry) => entry.track === track)) {
        if (!linked(step.nodeId, allocated)) unlinked.push(step);
        allocated.add(step.nodeId);
        taken.add(step.nodeId);
      }
    }
  }

  return unlinked;
}

describe.each(FIXTURES)("plan of $file", (expected) => {
  let pob: PobData;
  let plan: PassivePlan;

  beforeAll(() => {
    pob = builds[expected.file];
    plan = buildPassivePlan(pob);
  });

  it("is the same every time", () => {
    expect(buildPassivePlan({ ...pob, treeSpecs: structuredClone(pob.treeSpecs) })).toEqual(plan);
  });

  it("numbers the steps 1..n in every track, in the order of PLAN_TRACKS", () => {
    expect(plan.tracks.map(({ id }) => id)).toEqual(PLAN_TRACKS.filter((id) => plan.tracks.some((track) => track.id === id)));

    for (const track of plan.tracks) {
      expect(track.steps.length).toBeGreaterThan(0);
      expect(track.steps.map(({ step }) => step)).toEqual(track.steps.map((_, index) => index + 1));
      expect(track.steps.every((step) => step.track === track.id)).toBe(true);
    }
  });

  it("holds every passive that costs a point exactly once, in the track of its pool", () => {
    const loadouts = planLoadouts(pob);
    const expectedIds = new Set(loadouts.flatMap((loadout) => loadout.nodes ?? []).filter((id) => NODES[id] && costsPoint(NODES[id])));
    const steps = plan.tracks.flatMap(({ steps: list }) => list);

    expect(steps).toHaveLength(expectedIds.size);
    expect(new Set(steps.map(({ nodeId }) => nodeId))).toEqual(expectedIds);

    for (const step of steps) {
      const loadout = loadouts.find(({ id }) => id === step.specId)!;
      const set = Number(Object.entries(loadout.weaponSetNodes ?? {}).find(([, ids]) => ids.includes(step.nodeId))?.[0] ?? 0);
      expect(step.weaponSet).toBe(set);
      expect(step.track).toBe(NODES[step.nodeId].a ? "asc" : set ? `set${set}` : "main");
      expect(step.basis).not.toBe("author");
    }
  });

  it("counts unknown ids and refunds", () => {
    expect(plan.unknown).toBe(expected.unknown);
    expect(plan.refunds).toHaveLength(expected.refunds);
  });

  it(
    expected.connected
      ? "takes every passive next to an allocated one"
      : "marks every passive that is not next to an allocated one on tree 1_0 as a guess",
    () => {
      const unlinked = unlinkedSteps(pob, plan);
      if (expected.connected) expect(unlinked).toEqual([]);
      else {
        expect(unlinked.length).toBeGreaterThan(0);
        expect(unlinked.every(({ basis }) => basis === "guess")).toBe(true);
      }
    },
  );

  it("has passives the rule can place and passives where it had to guess", () => {
    const steps = plan.tracks.flatMap(({ steps: list }) => list);
    expect(steps.some(({ basis }) => basis === "path")).toBe(true);
    expect(steps.some(({ basis }) => basis === "guess")).toBe(true);
  });
});

describe("plan of the fixtures in detail", () => {
  it("walks from the Witch start to Raw Power first", () => {
    const plan = buildPassivePlan(builds["witch-lich-1_0"]);
    expect(stepsOf(plan, "main").slice(0, 5)).toEqual(
      LINE.map((nodeId, index) => ({ step: index + 1, nodeId, track: "main", weaponSet: 0, specId: "1", basis: "path" })),
    );
  });

  it("keeps the weapon sets apart and gives the ascendancy its own track", () => {
    const plan = buildPassivePlan(builds["witch-lich-1_0"]);
    expect(plan.tracks.map(({ id, steps }) => [id, steps.length])).toEqual([
      ["main", 73],
      ["set1", 21],
      ["set2", 21],
      ["asc", 8],
    ]);
    expect(stepsOf(plan, "set1").every(({ weaponSet }) => weaponSet === 1)).toBe(true);
    expect(stepsOf(plan, "set2").every(({ weaponSet }) => weaponSet === 2)).toBe(true);
    expect(stepsOf(plan, "asc").every(({ nodeId }) => NODES[nodeId].a === "Lich")).toBe(true);
  });

  it("refunds what a later loadout gives up, without new steps for passives taken again", () => {
    const pob = builds["warrior-warbringer-loadouts-0_5"];
    const plan = buildPassivePlan(pob);
    const loadouts = planLoadouts(pob);
    const stepped = new Set(plan.tracks.flatMap(({ steps }) => steps.map(({ nodeId }) => nodeId)));

    expect(loadouts).toHaveLength(4);
    for (const { nodeId, specId } of plan.refunds) {
      const index = loadouts.findIndex(({ id }) => id === specId);
      expect(index).toBeGreaterThan(0);
      expect(loadouts[index - 1].nodes).toContain(nodeId);
      expect(loadouts[index].nodes).not.toContain(nodeId);
      expect(stepped.has(nodeId)).toBe(true);
    }
  });

  it("follows the chain of loadouts of the Monk", () => {
    const plan = buildPassivePlan(builds["monk-leveling-loadouts-0_4"]);
    const specIds = stepsOf(plan, "main").map(({ specId }) => specId);
    // Every loadout adds passives, in the order of the export.
    expect([...new Set(specIds)]).toEqual(["1", "2", "3", "4", "5"]);
    expect(specIds).toEqual([...specIds].sort());
  });

  it("is cached per build object and fast enough to ask for on every render", () => {
    const pob = builds["druid-oracle-0_5"];
    expect(buildPassivePlan(pob)).toBe(buildPassivePlan(pob));

    const started = performance.now();
    for (const { file } of FIXTURES) buildPassivePlan({ ...builds[file] });
    expect(performance.now() - started).toBeLessThan(500);
  });
});

describe("plan rules", () => {
  it("orders a line of passives from the class start, whatever the export order", () => {
    const plan = buildPassivePlan(pobOf(spec("1", [WITCH_START, ...[...LINE].reverse()])));
    expect(idsOf(plan, "main")).toEqual(LINE);
    expect(stepsOf(plan, "main").every(({ basis }) => basis === "path")).toBe(true);
  });

  it("starts at the class start even when the loadout does not list it", () => {
    const plan = buildPassivePlan(pobOf(spec("1", [...LINE].reverse())));
    expect(idsOf(plan, "main")).toEqual(LINE);
  });

  it("breaks ties by the lower id and says it guessed", () => {
    const plan = buildPassivePlan(pobOf(spec("1", [WITCH_START, OTHER_EXIT, LINE[0]])));
    expect(stepsOf(plan, "main").map(({ nodeId, basis }) => [nodeId, basis])).toEqual([
      [Math.min(OTHER_EXIT, LINE[0]), "guess"],
      [Math.max(OTHER_EXIT, LINE[0]), "path"],
    ]);
  });

  it("goes for the nearest notable before passives that lead nowhere", () => {
    // OTHER_EXIT is next to the start, Raw Power five passives away; with no other target the
    // line comes first, because only Raw Power is a target.
    const plan = buildPassivePlan(pobOf(spec("1", [WITCH_START, OTHER_EXIT, ...LINE])));
    expect(idsOf(plan, "main")).toEqual([...LINE, OTHER_EXIT]);
  });

  it("takes passives that are cut off after the connected ones, as guesses", () => {
    const far = Number(Object.keys(NODES).find((key) => NODES[key].k === "notable" && !NODES[key].a && !linked(Number(key), new Set(LINE)))!);
    const plan = buildPassivePlan(pobOf(spec("1", [WITCH_START, far, ...LINE.slice(0, 2)])));

    expect(stepsOf(plan, "main").map(({ nodeId, basis }) => [nodeId, basis])).toEqual([
      [LINE[0], "path"],
      [LINE[1], "path"],
      [far, "guess"],
    ]);
  });

  it("keeps weapon-set passives in their own track, reachable through the main tree", () => {
    const plan = buildPassivePlan(
      pobOf(spec("1", [WITCH_START, ...LINE], { weaponSetNodes: { "1": [LINE[2]], "2": [LINE[3], LINE[4]] } })),
    );

    expect(stepsOf(plan, "main").map(({ nodeId }) => nodeId)).toEqual(LINE.slice(0, 2));
    expect(stepsOf(plan, "set1").map(({ nodeId, weaponSet, step }) => [nodeId, weaponSet, step])).toEqual([[LINE[2], 1, 1]]);
    // Set 2 cannot pass through the passive of set 1, so its line is cut off there.
    expect(stepsOf(plan, "set2").map(({ nodeId, basis }) => [nodeId, basis])).toEqual([
      [LINE[3], "guess"],
      [LINE[4], "path"],
    ]);
  });

  it("gives the ascendancy its own track from its start, through free passives", () => {
    const smalls = [...ADJACENT.get(SANGUIMANCY)!].filter((id) => NODES[id].a === "Blood Mage" && NODES[id].k === "small").slice(0, 2);
    const plan = buildPassivePlan(
      pobOf(spec("1", [WITCH_START, BLOOD_MAGE_START, SANGUIMANCY, ...smalls, LINE[0]], { ascendancy: "Blood Mage" })),
    );

    expect(NODES[SANGUIMANCY].free).toBe(1);
    expect(idsOf(plan, "main")).toEqual([LINE[0]]);
    expect(idsOf(plan, "asc")).toEqual(smalls.sort((left, right) => left - right));
    expect(stepsOf(plan, "asc").map(({ step }) => step)).toEqual([1, 2]);
  });

  it("finds the ascendancy start for a loadout that does not list it", () => {
    const [small] = [...ADJACENT.get(SANGUIMANCY)!].filter((id) => NODES[id].a === "Blood Mage" && NODES[id].k === "small");
    const plan = buildPassivePlan(pobOf(spec("1", [SANGUIMANCY, small], { ascendancy: "Blood Mage" })));
    expect(stepsOf(plan, "asc").map(({ nodeId, basis }) => [nodeId, basis])).toEqual([[small, "path"]]);
  });

  it("does not count starts, free passives and multiple-choice options as points", () => {
    const option = Number(Object.keys(NODES).find((key) => NODES[key].mc === "option"));
    const plan = buildPassivePlan(pobOf(spec("1", [WITCH_START, BLOOD_MAGE_START, SANGUIMANCY, option])));
    expect(plan.tracks).toEqual([]);
  });

  it("counts attribute passives as points", () => {
    const attribute = [...ADJACENT.get(LINE[0])!].find((id) => NODES[id].k === "attribute")!;
    const plan = buildPassivePlan(pobOf(spec("1", [WITCH_START, LINE[0], attribute], { attributeNodes: { str: [attribute], dex: [], int: [] } })));
    expect(idsOf(plan, "main")).toEqual([LINE[0], attribute]);
  });

  it("counts unknown ids and reads per-class variants as their base passive", () => {
    const [key, shared] = Object.entries(NODES).find(([, node]) => node.v && !node.a)!;
    const base = Number(key);
    const variant = Object.values(shared.v!)[0].id;
    const plan = buildPassivePlan(pobOf(spec("1", [WITCH_START, LINE[0], 999_999, -3, variant])));

    expect(plan.unknown).toBe(2);
    expect(idsOf(plan, "main")).toContain(base);
    expect(idsOf(plan, "main")).not.toContain(variant);
  });

  it("refunds passives between loadouts and keeps their steps", () => {
    const plan = buildPassivePlan(
      pobOf(
        spec("1", [WITCH_START, ...LINE.slice(0, 4)]),
        spec("2", [WITCH_START, ...LINE.slice(0, 2), OTHER_EXIT]),
        spec("3", [WITCH_START, ...LINE]),
      ),
    );

    expect(plan.refunds).toEqual([
      { nodeId: LINE[2], specId: "2" },
      { nodeId: LINE[3], specId: "2" },
      { nodeId: OTHER_EXIT, specId: "3" },
    ]);
    expect(stepsOf(plan, "main").map(({ nodeId, specId }) => [nodeId, specId])).toEqual([
      [LINE[0], "1"],
      [LINE[1], "1"],
      [LINE[2], "1"],
      [LINE[3], "1"],
      [OTHER_EXIT, "2"],
      [LINE[4], "3"],
    ]);
  });

  it("follows only loadouts of the selected class", () => {
    const pob = pobOf(spec("1", [WITCH_START, LINE[0]]), spec("2", [OTHER_EXIT], { className: "Ranger" }), spec("3", [WITCH_START, ...LINE.slice(0, 2)]));
    expect(planLoadouts(pob).map(({ id }) => id)).toEqual(["1", "3"]);
    expect(idsOf(buildPassivePlan(pob), "main")).toEqual(LINE.slice(0, 2));
  });
});

describe("plan of .build files", () => {
  it("uses the author's steps per track, before passives without a step", () => {
    const plan = buildPassivePlan(
      pobOf(
        spec("1", [WITCH_START, ...LINE, OTHER_EXIT], {
          weaponSetNodes: { "1": [OTHER_EXIT] },
          // Against the path on purpose: the author wins.
          allocationSteps: { [LINE[3]]: 1, [LINE[1]]: 2, [LINE[0]]: 2, [OTHER_EXIT]: 1 },
        }),
      ),
    );

    expect(stepsOf(plan, "main").map(({ nodeId, basis }) => [nodeId, basis])).toEqual([
      [LINE[3], "author"],
      [Math.min(LINE[0], LINE[1]), "author"],
      [Math.max(LINE[0], LINE[1]), "author"],
      // Not named by the author: ordered by path from what is already allocated, notable first.
      [LINE[4], "path"],
      [LINE[2], "path"],
    ]);
    expect(stepsOf(plan, "set1").map(({ nodeId, basis, step }) => [nodeId, basis, step])).toEqual([[OTHER_EXIT, "author", 1]]);
  });

  it("reads the steps of imported files", async () => {
    const step = (number: number) => `<b>{<m>{Allocation Step #${number}}}`;
    const file = {
      name: "Plan Test - Campaign",
      link: "https://example.com/planner/plan",
      ascendancy: "Witch1",
      passives: [
        { id: NODES[LINE[2]].sid, additional_text: step(3) },
        { id: NODES[LINE[0]].sid, additional_text: step(1) },
        { id: NODES[OTHER_EXIT].sid, weapon_set: 1, additional_text: step(1) },
        { id: NODES[LINE[1]].sid, additional_text: step(2) },
        { id: "no_such_passive", additional_text: step(4) },
      ],
    };
    const [source] = groupImportFiles([JSON.stringify(file)]);
    const pob = (await createImportedBuild("file", source)).pob!;
    const plan = buildPassivePlan(pob);

    expect(stepsOf(plan, "main").map(({ nodeId, basis }) => [nodeId, basis])).toEqual(LINE.slice(0, 3).map((id) => [id, "author"]));
    expect(stepsOf(plan, "set1").map(({ nodeId, basis }) => [nodeId, basis])).toEqual([[OTHER_EXIT, "author"]]);
    expect(plan.unknown).toBe(1);
  });
});

describe("next steps", () => {
  const plan = () =>
    buildPassivePlan(
      pobOf(spec("1", [WITCH_START, ...LINE, OTHER_EXIT], { weaponSetNodes: { "1": [OTHER_EXIT] } })),
    );

  it("gives the next step of every track after the progress", () => {
    expect(nextSteps(plan(), {}).map(({ nodeId }) => nodeId)).toEqual([LINE[0], OTHER_EXIT]);
    expect(nextSteps(plan(), { main: 2, set1: 1 }).map(({ nodeId, step }) => [nodeId, step])).toEqual([[LINE[2], 3]]);
  });

  it("gives several steps and clamps the progress", () => {
    expect(nextSteps(plan(), { main: 3 }, 5).map(({ nodeId }) => nodeId)).toEqual([LINE[3], LINE[4], OTHER_EXIT]);
    expect(nextSteps(plan(), { main: -4, set1: 99 }, 2).map(({ nodeId }) => nodeId)).toEqual(LINE.slice(0, 2));
    expect(nextSteps(plan(), { main: 5, set1: 1 })).toEqual([]);
  });

  it("knows the length of every track", () => {
    expect(trackLength(plan(), "main")).toBe(5);
    expect(trackLength(plan(), "set1")).toBe(1);
    expect(trackLength(plan(), "asc")).toBe(0);
    expect(trackLength(buildPassivePlan(pobOf()), "main")).toBe(0);
  });
});
