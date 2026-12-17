// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PassiveStepControls } from "@/components/poe2/PassiveStepControls";
import type { AppState } from "@/domain/models";
import treeData from "@/data/poe2/tree.json";
import { createImportedBuild } from "@/services/importer";
import type { PassivePlan, PlanTrackId } from "@/services/passive-plan";
import { type PassiveLogEvent, nodeIdForSid, passiveEventMove, planOf, suggestPassiveSteps } from "@/services/passive-progress";
import { I18nProvider } from "@/i18n";
import { AppStoreProvider, reducer } from "../app-store";

/** The step counter of the next passive point (P8): by hand, by hotkey and from the game's log. */

const XML = readFileSync(
  path.join(__dirname, "..", "..", "services", "__tests__", "fixtures", "pob2", "warrior-warbringer-loadouts-0_5.xml"),
  "utf8",
);
const SIDS = (treeData as unknown as { nodes: Record<string, { sid: string }> }).nodes;
const EMPTY: AppState = {
  builds: [],
  selectedBuildId: null,
  progressByBuildId: {},
  activeTab: "overview",
  overlayOpacity: 85,
  nextPassive: { count: 1, writeNextFile: false, pulse: true },
};

const importWarrior = async (state = EMPTY) =>
  reducer(state, { type: "import-build", build: await createImportedBuild("code", XML) });
const buildId = (state: AppState, index = 0) => state.builds[index].id;
const stepsOf = (state: AppState, index = 0) => state.progressByBuildId[buildId(state, index)].passiveSteps ?? {};
const planOfState = (state: AppState, index = 0) => planOf(state.builds[index].pob!);
const lengthOf = (state: AppState, track: PlanTrackId) =>
  planOfState(state).tracks.find(({ id }) => id === track)?.steps.length ?? 0;
const step = (state: AppState, track: PlanTrackId, delta: number) =>
  reducer(state, { type: "step-passive", buildId: buildId(state), track, delta });
const setSteps = (state: AppState, track: PlanTrackId, steps: number) =>
  reducer(state, { type: "set-passive-steps", buildId: buildId(state), track, steps });
const link = (state: AppState, level = 20, name = "Aria", index = 0) =>
  reducer(state, { type: "link-character", buildId: buildId(state, index), character: { name, level } });
/** The log's id of the passive at this step of the plan. */
const sidAt = (state: AppState, track: PlanTrackId, at: number) =>
  SIDS[planOfState(state).tracks.find(({ id }) => id === track)!.steps[at - 1].nodeId].sid;

let seq = 1000;
const event = (id: string, allocated = true, character: string | null = "Aria"): PassiveLogEvent => ({
  seq: (seq += 1),
  allocated,
  id,
  name: "Some Passive",
  character: character ?? undefined,
});
const apply = (state: AppState, ...events: PassiveLogEvent[]) => reducer(state, { type: "apply-passive-events", events });

