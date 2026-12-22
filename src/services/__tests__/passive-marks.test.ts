// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type { PobData, PobTreeSpec } from "@/domain/models";
import { createImportedBuild } from "../importer";
import { buildPassivePlan, type PassivePlan, type PlanStep, type PlanTrackId } from "../passive-plan";
import { focusOn, FOCUS_SCALE, isOnMap, markMotion, markTree, PULSE_PERIOD, pulseAt } from "../passive-marks";
import { allocateTree, TREE_NODES } from "../pob2-tree";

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

/** Passives of a loadout that cost a point and that the bundled tree knows. */
const passivesOf = (spec: PobTreeSpec) =>
  (spec.nodes ?? []).filter((id) => {
    const kind = TREE_NODES.get(id)?.kind;
    return kind && kind !== "classStart" && kind !== "ascStart";
  });

const stepsOf = (track: PlanTrackId, list: Array<[nodeId: number, specId: string]>): PlanStep[] =>
  list.map(([nodeId, specId], index) => ({
    step: index + 1,
    nodeId,
    track,
    weaponSet: track.startsWith("set") ? Number(track.slice(3)) : 0,
    specId,
    basis: "guess",
  }));

/** Two loadouts of one class, and a hand-made plan over them: three steps in the first, one in the second. */
function twoLoadouts() {
  const pob = builds["monk-leveling-loadouts-0_4"];
  const [first, second] = pob.treeSpecs;
  const [a, b, c] = passivesOf(first);
  const d = passivesOf(second).find((id) => !first.nodes?.includes(id))!;
  const plan: PassivePlan = {
    tracks: [{ id: "main", steps: stepsOf("main", [[a, first.id], [b, first.id], [c, first.id], [d, second.id]]) }],
    refunds: [],
    unknown: 0,
  };
  return { pob, first, second, plan, ids: { a, b, c, d } };
}

