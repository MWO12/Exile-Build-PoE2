/**
 * The order in which to take the passives of a PoE2 build (P8), across its loadouts, and which
 * step comes next. No React, no i18n. The views, the "Next" file for the in-game Build Planner and
 * the hint card all read the plan from here.
 *
 * The game counts points apart for the main tree, each weapon set and the ascendancy, so the plan
 * has one track per pool and the player's progress is counted per track.
 *
 * How the order is found. The loadouts of `planLoadouts` are walked in order; each one adds the
 * passives no earlier loadout had ("fresh" ones). A passive keeps the step it got first, also when a
 * later loadout refunds it and an even later one takes it again.
 *
 * 1. Author: a `.build` file (P7) names a step for every passive (`allocationSteps`). Fresh
 *    passives with a step come first in their track, sorted by that step (ties: lower node id),
 *    basis `author`. Fresh passives without one are ordered as below, after them.
 * 2. Path: PoB2 exports have no order. Per track, the fresh passives are taken greedily:
 *    - Allocated at the start of a loadout: the class start, the ascendancy start, free passives
 *      and every passive that already has a step and is still in this loadout.
 *    - A passive can only be taken next to an allocated one (connections `c` of tree.json, both
 *      directions) and only through passives of this loadout. The main track walks main-tree
 *      passives; a weapon set walks the main-tree passives of the whole loadout (its main track is
 *      thought to be taken first) and its own set; the ascendancy walks ascendancy passives from
 *      its start.
 *    - Rule: a breadth-first search from everything allocated, through the fresh passives only,
 *      gives each reachable one its distance. Targets are notables, keystones and jewel sockets
 *      (ascendancy notables included). The nearest target is taken together with the shortest path
 *      to it; ties between targets go to the lower node id, and among several shortest paths the
 *      one that steps back through the lowest-id neighbour at each passive wins. Without a
 *      reachable target, every reachable passive counts as one. Repeat until the track is empty.
 *    - Basis `path` when the rule decided alone; `guess` when it had to break a tie (several
 *      targets at the same distance, or several shortest paths to the chosen one).
 * 3. Fallback: tree.json is tree 1_0, and builds made on 0_4 or 0_5 fall into pieces there
 *    (connections changed). When no fresh passive is reachable, the one nearest to the allocated
 *    part over the whole tree (any passive may be crossed, ties: lower id) is taken as a `guess`,
 *    and the rule above goes on from it. Disconnected passives thus come after the connected ones.
 *
 * Not points: class and ascendancy starts, `free` passives and the options of multiple-choice
 * passives (`mc: "option"`, as PoB2 counts them). Ids of per-class variants (`v`) count as their
 * base node. Ids the bundled tree does not know are counted in `unknown` and left out. Oracle's
 * `unlock` rule spans two tracks and is not modelled; those passives follow their connections.
 *
 * The plan is cached per `PobData` object (they are replaced, not changed, on every edit), so it
 * can be asked for on every render.
 */

import type { PobData, PobTreeSpec } from "@/domain/models";
import { POE2_CLASSES } from "@/domain/poe2-classes";
import treeData from "@/data/poe2/tree.json";

/** `main`: points from levels and quests; `set1`..`set3`: weapon-set points; `asc`: ascendancy points. */
export type PlanTrackId = "main" | "set1" | "set2" | "set3" | "asc";

export const PLAN_TRACKS: readonly PlanTrackId[] = ["main", "set1", "set2", "set3", "asc"];

/**
 * Why a step sits where it does:
 * - `author`: the build says so (`Allocation Step #N` of `.build` files);
 * - `path`: the shortest-path rule (see the module header) places it without breaking a tie;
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
  c: number[];
  free?: 1;
  mc?: string;
  v?: Record<string, { id: number }>;
}

const NODES = (treeData as unknown as { nodes: Record<string, RawNode | undefined> }).nodes;

function costsPoint(node: RawNode) {
  return node.k !== "classStart" && node.k !== "ascStart" && node.k !== "image" && !node.free && node.mc !== "option";
}

function isTarget(node: RawNode) {
  return node.k === "notable" || node.k === "keystone" || node.k === "socket";
}

function trackOf(node: RawNode, weaponSet: number): PlanTrackId {
  if (node.a) return "asc";
  return weaponSet ? (`set${weaponSet}` as PlanTrackId) : "main";
}

interface Graph {
  /** Undirected, sorted by id. Ascendancy and main tree are not linked; artwork nodes are left out. */
  adjacent: Map<number, number[]>;
  /** Id of a per-class variant → its base node. */
  variantBase: Map<number, number>;
}

