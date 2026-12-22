/**
 * Geometry of the bundled PoE2 passive tree and what a loadout allocates on it. No React, no
 * drawing: `components/poe2/PassiveTree.tsx` paints this. PoE1 trees (Challenge Mode) keep using
 * `PassiveTreeCanvas.tsx` and the `tree-*` services. PoB2 exports list node ids, so there is no
 * tree link to decode here.
 *
 * The rules for arcs and for hidden nodes follow PoB2's PassiveTree.lua and PassiveTreeView.lua.
 */

import type { PobTreeSocket, PobTreeSpec } from "@/domain/models";
import treeData from "@/data/poe2/tree.json";

type NodeKind = "small" | "notable" | "keystone" | "socket" | "attribute" | "classStart" | "ascStart" | "image";
export type Attribute = "str" | "dex" | "int";

interface RawNode {
  g: number;
  o: number;
  oi: number;
  c: number[];
  /** How each connection is drawn, see scripts/convert-pob2-tree.mjs. */
  co?: Array<number | null>;
  k: NodeKind;
  a?: string;
  sw?: string[];
  vr?: { n: number; e?: number };
  unlock?: { n: number[] };
}

export interface TreeNode {
  id: number;
  x: number;
  y: number;
  kind: Exclude<NodeKind, "image">;
  /** Size in tree units; hit testing uses it too. */
  radius: number;
  ascendancy?: string;
  /** Nodes that must be allocated before the game shows this one. */
  unlockedBy?: number[];
  /** Only there while a multiple-choice passive has this option (none: while nothing is chosen). */
  option?: { node: number; effect?: number };
}

/** Clockwise from `start` to `end`, never more than half a circle. */
export interface TreeArc {
  x: number;
  y: number;
  radius: number;
  start: number;
  end: number;
}

export interface TreeEdge {
  from: TreeNode;
  to: TreeNode;
  /** Straight line when missing. */
  arc?: TreeArc;
}

export type Bounds = [minX: number, minY: number, maxX: number, maxY: number];

const { groups, nodes, orbitRadii, skillsPerOrbit } = treeData as unknown as {
  groups: Record<string, [number, number]>;
  nodes: Record<string, RawNode>;
  orbitRadii: number[];
  skillsPerOrbit: number[];
};

const RADIUS: Record<TreeNode["kind"], number> = {
  small: 34,
  attribute: 40,
  notable: 56,
  keystone: 84,
  socket: 56,
  classStart: 90,
  ascStart: 40,
};

function placeNode(id: number, raw: RawNode, kind: TreeNode["kind"]): TreeNode {
  const [x, y] = groups[raw.g];
  const angle = (2 * Math.PI * raw.oi) / skillsPerOrbit[raw.o];

  return {
    id,
    x: x + Math.sin(angle) * orbitRadii[raw.o],
    y: y - Math.cos(angle) * orbitRadii[raw.o],
    kind,
    radius: RADIUS[kind],
    ascendancy: raw.a,
    unlockedBy: raw.unlock?.n,
    option: raw.vr && { node: raw.vr.n, effect: raw.vr.e },
  };
}

function arcBetween(x: number, y: number, radius: number, from: TreeNode, to: TreeNode): TreeArc {
  const first = Math.atan2(from.y - y, from.x - x);
  const second = Math.atan2(to.y - y, to.x - x);
  const sweep = (second - first + 2 * Math.PI) % (2 * Math.PI);

  return sweep <= Math.PI + 1e-9 ? { x, y, radius, start: first, end: second } : { x, y, radius, start: second, end: first };
}

function connect(from: TreeNode, to: TreeNode, orbit: number | null): TreeEdge {
  const [source, target] = [nodes[from.id], nodes[to.id]];

  if (orbit === 0 && source.g === target.g && source.o === target.o && source.o > 0) {
    // For exactly half a circle the order decides which half it is; PoB2 starts at the higher index.
    const ends: [TreeNode, TreeNode] = source.oi > target.oi ? [from, to] : [to, from];
    return { from, to, arc: arcBetween(...groups[source.g], orbitRadii[source.o], ...ends) };
  }

  if (orbit) {
    const radius = orbitRadii[Math.abs(orbit)];
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const distance = Math.hypot(dx, dy);

    if (distance > 0 && distance < radius * 2) {
      const offset = (Math.sqrt(radius * radius - (distance * distance) / 4) * Math.sign(orbit)) / distance;
      return {
        from,
        to,
        arc: arcBetween(from.x + dx / 2 + offset * dy, from.y + dy / 2 - offset * dx, radius, from, to),
      };
    }
  }

  return { from, to };
}