describe("markTree", () => {
  it("has two loadouts of one class to work with", () => {
    const { first, second, ids } = twoLoadouts();
    expect(first.className).toBe(second.className);
    expect(Object.values(ids).every((id) => typeof id === "number")).toBe(true);
  });

  it("marks the next step loudly and nothing else without more", () => {
    const { pob, first, plan, ids } = twoLoadouts();
    const marks = markTree(first, allocateTree(first), undefined, { pob, plan, count: 1 });

    expect([...marks.marks]).toEqual([[ids.a, "next"]]);
    expect(marks.next.map(({ step, total }) => [step.nodeId, step.step, total])).toEqual([[ids.a, 1, 4]]);
    expect(marks.later).toEqual([]);
    expect(marks.done).toBe(false);
  });

  it("marks the steps after the next one as upcoming, as many as asked for", () => {
    const { pob, first, plan, ids } = twoLoadouts();
    const marks = markTree(first, allocateTree(first), undefined, { pob, plan, progress: { main: 1 }, count: 3 });

    expect(marks.marks.get(ids.b)).toBe("next");
    expect(marks.marks.get(ids.c)).toBe("upcoming");
    expect(marks.marks.has(ids.a)).toBe(false);
    // The fourth step belongs to the second loadout, so it is not marked on the first one.
    expect(marks.marks.has(ids.d)).toBe(false);
    expect(marks.steps.get(ids.c)?.step.step).toBe(3);
  });

  it("names the later loadout instead of marking a passive the map does not show", () => {
    const { pob, first, second, plan, ids } = twoLoadouts();
    const marks = markTree(first, allocateTree(first), undefined, { pob, plan, progress: { main: 3 }, count: 2 });

    expect(marks.next).toEqual([]);
    expect(marks.marks.size).toBe(0);
    expect(marks.later).toHaveLength(1);
    expect(marks.later[0].title).toBe(second.title);
    expect(marks.later[0].step.nodeId).toBe(ids.d);

    const onSecond = markTree(second, allocateTree(second), first, { pob, plan, progress: { main: 3 }, count: 2 });
    expect(onSecond.marks.get(ids.d)).toBe("next");
    expect(onSecond.later).toEqual([]);
  });

  it("is done once every track is taken to its end", () => {
    const { pob, second, plan } = twoLoadouts();
    const marks = markTree(second, allocateTree(second), undefined, { pob, plan, progress: { main: 4 }, count: 5 });

    expect(marks.done).toBe(true);
    expect(marks.next).toEqual([]);
    expect(marks.marks.size).toBe(0);
  });

  it("marks one next passive per track", () => {
    const { pob, first, plan, ids } = twoLoadouts();
    const withSet: PassivePlan = {
      ...plan,
      tracks: [...plan.tracks, { id: "set1", steps: stepsOf("set1", [[ids.c, first.id]]) }],
    };
    const marks = markTree(first, allocateTree(first), undefined, { pob, plan: withSet, count: 1 });

    expect(marks.next.map(({ step }) => step.track)).toEqual(["main", "set1"]);
    expect(marks.marks.get(ids.a)).toBe("next");
    expect(marks.marks.get(ids.c)).toBe("next");
  });

  it("marks passives new since the loadout before, but the next step wins", () => {
    const { pob, first, second, plan, ids } = twoLoadouts();
    const tree = allocateTree(second);
    const fresh = passivesOf(second).filter((id) => !first.nodes?.includes(id));
    const onlyNew = markTree(second, tree, first);

    expect([...onlyNew.marks.keys()].sort()).toEqual([...fresh].sort());
    expect([...onlyNew.marks.values()].every((mark) => mark === "new")).toBe(true);
    expect(onlyNew.next).toEqual([]);

    const withPlan = markTree(second, tree, first, { pob, plan, progress: { main: 3 }, count: 1 });
    expect(withPlan.marks.get(ids.d)).toBe("next");
    expect([...withPlan.marks.values()].filter((mark) => mark === "new")).toHaveLength(fresh.length - 1);
  });

  it("never counts class starts as new", () => {
    const { first, second } = twoLoadouts();
    const marks = markTree(second, allocateTree(second), { ...first, nodes: [] });

    expect([...marks.marks.keys()].some((id) => TREE_NODES.get(id)!.kind.endsWith("Start"))).toBe(false);
  });

  it("only marks passives the selected loadout shows, for every fixture", () => {
    for (const name of FIXTURES) {
      const pob = builds[name];
      const plan = buildPassivePlan(pob);

      for (const spec of pob.treeSpecs) {
        const tree = allocateTree(spec);
        const shown = new Set(tree.visible.map(({ id }) => id));
        const marks = markTree(spec, tree, undefined, { pob: { ...pob, activeTreeSpecId: spec.id }, plan, count: 5 });
        const tracks = marks.next.map(({ step }) => step.track);

        expect(new Set(tracks).size, name).toBe(tracks.length);
        for (const id of marks.marks.keys()) expect(shown.has(id), `${name} ${id}`).toBe(true);
      }
    }
  });
});

describe("markMotion", () => {
  it("pulses only when the player wants it and the system does not ask for less motion", () => {
    expect(markMotion(true, false)).toBe("pulse");
    expect(markMotion(false, false)).toBe("still");
    expect(markMotion(true, true)).toBe("still");
    expect(markMotion(false, true)).toBe("still");
  });
});

describe("pulseAt", () => {
  it("grows from the mark and fades out, once per period", () => {
    expect(pulseAt(0)).toEqual({ phase: 0, scale: 1, alpha: 0.85 });

    const late = pulseAt(PULSE_PERIOD * 0.99);
    expect(late.alpha).toBeLessThan(0.02);
    expect(late.scale).toBeGreaterThan(2);
    expect(pulseAt(PULSE_PERIOD * 2.5)).toEqual(pulseAt(PULSE_PERIOD / 2));
    expect(pulseAt(-PULSE_PERIOD / 4).phase).toBeCloseTo(0.75);
  });
});

describe("focusOn and isOnMap", () => {
  it("centres the map on a passive", () => {
    const [id, node] = [...TREE_NODES].find(([, entry]) => entry.kind === "notable")!;
    const view = focusOn(id)!;

    expect(view).toEqual({ x: node.x, y: node.y, scale: FOCUS_SCALE });
    expect(focusOn(-1)).toBeUndefined();
    expect(isOnMap(id, view, { width: 300, height: 200 })).toBe(true);
    expect(isOnMap(id, { ...view, x: view.x + 5000 }, { width: 300, height: 200 })).toBe(false);
    expect(isOnMap(id, { ...view, x: view.x + 700 }, { width: 300, height: 200 }, 20)).toBe(true);
    expect(isOnMap(id, view, { width: 0, height: 0 })).toBe(false);
  });
});