let graph: Graph | undefined;

function getGraph(): Graph {
  if (graph) return graph;

  const links = new Map<number, Set<number>>();
  const variantBase = new Map<number, number>();
  const link = (from: number, to: number) => {
    let set = links.get(from);
    if (!set) links.set(from, (set = new Set()));
    set.add(to);
  };

  for (const [key, node] of Object.entries(NODES)) {
    if (!node) continue;
    const id = Number(key);

    for (const variant of Object.values(node.v ?? {})) variantBase.set(variant.id, id);
    if (node.k === "image") continue;

    for (const other of node.c) {
      const target = NODES[other];
      if (other === id || !target || target.k === "image" || !target.a !== !node.a) continue;
      link(id, other);
      link(other, id);
    }
  }

  graph = {
    adjacent: new Map([...links].map(([id, set]) => [id, [...set].sort((left, right) => left - right)])),
    variantBase,
  };
  return graph;
}

const byId = (left: number, right: number) => left - right;

interface Search {
  distance: Map<number, number>;
  /** Neighbour one step closer to the allocated part, the lowest such id. */
  parent: Map<number, number>;
  /** Number of shortest paths, capped at 2. */
  paths: Map<number, number>;
}

/** Breadth-first search from the allocated nodes through `open` only. */
function searchOpen(allocated: Set<number>, open: Set<number>, adjacent: Graph["adjacent"]): Search {
  const distance = new Map<number, number>();
  const parent = new Map<number, number>();
  const paths = new Map<number, number>();
  let layer = [...open].filter((id) => (adjacent.get(id) ?? []).some((other) => allocated.has(other))).sort(byId);

  for (const id of layer) {
    distance.set(id, 1);
    paths.set(id, 1);
  }

  for (let depth = 2; layer.length > 0; depth += 1) {
    const next: number[] = [];

    for (const from of layer) {
      for (const to of adjacent.get(from) ?? []) {
        if (!open.has(to)) continue;
        const known = distance.get(to);

        if (known === undefined) {
          distance.set(to, depth);
          parent.set(to, from);
          paths.set(to, paths.get(from)!);
          next.push(to);
        } else if (known === depth) {
          paths.set(to, Math.min(2, paths.get(to)! + paths.get(from)!));
        }
      }
    }

    layer = next.sort(byId);
  }

  return { distance, parent, paths };
}

/** The open node nearest to the allocated part over the whole tree; the lowest id if none is linked. */
function nearestOverTree(allocated: Set<number>, open: Set<number>, adjacent: Graph["adjacent"]) {
  const seen = new Set(allocated);
  let layer = [...allocated];

  while (layer.length > 0) {
    const found: number[] = [];
    const next: number[] = [];

    for (const from of layer) {
      for (const to of adjacent.get(from) ?? []) {
        if (seen.has(to)) continue;
        seen.add(to);
        (open.has(to) ? found : next).push(to);
      }
    }

    if (found.length > 0) return Math.min(...found);
    layer = next;
  }

  return Math.min(...open);
}

/** Orders `fresh` by the greedy rule of the module header. */
function orderByPath(fresh: Iterable<number>, allocated: Set<number>): Array<{ id: number; basis: PlanBasis }> {
  const { adjacent } = getGraph();
  const open = new Set(fresh);
  const done = new Set(allocated);
  const order: Array<{ id: number; basis: PlanBasis }> = [];
  const take = (id: number, basis: PlanBasis) => {
    order.push({ id, basis });
    open.delete(id);
    done.add(id);
  };

  while (open.size > 0) {
    const { distance, parent, paths } = searchOpen(done, open, adjacent);

    if (distance.size === 0) {
      take(nearestOverTree(done, open, adjacent), "guess");
      continue;
    }

    const reachable = [...distance.keys()];
    const targets = reachable.filter((id) => isTarget(NODES[id]!));
    const pool = targets.length > 0 ? targets : reachable;
    const nearest = Math.min(...pool.map((id) => distance.get(id)!));
    const tied = pool.filter((id) => distance.get(id) === nearest);
    const chosen = Math.min(...tied);
    const basis: PlanBasis = tied.length > 1 || paths.get(chosen)! > 1 ? "guess" : "path";
    const path: number[] = [];

    for (let id: number | undefined = chosen; id !== undefined; id = parent.get(id)) path.unshift(id);
    for (const id of path) take(id, basis);
  }

  return order;
}

