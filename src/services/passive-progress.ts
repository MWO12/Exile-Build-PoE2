/**
 * How far the player is in the passive plan of a build (P8): the step counter follows the
 * passives the game's log reports, and the level gives a suggestion. No React, no i18n.
 *
 * Rules:
 * - Allocating the passive of step k in a track moves that track to at least k; refunding it
 *   moves it to at most k − 1. A value set by hand stays until the next such event, like the
 *   level in P5.
 * - The log does not say in which weapon set a passive was allocated. A passive the plan has in
 *   several tracks moves the first track that has not counted it yet, and a refund the last one
 *   that has; one listed for weapon set I counts there, wherever the player put it.
 * - Ascendancy passives count in the `asc` track if the game ever logs them (not seen so far).
 */

import type { PobData } from "@/domain/models";
import treeData from "@/data/poe2/tree.json";
import { buildPassivePlan, type PassivePlan, type PlanProgress, type PlanTrackId } from "@/services/passive-plan";

/** A passive the game's log reports for a character (mirrors `LogPassiveEvent` of electron/client-log.ts). */
export interface PassiveLogEvent {
  seq: number;
  allocated: boolean;
  /** The node's `sid` in tree.json. */
  id: string;
  name: string;
  character?: string;
}

const NODES = (treeData as unknown as { nodes: Record<string, { sid: string }> }).nodes;
let nodeIds: Map<string, number> | undefined;

/** The node id of a passive id from the log or a `.build` file. */
export function nodeIdForSid(sid: string) {
  nodeIds ??= new Map(Object.entries(NODES).map(([id, node]) => [node.sid, Number(id)]));
  return nodeIds.get(sid);
}

const plans = new WeakMap<PobData, PassivePlan>();

/** The plan of a build, computed once per state of its data. */
export function planOf(pob: PobData) {
  let plan = plans.get(pob);

  if (!plan) {
    plan = buildPassivePlan(pob);
    plans.set(pob, plan);
  }

  return plan;
}

/** Where an allocation or a refund of `nodeId` puts the counter; undefined when it changes nothing. */
export function passiveEventMove(
  plan: PassivePlan,
  progress: PlanProgress,
  nodeId: number,
  allocated: boolean,
): { track: PlanTrackId; steps: number } | undefined {
  const hits = plan.tracks.flatMap(({ id, steps }) =>
    steps.filter((step) => step.nodeId === nodeId).map(({ step }) => ({ track: id, step })),
  );
  const isCounted = ({ track, step }: { track: PlanTrackId; step: number }) => (progress[track] ?? 0) >= step;

  if (allocated) {
    const hit = hits.find((candidate) => !isCounted(candidate));
    return hit && { track: hit.track, steps: hit.step };
  }

  const hit = [...hits].reverse().find(isCounted);
  return hit && { track: hit.track, steps: hit.step - 1 };
}

/**
 * Passive points a character of this level should have spent in the main tree: one per level
 * after the first, plus those from quests. A suggestion only; it never sets the counter.
 */
export function suggestPassiveSteps(level: number, questPoints: number) {
  return Math.max(0, Math.floor(level) - 1 + Math.max(0, Math.floor(questPoints)));
}
