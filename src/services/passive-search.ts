/**
 * A text for the game's passive tree search (P8, way B): the player presses Ctrl+F on the tree
 * and pastes it, the game lights up the matches. The app never sends keys; it only fills the
 * clipboard when asked. No React, no i18n.
 *
 * What is known about the search (research of 2026-12-17, see HANDOFF.md): it ignores case,
 * takes up to 250 characters since patch 0.5.0 (50 before), `"..."` groups a phrase, groups
 * separated by a space must all match, `|` means or, `!` at the start of a group negates it,
 * and a subset of regular expressions works. Since 0.5.1 it matches the stats of passives,
 * including the options of multiple-choice passives. Whether it also matches the names of
 * passives is NOT confirmed, so a stat text is preferred and a name is only used when it is
 * clearly better, with a stat text as fallback.
 *
 * To stay clear of the syntax, texts never contain the characters the search reads as regex
 * or syntax (`+`, `.`, `(`, `"`, `!` ...); a stat line is cut there and only the pieces are used.
 */

import type { PobData, PobTreeSpec } from "@/domain/models";
import treeData from "@/data/poe2/tree.json";
import { buildPassivePlan, nextSteps, type PassivePlan, type PlanProgress, type PlanStep } from "@/services/passive-plan";
import { allocateTree, TREE_NODES, type TreeNode } from "@/services/pob2-tree";
import { describePassive } from "@/services/pob2-view";

/** Characters the search box takes since patch 0.5.0; before it was 50. */
export const SEARCH_MAX_LENGTH = 250;

interface RawText {
  n: string;
  s?: string[];
}

interface RawNode extends RawText {
  k: string;
  a?: string;
  sw?: string[];
  v?: Record<string, RawText>;
  op?: RawText[];
}

const { nodes: RAW_NODES, attributeOptions } = treeData as unknown as {
  nodes: Record<string, RawNode | undefined>;
  /** Strength, Dexterity, Intelligence. */
  attributeOptions: RawText[];
};