describe("step counter by hand", () => {
  it("moves forward and back, within the plan", async () => {
    const imported = await importWarrior();
    const length = lengthOf(imported, "main");

    expect(length).toBeGreaterThan(10);
    expect(stepsOf(step(step(imported, "main", 1), "main", 1)).main).toBe(2);
    expect(stepsOf(step(step(step(imported, "main", 2), "main", -1), "main", -5)).main).toBe(0);
    expect(stepsOf(setSteps(imported, "main", 999)).main).toBe(length);
    expect(stepsOf(step(setSteps(imported, "main", length), "main", 1)).main).toBe(length);
    expect(step(imported, "main", -1)).toBe(imported);
  });

  it("counts tracks apart and not at all where the build has none", async () => {
    const imported = await importWarrior();
    const tracks = planOfState(imported).tracks.map(({ id }) => id);

    expect(tracks).toContain("set1");
    expect(stepsOf(step(step(imported, "set1", 1), "main", 3))).toEqual({ set1: 1, main: 3 });
    expect(tracks).not.toContain("set3");
    expect(step(imported, "set3", 1)).toBe(imported);
  });

  it("only suggests a step from the level", async () => {
    const linked = setSteps(link(await importWarrior(), 20), "main", 7);
    const levelled = reducer(linked, { type: "sync-characters", characters: [{ name: "Aria", level: 21 }] });

    expect(levelled.progressByBuildId[buildId(levelled)].playerLevel).toBe(21);
    expect(stepsOf(levelled).main).toBe(7);
    expect(stepsOf(reducer(linked, { type: "set-player-level", buildId: buildId(linked), level: 40 })).main).toBe(7);
    expect([suggestPassiveSteps(1, 0), suggestPassiveSteps(21, 0), suggestPassiveSteps(21, 4)]).toEqual([0, 20, 24]);
    expect(suggestPassiveSteps(0, -2)).toBe(0);
  });

  it("keeps the counters across a restart", async () => {
    const counted = apply(step(step(await importWarrior(), "main", 4), "set1", 2), event("not_a_passive"));
    const restarted = reducer(EMPTY, { type: "hydrate", payload: JSON.parse(JSON.stringify(counted)) as AppState });

    expect(stepsOf(restarted)).toEqual({ main: 4, set1: 2 });
    expect(restarted.passiveLogSeq).toBe(counted.passiveLogSeq);
  });

  it("counts for the whole build, whatever loadout is shown", async () => {
    const counted = step(await importWarrior(), "main", 5);
    const { treeSpecs } = counted.builds[0].pob!;
    const switched = reducer(counted, { type: "set-pob-tree-spec", buildId: buildId(counted), specId: treeSpecs[0].id });

    expect(switched.builds[0].pob!.activeTreeSpecId).not.toBe(counted.builds[0].pob!.activeTreeSpecId);
    expect(stepsOf(switched)).toEqual({ main: 5 });
    expect(lengthOf(switched, "main")).toBe(lengthOf(counted, "main"));
  });

  it("keeps quest points typed by hand, between 0 and 99", async () => {
    const imported = await importWarrior();
    const quest = (state: AppState, points: number | undefined) =>
      reducer(state, { type: "set-passive-quest-points", buildId: buildId(state), points });
    const points = (state: AppState) => state.progressByBuildId[buildId(state)].passiveQuestPoints;

    expect(points(quest(imported, 4))).toBe(4);
    expect(points(quest(imported, -3))).toBe(0);
    expect(points(quest(imported, 1000))).toBe(99);
    expect(points(quest(quest(imported, 4), undefined))).toBeUndefined();
  });
});

describe("step counter from the game's log", () => {
  it("moves to the step of an allocated passive and back before a refunded one", async () => {
    const linked = link(await importWarrior());
    const allocated = apply(linked, event(sidAt(linked, "main", 5)));

    expect(stepsOf(allocated).main).toBe(5);
    expect(allocated.progressByBuildId[buildId(allocated)].passiveLog).toEqual({
      name: "Some Passive",
      allocated: true,
      track: "main",
      steps: 5,
    });
    // Earlier passives do not move it back, later refunds do not move it at all.
    expect(stepsOf(apply(allocated, event(sidAt(linked, "main", 2)))).main).toBe(5);
    expect(stepsOf(apply(allocated, event(sidAt(linked, "main", 8), false))).main).toBe(5);
    expect(stepsOf(apply(allocated, event(sidAt(linked, "main", 3), false))).main).toBe(2);
  });

  it("keeps a value set by hand until the next passive from the log", async () => {
    const ahead = setSteps(apply(link(await importWarrior()), event("not_a_passive")), "main", 12);

    expect(stepsOf(apply(ahead, event(sidAt(ahead, "main", 6)))).main).toBe(12);
    expect(stepsOf(apply(ahead, event(sidAt(ahead, "main", 14)))).main).toBe(14);
    expect(stepsOf(apply(ahead, event(sidAt(ahead, "main", 10), false))).main).toBe(9);
  });

  it("counts weapon-set passives in their track", async () => {
    const linked = link(await importWarrior());
    const moved = apply(linked, event(sidAt(linked, "set1", 2)));

    expect(stepsOf(moved)).toEqual({ set1: 2 });
  });

  it("applies every event once, also when the same list comes again", async () => {
    const linked = link(await importWarrior());
    const first = event(sidAt(linked, "main", 3));
    const refund = event(sidAt(linked, "main", 3), false);
    const once = apply(linked, refund, first);

    // Sorted by number: allocated, then refunded.
    expect(stepsOf(once).main).toBe(2);
    expect(once.passiveLogSeq).toBe(refund.seq);
    expect(apply(once, first, refund)).toBe(once);

    const handSet = setSteps(once, "main", 6);
    expect(stepsOf(apply(handSet, first, refund)).main).toBe(6);
  });

  it("ignores other characters, unlinked builds and passives outside the plan", async () => {
    const two = link(await importWarrior(await importWarrior()), 20, "Aria", 1);
    const sid = sidAt(two, "main", 4);
    const inPlan = new Set(planOfState(two).tracks.flatMap(({ steps }) => steps.map(({ nodeId }) => String(nodeId))));
    const nodeOutside = Object.keys(SIDS).find((id) => !inPlan.has(id))!;

    expect(two.progressByBuildId[buildId(two, 0)].character).toBeUndefined();
    expect(stepsOf(apply(two, event(sid, true, "Bram")), 1)).toEqual({});
    expect(stepsOf(apply(two, event(sid, true, null)), 1)).toEqual({});
    expect(stepsOf(apply(two, event(SIDS[nodeOutside].sid)), 1)).toEqual({});
    expect(stepsOf(apply(two, event("no_such_passive")), 1)).toEqual({});

    const applied = apply(two, event(sid));
    expect([stepsOf(applied, 0), stepsOf(applied, 1)]).toEqual([{}, { main: 4 }]);
  });
});