/** Start nodes of the loadout's class and ascendancy, for loadouts that do not list them. */
function startNodes(spec: PobTreeSpec): number[] {
  const cls = POE2_CLASSES.find(({ name }) => name === spec.className);
  if (!cls) return [];

  const ascendancy = cls.ascendancies.find(({ name }) => name === spec.ascendancy);
  const replaced = cls.ascendancies.find(({ name }) => name === ascendancy?.replaces);
  return [cls.startNode, ascendancy?.startNode ?? replaced?.startNode].filter((id): id is number => id !== undefined);
}

/**
 * The loadouts the plan follows: every loadout of the selected one's class, in the order of the
 * export, which is how authors order their progression. The plan spans the whole build, so the
 * step counter does not depend on which loadout is shown.
 */
export function planLoadouts(pob: PobData): PobTreeSpec[] {
  const selected = pob.treeSpecs.find((spec) => spec.id === pob.activeTreeSpecId) ?? pob.treeSpecs.at(-1);
  if (!selected) return [];
  return pob.treeSpecs.filter((spec) => spec.className === selected.className);
}

const plans = new WeakMap<PobData, PassivePlan>();

/** The plan of a build; see the module header for how the order is found. */
export function buildPassivePlan(pob: PobData): PassivePlan {
  const cached = plans.get(pob);
  if (cached) return cached;

  const plan = createPlan(planLoadouts(pob));
  plans.set(pob, plan);
  return plan;
}

function createPlan(loadouts: PobTreeSpec[]): PassivePlan {
  const { variantBase } = getGraph();
  const tracks = new Map<PlanTrackId, PlanStep[]>();
  const refunds: PassivePlan["refunds"] = [];
  const taken = new Set<number>();
  const unknown = new Set<number>();
  let previous = new Set<number>();

  const resolve = (raw: number) => {
    if (NODES[raw]) return raw;
    const base = variantBase.get(raw);
    if (base === undefined) unknown.add(raw);
    return base;
  };

  for (const spec of loadouts) {
    const setOf = new Map<number, number>();
    const now = new Set<number>();

    for (const raw of spec.nodes ?? []) {
      const id = resolve(raw);
      if (id !== undefined) now.add(id);
    }
    for (const [set, ids] of Object.entries(spec.weaponSetNodes ?? {})) {
      for (const raw of ids) {
        const id = resolve(raw);
        if (id === undefined) continue;
        now.add(id);
        setOf.set(id, Number(set));
      }
    }

    // Allocated before this loadout's new points: starts, free passives, passives with a step.
    const allocated = new Set(startNodes(spec));
    const fresh = new Map<PlanTrackId, number[]>();

    for (const id of now) {
      const node = NODES[id]!;
      if (!costsPoint(node)) {
        if (node.k !== "image" && node.mc !== "option") allocated.add(id);
      } else if (taken.has(id)) {
        allocated.add(id);
      } else {
        const track = trackOf(node, setOf.get(id) ?? 0);
        const list = fresh.get(track);
        if (list) list.push(id);
        else fresh.set(track, [id]);
      }
    }

    const steps = spec.allocationSteps ?? {};
    const inTrack = (track: PlanTrackId) => (id: number) => {
      const node = NODES[id]!;
      if (track === "asc") return Boolean(node.a);
      const set = setOf.get(id) ?? 0;
      // A weapon set walks the whole main tree of the loadout and its own set.
      return !node.a && (set === 0 || `set${set}` === track);
    };

    for (const track of PLAN_TRACKS) {
      const ids = fresh.get(track);
      if (!ids) continue;

      const authored = ids.filter((id) => steps[id] !== undefined).sort((left, right) => steps[left] - steps[right] || left - right);
      const known = new Set([...allocated].filter(inTrack(track)));
      // Weapon sets come after the main track of the same loadout.
      if (track !== "main" && track !== "asc") for (const id of [...now].filter(inTrack("main"))) known.add(id);
      for (const id of authored) known.add(id);

      const ordered = [
        ...authored.map((id) => ({ id, basis: "author" as PlanBasis })),
        ...orderByPath(
          ids.filter((id) => steps[id] === undefined),
          known,
        ),
      ];
      const list = tracks.get(track) ?? [];

      for (const { id, basis } of ordered) {
        list.push({ step: list.length + 1, nodeId: id, track, weaponSet: setOf.get(id) ?? 0, specId: spec.id, basis });
        taken.add(id);
      }
      tracks.set(track, list);
    }

    const current = new Set([...now].filter((id) => costsPoint(NODES[id]!)));
    for (const id of previous) {
      if (!current.has(id)) refunds.push({ nodeId: id, specId: spec.id });
    }
    previous = current;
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
