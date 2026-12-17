/**
 * The order in which to take the passives of a PoE2 build (P8), across its loadouts, and which
 * step comes next. No React, no i18n. The views, the "Next" file for the in-game Build Planner and
 * the hint card all read the plan from here.
 *
 * The game counts points apart for the main tree, each weapon set and the ascendancy, so the plan
 * has one track per pool and the player's progress is counted per track.
 */

import type { PobData, PobTreeSpec } from "@/domain/models";
import treeData from "@/data/poe2/tree.json";

/** `main`: points from levels and quests; `set1`..`set3`: weapon-set points; `asc`: ascendancy points. */
export type PlanTrackId = "main" | "set1" | "set2" | "set3" | "asc";

export const PLAN_TRACKS: readonly PlanTrackId[] = ["main", "set1", "set2", "set3", "asc"];

/**
 * Why a step sits where it does:
 * - `author`: the build says so (`Allocation Step #N` of `.build` files);
 * - `path`: the shortest path from what is already allocated leaves only this order;
 * - `guess`: several orders are equally good; the view says so instead of pretending.
 */
export type PlanBasis = "author" | "path" | "guess";

export interface PlanStep {
  /** 1-based position within its track, as shown to the player ("step 12 of 87"). */
  step: number;
  nodeId: number;
  track: PlanTrackId;
  /** Weapon set the passive is bound to, 0 when it always counts. */
  weaponSet: number;
  /** Loadout (tree spec id) that first allocates the passive. */
  specId: string;
  basis: PlanBasis;
}

export interface PlanTrack {
  id: PlanTrackId;
  steps: PlanStep[];
}

export interface PassivePlan {
  /** Only tracks with steps, in the order of PLAN_TRACKS. */
  tracks: PlanTrack[];
  /** Passives a later loadout gives up again (respec); they keep their step in the track. */
  refunds: Array<{ nodeId: number; specId: string }>;
  /** Ids the bundled tree does not know; left out of the plan. */
  unknown: number;
}

/** Steps taken per track; a missing track counts as 0. */
export type PlanProgress = Partial<Record<PlanTrackId, number>>;

interface RawNode {
  k: string;
  a?: string;
  free?: 1;
}

const NODES = (treeData as unknown as { nodes: Record<string, RawNode | undefined> }).nodes;

function costsPoint(node: RawNode) {
  return node.k !== "classStart" && node.k !== "ascStart" && node.k !== "image" && !node.free;
}

function trackOf(node: RawNode, weaponSet: number): PlanTrackId {
  if (node.a) return "asc";
  return weaponSet ? (`set${weaponSet}` as PlanTrackId) : "main";
}

/**
 * The loadouts the plan follows: the selected one and those before it of the same class,
 * in the order of the export, which is how authors order their progression.
 */
export function planLoadouts(pob: PobData): PobTreeSpec[] {
  const selected = pob.treeSpecs.find((spec) => spec.id === pob.activeTreeSpecId) ?? pob.treeSpecs.at(-1);
  if (!selected) return [];
  return pob.treeSpecs.filter((spec) => spec.className === selected.className);
}

/**
 * The plan of a build. PLACEHOLDER: keeps the export order inside a loadout unless the build
 * names steps; the shortest-path order (BFS on tree.json) replaces it.
 */
export function buildPassivePlan(pob: PobData): PassivePlan {
  const tracks = new Map<PlanTrackId, PlanStep[]>();
  const refunds: PassivePlan["refunds"] = [];
  const taken = new Set<number>();
  const unknown = new Set<number>();
  let previous = new Set<number>();

  for (const spec of planLoadouts(pob)) {
    const setOf = new Map(
      Object.entries(spec.weaponSetNodes ?? {}).flatMap(([set, ids]) => ids.map((id) => [id, Number(set)] as const)),
    );
    const now = new Set(spec.nodes ?? []);
    const steps = spec.allocationSteps ?? {};
    const fresh = [...now].filter((id) => !taken.has(id));

    if (Object.keys(steps).length) fresh.sort((left, right) => (steps[left] ?? Infinity) - (steps[right] ?? Infinity));

    for (const id of fresh) {
      const node = NODES[id];
      if (!node) {
        unknown.add(id);
        continue;
      }
      if (!costsPoint(node)) continue;

      const weaponSet = setOf.get(id) ?? 0;
      const track = trackOf(node, weaponSet);
      const list = tracks.get(track) ?? [];
      list.push({
        step: list.length + 1,
        nodeId: id,
        track,
        weaponSet,
        specId: spec.id,
        basis: steps[id] !== undefined ? "author" : "guess",
      });
      tracks.set(track, list);
      taken.add(id);
    }

    for (const id of previous) {
      if (!now.has(id)) refunds.push({ nodeId: id, specId: spec.id });
    }
    previous = now;
  }

  return {
    tracks: PLAN_TRACKS.filter((id) => tracks.has(id)).map((id) => ({ id, steps: tracks.get(id)! })),
    refunds,
    unknown: unknown.size,
  };
}

/** The next `count` steps of every track, after the steps already taken. */
export function nextSteps(plan: PassivePlan, progress: PlanProgress, count = 1): PlanStep[] {
  return plan.tracks.flatMap(({ id, steps }) => {
    const done = Math.max(0, Math.min(steps.length, progress[id] ?? 0));
    return steps.slice(done, done + count);
  });
}

/** Steps a track has in total; 0 when the build has none there. */
export function trackLength(plan: PassivePlan, track: PlanTrackId) {
  return plan.tracks.find(({ id }) => id === track)?.steps.length ?? 0;
}