/** Every node that can be drawn. "image" nodes only carry GGG's artwork and are left out. */
export const TREE_NODES: ReadonlyMap<number, TreeNode> = new Map(
  Object.entries(nodes).flatMap(([key, raw]) =>
    raw.k === "image" ? [] : [[Number(key), placeNode(Number(key), raw, raw.k)] as const],
  ),
);

/** Ascendancies lie apart from the tree, so lines that would bridge the gap are left out. */
export const TREE_EDGES: readonly TreeEdge[] = [...TREE_NODES.values()].flatMap((from) =>
  nodes[from.id].c.flatMap((id, index) => {
    const to = TREE_NODES.get(id);
    return to && to !== from && to.ascendancy === from.ascendancy
      ? [connect(from, to, nodes[from.id].co ? nodes[from.id].co![index] : 0)]
      : [];
  }),
);

export function boundsOf(list: Iterable<TreeNode>): Bounds | undefined {
  const bounds: Bounds = [Infinity, Infinity, -Infinity, -Infinity];

  for (const { x, y } of list) {
    bounds[0] = Math.min(bounds[0], x);
    bounds[1] = Math.min(bounds[1], y);
    bounds[2] = Math.max(bounds[2], x);
    bounds[3] = Math.max(bounds[3], y);
  }

  return bounds[0] <= bounds[2] ? bounds : undefined;
}

export const TREE_BOUNDS = boundsOf(TREE_NODES.values())!;

/** Name and place of every ascendancy; a switched one (Abyssal Lich) shares the nodes of its base. */
export const ASCENDANCY_AREAS: ReadonlyArray<{ names: string[]; bounds: Bounds }> = (() => {
  const members = new Map<string, TreeNode[]>();

  for (const node of TREE_NODES.values()) {
    if (node.ascendancy) members.set(node.ascendancy, [...(members.get(node.ascendancy) ?? []), node]);
  }

  return [...members].map(([name, list]) => ({
    names: [...new Set([name, ...list.flatMap((node) => nodes[node.id].sw ?? [])])],
    bounds: boundsOf(list)!,
  }));
})();

export interface AllocatedTree {
  /** Allocated node → weapon set it is bound to, 0 when it always counts. */
  allocated: Map<number, number>;
  /** Weapon sets with passives of their own, ascending. */
  weaponSets: number[];
  /** What the "+5 to any attribute" passives are set to. */
  attributes: Map<number, Attribute>;
  jewels: Map<number, PobTreeSocket>;
  /** Nodes the game would show for this build. */
  visible: TreeNode[];
  edges: TreeEdge[];
}

/** Places a loadout on the tree. Ids the bundled tree does not know are skipped; `describePassives` counts them. */
export function allocateTree(spec: PobTreeSpec): AllocatedTree {
  const allocated = new Map<number, number>();
  const attributes = new Map<number, Attribute>();

  for (const id of spec.nodes ?? []) {
    if (TREE_NODES.has(id)) allocated.set(id, 0);
  }

  for (const [set, ids] of Object.entries(spec.weaponSetNodes ?? {})) {
    for (const id of ids) {
      if (TREE_NODES.has(id)) allocated.set(id, Number(set));
    }
  }

  for (const attribute of ["str", "dex", "int"] as const) {
    for (const id of spec.attributeNodes?.[attribute] ?? []) attributes.set(id, attribute);
  }

  const isVisible = ({ id, unlockedBy, option }: TreeNode) =>
    allocated.has(id) ||
    ((unlockedBy ?? []).every((key) => allocated.has(key)) &&
      (!option || spec.variantNodes?.[option.node] === option.effect));
  const visible = [...TREE_NODES.values()].filter(isVisible);
  const shown = new Set(visible);

  return {
    allocated,
    weaponSets: [...new Set(allocated.values())].filter(Boolean).sort((left, right) => left - right),
    attributes,
    jewels: new Map(spec.sockets?.map((socket) => [socket.nodeId, socket])),
    visible,
    edges: TREE_EDGES.filter(({ from, to }) => shown.has(from) && shown.has(to)),
  };
}

/** Weapon set a connection belongs to, 0 when it always counts, undefined when it is not taken. */
export function edgeWeaponSet({ from, to }: TreeEdge, allocated: Map<number, number>) {
  const [first, second] = [allocated.get(from.id), allocated.get(to.id)];

  if (first === undefined || second === undefined) return undefined;
  // Passives of different sets are never active together.
  return first && second && first !== second ? undefined : first || second;
}

/** The node under a point, with some tolerance so that small nodes can be hit when zoomed out. */
export function nodeAt(list: readonly TreeNode[], x: number, y: number, tolerance: number) {
  let hit: TreeNode | undefined;
  let best = Infinity;

  for (const node of list) {
    const distance = Math.hypot(node.x - x, node.y - y);
    if (distance <= Math.max(node.radius, tolerance) && distance < best) {
      hit = node;
      best = distance;
    }
  }

  return hit;
}