describe("passiveEventMove", () => {
  const plan = (tracks: Record<string, number[]>): PassivePlan => ({
    tracks: Object.entries(tracks).map(([id, nodes]) => ({
      id: id as PlanTrackId,
      steps: nodes.map((nodeId, index) => ({
        step: index + 1,
        nodeId,
        track: id as PlanTrackId,
        weaponSet: id.startsWith("set") ? Number(id.slice(3)) : 0,
        specId: "1",
        basis: "guess" as const,
      })),
    })),
    refunds: [],
    unknown: 0,
  });

  it("moves the first weapon set that lacks a passive, and refunds from the last that has it", () => {
    const both = plan({ main: [1, 2], set1: [7, 9], set2: [8, 9] });

    expect(passiveEventMove(both, {}, 9, true)).toEqual({ track: "set1", steps: 2 });
    expect(passiveEventMove(both, { set1: 2 }, 9, true)).toEqual({ track: "set2", steps: 2 });
    expect(passiveEventMove(both, { set1: 2, set2: 2 }, 9, true)).toBeUndefined();
    expect(passiveEventMove(both, { set1: 2, set2: 2 }, 9, false)).toEqual({ track: "set2", steps: 1 });
    expect(passiveEventMove(both, { set1: 2 }, 9, false)).toEqual({ track: "set1", steps: 1 });
    expect(passiveEventMove(both, {}, 9, false)).toBeUndefined();
    expect(passiveEventMove(both, {}, 3, true)).toBeUndefined();
  });

  it("finds passives by the id the game logs", () => {
    expect(SIDS[String(nodeIdForSid("spells18"))].sid).toBe("spells18");
    expect(nodeIdForSid("energy_shield_recovery30__")).toBeDefined();
    expect(nodeIdForSid("energy_shield_recovery30")).not.toBe(nodeIdForSid("energy_shield_recovery30__"));
    expect(nodeIdForSid("nothing")).toBeUndefined();
  });
});

describe("PassiveStepControls", () => {
  it("shows the count per track, the suggestion from the level and the last move from the log", async () => {
    const linked = link(await importWarrior(), 20);
    const state = apply(setSteps(linked, "main", 3), event(sidAt(linked, "main", 4)));
    window.localStorage.setItem("exile-build-poe.state.v1", JSON.stringify(state));
    const text = renderToStaticMarkup(
      createElement(I18nProvider, null, createElement(AppStoreProvider, null, createElement(PassiveStepControls))),
    ).replace(/<[^>]+>/g, " ");

    expect(text).toContain(`4 of ${lengthOf(state, "main")} taken`);
    expect(text).toContain(`0 of ${lengthOf(state, "set1")} taken`);
    expect(text).toContain("By level: step 19");
    expect(text).toContain("From the game: Some Passive allocated, step 4.");
  });
});

describe("step counter on reimport", () => {
  it("keeps the passives taken and the quest points", async () => {
    let state = setSteps(await importWarrior(), "main", 7);
    state = reducer(state, { type: "set-passive-quest-points", buildId: buildId(state), points: 4 });
    const fresh = await createImportedBuild("code", XML);
    const replaced = reducer(state, { type: "replace-build", oldBuildId: buildId(state), build: fresh });

    expect(replaced.progressByBuildId[fresh.id].passiveSteps).toEqual({ main: 7 });
    expect(replaced.progressByBuildId[fresh.id].passiveQuestPoints).toBe(4);
  });
});
