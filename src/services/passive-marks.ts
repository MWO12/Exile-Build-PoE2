/**
 * What the passive tree marks for the next passive point (P8, "Weg C"), without React or
 * drawing: the next step of each track, the steps after it, and the passives that are new
 * since the loadout before. `components/poe2/PassiveTree.tsx` paints this.
 */

import type { PobData, PobTreeSpec } from "@/domain/models";
import { type PassivePlan, type PlanProgress, type PlanStep, type PlanTrackId, nextSteps, trackLength } from "@/services/passive-plan";
import { type AllocatedTree, TREE_NODES } from "@/services/pob2-tree";

/**
 * - `next`: the next point to take in a track, the one thing that is marked loudly;
 * - `upcoming`: the points after it, as many as the settings ask for;
 * - `new`: allocated in this loadout but not in the one before.
 */
export type PassiveMark = "next" | "upcoming" | "new";

export interface NextOnMap {
  step: PlanStep;
  /** Steps of its track in total, for "step 12 of 87". */
  total: number;
}

export interface TreeMarks {
  /** Node → mark; `next` wins over `upcoming`, which wins over `new`. */
  marks: Map<number, PassiveMark>;
  /** Plan step of every node marked `next` or `upcoming`. */
  steps: Map<number, NextOnMap>;
  /** Next steps this loadout can show, in track order (main, weapon sets, ascendancy). */
  next: NextOnMap[];
  /** Next steps a later loadout first allocates; the map names the loadout instead of marking them. */
  later: Array<NextOnMap & { title: string }>;
  /** The plan has steps and every track is taken to its end. */
  done: boolean;
}

/** Passives that cost no point never count as new. */
const isStart = (id: number) => {
  const kind = TREE_NODES.get(id)?.kind;
  return kind === "classStart" || kind === "ascStart";
};

/** The build's plan and how far the player is in it. */
export interface PlanInput {
  pob: PobData;
  plan: PassivePlan;
  progress?: PlanProgress;
  /** How many steps per track to mark (1 to 5): the first as `next`, the rest as `upcoming`. */
  count: number;
}

/**
 * The marks for the selected loadout `spec`: passives new since `previous`, and with a plan the
 * next steps. A step counts as shown when its loadout is the selected one or one before it, and
 * the node is on the map of the selected loadout.
 */
export function markTree(spec: PobTreeSpec, tree: AllocatedTree, previous?: PobTreeSpec, input?: PlanInput): TreeMarks {
  const marks = new Map<number, PassiveMark>();
  const steps = new Map<number, NextOnMap>();
  const next: TreeMarks["next"] = [];
  const later: TreeMarks["later"] = [];

  if (previous) {
    const before = new Set(previous.nodes);
    for (const id of tree.allocated.keys()) {
      if (!before.has(id) && !isStart(id)) marks.set(id, "new");
    }
  }

  if (!input) return { marks, steps, next, later, done: false };

  const { pob, plan, progress, count } = input;
  const order = new Map(pob.treeSpecs.map((entry, index) => [entry.id, index]));
  const selected = order.get(spec.id) ?? -1;
  const onMap = new Set(tree.visible.map(({ id }) => id));
  const upcoming = nextSteps(plan, progress ?? {}, Math.max(1, count));
  const firstOf = new Set<PlanTrackId>();

  for (const step of upcoming) {
    const first = !firstOf.has(step.track);
    firstOf.add(step.track);

    const total = trackLength(plan, step.track);
    const position = order.get(step.specId) ?? Infinity;

    if (position > selected || !onMap.has(step.nodeId)) {
      // Only the next step is worth a word; the ones after it simply are not marked.
      if (first && position > selected && position !== Infinity) {
        later.push({ step, total, title: pob.treeSpecs[position].title });
      }
      continue;
    }

    if (first) {
      marks.set(step.nodeId, "next");
      steps.set(step.nodeId, { step, total });
      next.push({ step, total });
    } else if (marks.get(step.nodeId) !== "next") {
      marks.set(step.nodeId, "upcoming");
      steps.set(step.nodeId, { step, total });
    }
  }

  return { marks, steps, next, later, done: plan.tracks.length > 0 && upcoming.length === 0 };
}

/** Pulse, or a still ring when the player switched pulsing off or the system asks for less motion. */
export function markMotion(pulse: boolean, reducedMotion: boolean): "pulse" | "still" {
  return pulse && !reducedMotion ? "pulse" : "still";
}

/** Length of one pulse in milliseconds. */
export const PULSE_PERIOD = 1600;

/**
 * The ring that grows out of the next passive at `time` (ms): its radius as a multiple of the
 * mark's radius and its opacity. It starts at the mark and fades as it grows, so it never flashes.
 */
export function pulseAt(time: number, period = PULSE_PERIOD) {
  const phase = (((time % period) + period) % period) / period;
  // Ease out: fast at first, slow at the end.
  const grown = 1 - (1 - phase) ** 2;
  return { phase, scale: 1 + grown * 1.1, alpha: 0.85 * (1 - phase) };
}

/** Tree point in the middle of the map, and CSS pixels per tree unit. */
export interface MapView {
  x: number;
  y: number;
  scale: number;
}

/** Zoom at which a node and its neighbours are readable. */
export const FOCUS_SCALE = 0.22;

/** The view that puts a node in the middle of the map, or nothing when the tree does not know it. */
export function focusOn(nodeId: number, scale = FOCUS_SCALE): MapView | undefined {
  const node = TREE_NODES.get(nodeId);
  return node && { x: node.x, y: node.y, scale };
}

/** Whether a node lies on the map at this view, with `margin` CSS pixels to spare around it. */
export function isOnMap(nodeId: number, view: MapView, size: { width: number; height: number }, margin = 0) {
  const node = TREE_NODES.get(nodeId);
  if (!node || !size.width || !size.height) return false;

  const x = (node.x - view.x) * view.scale + size.width / 2;
  const y = (node.y - view.y) * view.scale + size.height / 2;
  return x >= -margin && y >= -margin && x <= size.width + margin && y <= size.height + margin;
}