/** Where a stat line is cut: regex and search syntax, and line breaks. */
export const SYNTAX = /[\\^$.|?*+()[\]{}"!\n]+/;

export type SearchBasis = "stat" | "name";

export interface SearchText {
  /** What to paste, quotes included. */
  text: string;
  /** Visible passives it lights up, the wanted one included. */
  matches: number;
  basis: SearchBasis;
}

export interface PassiveSearch extends SearchText {
  /** When the text is a name: the best stat text, in case the game does not search names. */
  fallback?: SearchText;
  /** When the text lights up more than one passive: a keystone or notable close to the wanted one. */
  near?: { nodeId: number; name: string };
}

export interface SearchOptions {
  /** Longest text the search box takes; SEARCH_MAX_LENGTH by default. */
  maxLength?: number;
}

/** The ascendancy a node belongs to is shown when it is the loadout's, or the base of a switched one. */
function isOwnAscendancy(raw: RawNode, ascendancy: string) {
  return raw.a === ascendancy || Boolean(raw.sw?.includes(ascendancy));
}

/** Text of a node as the class sees it before anything is chosen on it. */
function baseText(raw: RawNode, spec: PobTreeSpec): RawText {
  return raw.v?.[spec.ascendancy ?? ""] ?? raw.v?.[spec.className ?? ""] ?? raw;
}

function linesOf(text: RawText) {
  return [text.n, ...(text.s ?? []).flatMap((line) => line.split("\n"))];
}

/**
 * Everything the search can find on a node, lower case, one line each. Generous on purpose:
 * options and the chosen attribute count too, so a match count is never too low.
 */
function searchableText(id: number, raw: RawNode, spec: PobTreeSpec) {
  const texts = [baseText(raw, spec), ...(raw.op ?? [])];
  const chosen = describePassive(id, spec);

  if (chosen) texts.push({ n: chosen.name, s: chosen.stats });
  if (raw.k === "attribute") texts.push(...attributeOptions);

  return [...new Set(texts.flatMap(linesOf))].join("\n").toLowerCase();
}

interface Haystack {
  nodes: TreeNode[];
  texts: string[];
}

const haystacks = new WeakMap<PobTreeSpec, Haystack>();

/** The passives the game shows for this loadout: the tree and the loadout's own ascendancy. */
function haystackOf(spec: PobTreeSpec): Haystack {
  let haystack = haystacks.get(spec);

  if (!haystack) {
    const allocated = new Set(spec.nodes);
    const nodes = allocateTree(spec).visible.filter((node) => {
      const raw = RAW_NODES[node.id];
      return raw && (!raw.a || allocated.has(node.id) || isOwnAscendancy(raw, spec.ascendancy ?? ""));
    });

    haystack = { nodes, texts: nodes.map((node) => searchableText(node.id, RAW_NODES[node.id]!, spec)) };
    haystacks.set(spec, haystack);
  }

  return haystack;
}

/**
 * Every run of whole words of a line that avoids the syntax characters, shortest first for each
 * start, so that a longer run only needs to be looked for where the shorter one was found.
 */
function* phrasesOf(line: string, maxLength: number) {
  for (const piece of line.split(SYNTAX)) {
    const words = piece.trim().split(/\s+/).filter(Boolean);

    for (let start = 0; start < words.length; start += 1) {
      const runs: string[] = [];

      for (let end = start + 1; end <= words.length; end += 1) {
        const phrase = words.slice(start, end).join(" ");
        if (phrase.length + 2 > maxLength) break;
        runs.push(phrase);
      }

      if (runs.length) yield runs;
    }
  }
}

/** The longest piece of a name that avoids the syntax characters. */
function namePhrase(name: string, maxLength: number) {
  const piece = name
    .split(SYNTAX)
    .map((part) => part.trim())
    .sort((left, right) => right.length - left.length)[0];
  return piece && piece.length + 2 <= maxLength ? piece : undefined;
}

interface Candidate extends SearchText {
  /** Phrases that must all be found, each one quoted group of the text. */
  parts: string[];
  /** Indices into the haystack. */
  hits: number[];
  /** Which line of the wanted node it comes from; pairs need two different lines. */
  line: number;
}

function quote(parts: string[]) {
  return parts.map((part) => `"${part}"`).join(" ");
}

function hitsOf(parts: string[], haystack: Haystack, among?: number[]) {
  const lower = parts.map((part) => part.toLowerCase());
  const pool = among ?? haystack.texts.map((_, index) => index);
  return pool.filter((index) => lower.every((part) => haystack.texts[index].includes(part)));
}

/**
 * Fewest matches first. Then one group before two, the longer text (it says more and is less
 * likely to hit something the bundled data does not know), and finally the text, so the result
 * never depends on the order of the data.
 */
function compare(left: Candidate, right: Candidate) {
  return (
    left.matches - right.matches ||
    left.parts.length - right.parts.length ||
    right.text.length - left.text.length ||
    left.text.localeCompare(right.text)
  );
}

/** The keystone or notable to look for next to the wanted passive, ideally closer to it than to any other match. */
function landmark(target: TreeNode, others: TreeNode[], haystack: Haystack, spec: PobTreeSpec) {
  const distance = (from: TreeNode, to: TreeNode) => Math.hypot(from.x - to.x, from.y - to.y);
  const named = haystack.nodes
    .filter(
      (node) =>
        node !== target && (node.kind === "notable" || node.kind === "keystone") && node.ascendancy === target.ascendancy,
    )
    .sort((left, right) => distance(left, target) - distance(right, target) || left.id - right.id);
  const best =
    named.find((node) => others.every((other) => distance(node, target) < distance(node, other))) ?? named[0];
  const name = best && describePassive(best.id, spec)?.name;

  return best && name ? { nodeId: best.id, name } : undefined;
}

/**
 * The search text for one passive of a loadout: as few matches as possible, at most `maxLength`
 * characters. Undefined when the passive is not on the bundled tree or has no usable text.
 */
export function buildPassiveSearch(nodeId: number, spec: PobTreeSpec, options: SearchOptions = {}): PassiveSearch | undefined {
  const maxLength = options.maxLength ?? SEARCH_MAX_LENGTH;
  const raw = RAW_NODES[nodeId];
  const target = TREE_NODES.get(nodeId);
  if (!raw || !target) return undefined;

  const visible = haystackOf(spec);
  // Not visible yet (behind an unlock or a choice): search as if it were.
  const haystack = visible.nodes.includes(target)
    ? visible
    : { nodes: [...visible.nodes, target], texts: [...visible.texts, searchableText(nodeId, raw, spec)] };
  const self = haystack.nodes.indexOf(target);

  const make = (parts: string[], basis: SearchBasis, line: number, among?: number[]): Candidate => {
    const hits = hitsOf(parts, haystack, among);
    return { text: quote(parts), parts, matches: hits.length, basis, line, hits };
  };

  // The stats of the passive and of its options.
  const base = baseText(raw, spec);
  const statLines = [...new Set([...(base.s ?? []), ...(raw.op ?? []).flatMap((option) => option.s ?? [])])].flatMap(
    (line) => line.split("\n"),
  );
  const stats: Candidate[] = [];
  const seen = new Set<string>();

  for (const [index, line] of statLines.entries()) {
    for (const runs of phrasesOf(line, maxLength)) {
      let among: number[] | undefined;

      for (const phrase of runs) {
        const candidate = make([phrase], "stat", index, among);
        among = candidate.hits;
        if (!seen.has(phrase.toLowerCase())) stats.push(candidate);
        seen.add(phrase.toLowerCase());
      }
    }
  }

  stats.sort(compare);
  const pairs: Candidate[] = [];

  // Two stat lines together can tell apart passives that share one of them.
  if (stats[0] && stats[0].matches > 1) {
    const bestPerLine = statLines.flatMap((_, line) => stats.find((candidate) => candidate.line === line) ?? []);

    for (const [index, left] of bestPerLine.entries()) {
      for (const right of bestPerLine.slice(index + 1)) {
        const parts = [left.parts[0], right.parts[0]];
        if (quote(parts).length <= maxLength) pairs.push(make(parts, "stat", left.line, left.hits));
      }
    }
  }

  const ranked = [...stats, ...pairs].filter((candidate) => candidate.hits.includes(self)).sort(compare);
  const nameText = namePhrase(base.n, maxLength);
  const name = nameText ? make([nameText], "name", -1) : undefined;
  // Names may not be searched at all, so a name only leads when it alone finds the passive and no
  // stat text does, or when there are no stats (jewel sockets).
  const nameLeads = name && (!ranked[0] || (name.matches === 1 && ranked[0].matches > 1));
  const best = nameLeads ? name : ranked[0];
  if (!best) return undefined;

  const fallback = nameLeads ? ranked[0] : undefined;
  const result: PassiveSearch = { text: best.text, matches: best.matches, basis: best.basis };

  if (fallback) result.fallback = { text: fallback.text, matches: fallback.matches, basis: fallback.basis };
  if (best.matches > 1) {
    const others = best.hits.filter((index) => index !== self).map((index) => haystack.nodes[index]);
    const near = landmark(target, others, haystack, spec);
    if (near) result.near = near;
  }

  return result;
}

// ── The next passive ──

export type NextPassiveKind = "small" | "notable" | "keystone" | "socket" | "attribute" | "ascendancy";

export interface NextPassive {
  step: PlanStep;
  /** Steps of its track in total. */
  total: number;
  /** The loadout that first allocates it. */
  spec: PobTreeSpec;
  name: string;
  stats: string[];
  kind: NextPassiveKind;
  /** The next keystone or notable of the track and how many points it takes, this one included. */
  target?: { nodeId: number; name: string; points: number };
  search?: PassiveSearch;
}

/** Notables and keystones are what a player aims for; small passives lead there. */
function isTarget(nodeId: number) {
  const kind = TREE_NODES.get(nodeId)?.kind;
  return kind === "notable" || kind === "keystone";
}

/** The step to show: the main tree first, then weapon sets and ascendancy once it is done. */
export function primaryNextStep(plan: PassivePlan, progress: PlanProgress = {}): PlanStep | undefined {
  return nextSteps(plan, progress, 1)[0];
}

/** Everything the card of the next passive shows. Undefined when the build has no step left. */
export function describeNextPassive(
  pob: PobData,
  progress: PlanProgress = {},
  options: SearchOptions & { plan?: PassivePlan } = {},
): NextPassive | undefined {
  const plan = options.plan ?? buildPassivePlan(pob);
  const step = primaryNextStep(plan, progress);
  if (!step) return undefined;

  const steps = plan.tracks.find(({ id }) => id === step.track)!.steps;
  const spec = pob.treeSpecs.find(({ id }) => id === step.specId) ?? pob.treeSpecs.at(-1)!;
  const shown = describePassive(step.nodeId, spec) ?? { name: String(step.nodeId), stats: [] };
  const node = TREE_NODES.get(step.nodeId);
  const kind: NextPassiveKind = node?.ascendancy ? "ascendancy" : ((node?.kind ?? "small") as NextPassiveKind);
  const index = steps.indexOf(step);
  const goal = steps.slice(index).find(({ nodeId }) => isTarget(nodeId));
  const goalSpec = goal && (pob.treeSpecs.find(({ id }) => id === goal.specId) ?? spec);
  const goalName = goal && describePassive(goal.nodeId, goalSpec!)?.name;
  const search = buildPassiveSearch(step.nodeId, spec, options);

  return {
    step,
    total: steps.length,
    spec,
    name: shown.name,
    stats: shown.stats,
    kind,
    ...(goal && goalName && { target: { nodeId: goal.nodeId, name: goalName, points: goal.step - step.step + 1 } }),
    ...(search && { search }),
  };
}
