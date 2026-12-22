import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent, RefObject } from "react";
import type { PobData, PobTreeSpec } from "@/domain/models";
import { POE2_CLASSES } from "@/domain/poe2-classes";
import type { PassivePlan, PlanProgress, PlanStep } from "@/services/passive-plan";
import {
  FOCUS_SCALE,
  focusOn,
  isOnMap,
  markMotion,
  markTree,
  type NextOnMap,
  type PassiveMark,
  pulseAt,
  type TreeMarks,
} from "@/services/passive-marks";
import { sanitizePobInlineText } from "@/services/pob-display";
import { describePassive, weaponSetName } from "@/services/pob2-view";
import {
  allocateTree,
  ASCENDANCY_AREAS,
  type AllocatedTree,
  type Bounds,
  boundsOf,
  edgeWeaponSet,
  nodeAt,
  TREE_BOUNDS,
  TREE_NODES,
  type TreeEdge,
  type TreeNode,
} from "@/services/pob2-tree";
import { useI18n } from "@/i18n";

/**
 * The passive tree of a loadout. Nodes are plain shapes, because GGG's artwork is not shipped:
 * circle = small passive, hexagon = notable, diamond = keystone, square = jewel socket.
 */

/** Tree point in the middle of the canvas, and CSS pixels per tree unit. */
interface View {
  x: number;
  y: number;
  scale: number;
}

interface Size {
  width: number;
  height: number;
}

const MAX_SCALE = 0.5;
/** Zoom of the overlay's small section around the next passive. */
const MINI_SCALE = 0.16;
/** From here on the steps of the allocation order have room next to their passives. */
const STEP_SCALE = 0.06;
/** CSS pixels around a fitted area; leaves room for the name above an ascendancy. */
const MARGIN = 45;
/** Weapon sets differ in the line too, not only in colour. In line widths, by weapon set. */
const DASHES: number[][] = [[], [4, 2], [1, 1.6], [4, 1.6, 1, 1.6]];
const SET_COLOURS = ["--route", "--set-1", "--set-2", "--set-3"];
/** Allocated nodes never get smaller than this (CSS pixels), so the path stays readable from afar. */
const MIN_RADIUS: Record<TreeNode["kind"], number> = {
  small: 2.2,
  attribute: 2.6,
  notable: 4.5,
  keystone: 7,
  socket: 4.5,
  classStart: 6,
  ascStart: 3,
};

function fit([minX, minY, maxX, maxY]: Bounds, { width, height }: Size): View {
  return {
    x: (minX + maxX) / 2,
    y: (minY + maxY) / 2,
    scale: Math.min(
      MAX_SCALE,
      Math.max(1, width - 2 * MARGIN) / (maxX - minX || 1),
      Math.max(1, height - 2 * MARGIN) / (maxY - minY || 1),
    ),
  };
}

function addEdge(path: Path2D, { from, to, arc }: TreeEdge) {
  if (arc) {
    path.moveTo(arc.x + Math.cos(arc.start) * arc.radius, arc.y + Math.sin(arc.start) * arc.radius);
    path.arc(arc.x, arc.y, arc.radius, arc.start, arc.end);
  } else {
    path.moveTo(from.x, from.y);
    path.lineTo(to.x, to.y);
  }
}

function addNode(path: Path2D, { x, y, kind }: TreeNode, radius: number) {
  if (kind === "socket") {
    path.rect(x - radius * 0.8, y - radius * 0.8, radius * 1.6, radius * 1.6);
    return;
  }

  const corners = { notable: 6, keystone: 4 }[kind as string];

  if (!corners) {
    path.moveTo(x + radius, y);
    path.arc(x, y, radius, 0, 2 * Math.PI);
    return;
  }

  for (let corner = 0; corner < corners; corner += 1) {
    const angle = (2 * Math.PI * corner) / corners - Math.PI / 2;
    path[corner === 0 ? "moveTo" : "lineTo"](x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
  }
  path.closePath();
}

const isOwnAscendancy = (ascendancy: string | undefined, spec: PobTreeSpec) =>
  ASCENDANCY_AREAS.some(({ names }) => names[0] === ascendancy && names.includes(spec.ascendancy ?? ""));

/** Everything that does not depend on the zoom, collected once per loadout. */
function buildPaths(tree: AllocatedTree, spec: PobTreeSpec) {
  const open = { edges: new Path2D(), nodes: new Path2D() };
  /** Ascendancies the character does not have. */
  const foreign = { edges: new Path2D(), nodes: new Path2D() };
  const taken = new Map<number, Path2D>();
  const layerOf = ({ ascendancy }: TreeNode) => (ascendancy && !isOwnAscendancy(ascendancy, spec) ? foreign : open);

  for (const edge of tree.edges) {
    const set = edgeWeaponSet(edge, tree.allocated);

    if (set === undefined) {
      addEdge(layerOf(edge.from).edges, edge);
    } else {
      if (!taken.has(set)) taken.set(set, new Path2D());
      addEdge(taken.get(set)!, edge);
    }
  }

  for (const node of tree.visible) {
    if (!tree.allocated.has(node.id)) addNode(layerOf(node).nodes, node, node.radius);
  }

  return { open, foreign, taken };
}

interface Scene {
  spec: PobTreeSpec;
  tree: AllocatedTree;
  paths: ReturnType<typeof buildPaths>;
  hovered?: TreeNode;
  /** Initials of the attributes in the language of the app. */
  initials: Record<"str" | "dex" | "int", string>;
  /** The next passives: the loadout may have them, the character not yet, so they are drawn open. */
  todo: TreeMarks["marks"];
}

/** Clears the canvas and puts the tree point `view` in its middle. */
function setUp(canvas: HTMLCanvasElement, { width, height }: Size, view: View) {
  const context = canvas.getContext("2d");
  if (!context) return undefined;

  const style = getComputedStyle(canvas);
  const ratio = window.devicePixelRatio || 1;
  const { scale } = view;

  const [pixelWidth, pixelHeight] = [Math.round(width * ratio), Math.round(height * ratio)];

  // Resizing clears the canvas too, but costs a new buffer: the pulse paints on every frame.
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  } else {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, pixelWidth, pixelHeight);
    context.globalAlpha = 1;
    context.setLineDash([]);
  }
  context.setTransform(
    ratio * scale,
    0,
    0,
    ratio * scale,
    ratio * (width / 2 - view.x * scale),
    ratio * (height / 2 - view.y * scale),
  );

  return {
    context,
    colour: (token: string) => style.getPropertyValue(token).trim(),
    /** Length in tree units that covers this many CSS pixels. */
    px: (pixels: number) => pixels / scale,
  };
}

const isTodo = (mark?: PassiveMark) => mark === "next" || mark === "upcoming";

function paint(canvas: HTMLCanvasElement, size: Size, view: View, scene: Scene) {
  const drawing = setUp(canvas, size, view);
  if (!drawing) return;

  const { context, colour, px } = drawing;
  const { spec, tree, paths, hovered, initials, todo } = scene;
  const setColour = (set: number) => colour(SET_COLOURS[set] ?? SET_COLOURS[0]);
  const { scale } = view;

  for (const [layer, alpha] of [[paths.foreign, 0.4], [paths.open, 1]] as const) {
    context.globalAlpha = alpha;
    context.lineWidth = Math.max(9, px(0.6));
    context.strokeStyle = colour("--tree-line");
    context.stroke(layer.edges);
    context.fillStyle = colour("--raised");
    context.fill(layer.nodes);
    context.strokeStyle = colour("--tree-node");
    context.stroke(layer.nodes);
  }

  for (const [set, path] of paths.taken) {
    context.lineWidth = Math.max(18, px(2));
    context.setLineDash((DASHES[set] ?? []).map((length) => length * context.lineWidth));
    context.strokeStyle = setColour(set);
    context.stroke(path);
  }
  context.setLineDash([]);

  context.textAlign = "center";
  context.textBaseline = "middle";

  for (const [id, set] of tree.allocated) {
    const node = TREE_NODES.get(id)!;
    const radius = Math.max(node.radius, px(MIN_RADIUS[node.kind]));
    const attribute = tree.attributes.get(id);
    const jewel = tree.jewels.get(id);
    const path = new Path2D();

    addNode(path, node, radius);
    context.fillStyle = setColour(set);
    context.strokeStyle = colour("--ground");
    context.lineWidth = Math.max(8, px(1));

    if (attribute || node.kind === "socket" || jewel) {
      // The inside shows the choice, the rim keeps the colour of the weapon set.
      context.strokeStyle = setColour(set);
      context.lineWidth = Math.max(12, px(1));
      context.fillStyle = colour(
        attribute
          ? `--attr-${attribute}`
          : jewel
            ? `--rarity-${(jewel.jewelRarity ?? "normal").toLowerCase()}`
            : "--ground",
      );
      // Unknown rarities ("RELIC") leave the colour empty, which keeps the one set before.
    }

    const open = isTodo(todo.get(id));
    if (open) {
      // Still to take: empty inside, the rim keeps the weapon set.
      context.fillStyle = colour("--ground");
      context.strokeStyle = setColour(set);
      context.lineWidth = Math.max(12, px(1.5));
    }

    context.fill(path);
    context.stroke(path);

    if (attribute && radius * scale >= 7) {
      context.fillStyle = colour(open ? `--attr-${attribute}` : "--ground");
      context.font = `600 ${radius * 1.2}px ${colour("--font-ui")}`;
      context.fillText(initials[attribute], node.x, node.y + radius * 0.08);
    }

    const step = spec.allocationSteps?.[id];
    if (step && scale >= STEP_SCALE) {
      context.font = `600 ${px(11)}px ${colour("--font-ui")}`;
      context.lineWidth = px(3);
      context.lineJoin = "round";
      context.strokeStyle = colour("--ground");
      context.strokeText(String(step), node.x, node.y - radius - px(8));
      context.fillStyle = colour("--bone-0");
      context.fillText(String(step), node.x, node.y - radius - px(8));
    }
  }

  if (hovered) {
    const path = new Path2D();
    addNode(path, hovered, Math.max(hovered.radius, px(MIN_RADIUS[hovered.kind])) + px(3));
    context.strokeStyle = colour("--bone-0");
    context.lineWidth = px(1.5);
    context.stroke(path);
  }

  const label = (text: string, x: number, y: number, own: boolean) => {
    context.font = `600 ${px(own ? 14 : 12)}px ${colour("--font-name")}`;
    context.lineWidth = px(4);
    context.lineJoin = "round";
    context.strokeStyle = colour("--ground");
    context.strokeText(text, x, y);
    context.fillStyle = colour(own ? "--bone-0" : "--bone-2");
    context.fillText(text, x, y);
  };

  for (const { names, bounds } of ASCENDANCY_AREAS) {
    const own = names.includes(spec.ascendancy ?? "");
    if (own || scale > 0.03) {
      label(own ? spec.ascendancy! : names[0], (bounds[0] + bounds[2]) / 2, bounds[1] - 100 - px(12), own);
    }
  }

  const start = TREE_NODES.get(POE2_CLASSES.find(({ name }) => name === spec.className)?.startNode ?? 0);
  // On the side of the middle, where no path starts.
  if (start) label(spec.className!, start.x, start.y - Math.sign(start.y) * (start.radius + px(14)), true);
}

type Motion = ReturnType<typeof markMotion>;

/** The rings of the next passive and the ones after it, on a canvas of their own above the tree. */
function paintMarks(canvas: HTMLCanvasElement, size: Size, view: View, marks: TreeMarks, motion: Motion, time: number) {
  const drawing = setUp(canvas, size, view);
  if (!drawing) return;

  const { context, colour, px } = drawing;
  const ring = (node: TreeNode, radius: number, width: number, token: string, alpha: number, dash: number[] = []) => {
    context.beginPath();
    context.arc(node.x, node.y, radius, 0, 2 * Math.PI);
    context.globalAlpha = alpha;
    context.lineWidth = width;
    context.setLineDash(dash);
    context.strokeStyle = colour(token);
    context.stroke();
  };
  const order: PassiveMark[] = ["new", "upcoming", "next"];

  for (const kind of order) {
    for (const [id, mark] of marks.marks) {
      const node = TREE_NODES.get(id);
      if (mark !== kind || !node) continue;

      const radius = Math.max(node.radius, px(MIN_RADIUS[node.kind]));

      if (mark === "new") ring(node, radius + px(3.5), px(1.5), "--bone-1", 0.7);
      else if (mark === "upcoming") ring(node, radius + px(4), px(2), "--ember", 0.8, [px(4), px(3)]);
      else {
        ring(node, radius + px(5), px(3), "--ember", 1);
        if (motion === "pulse") {
          const pulse = pulseAt(time);
          ring(node, (radius + px(5)) * pulse.scale + px(2) * pulse.phase, px(2.5), "--ember", pulse.alpha);
        } else {
          // Without motion a second, wider ring keeps it easy to find.
          ring(node, radius + px(10), px(1.5), "--ember", 0.65);
        }
      }
    }
  }

  context.globalAlpha = 1;
  context.setLineDash([]);
}

/** Whether the system asks for less motion; follows changes while the app runs. */
function useReducedMotion() {
  const query = () =>
    typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : undefined;
  const [reduced, setReduced] = useState(() => query()?.matches ?? false);

  useEffect(() => {
    const list = query();
    if (!list) return;
    const update = () => setReduced(list.matches);
    update();
    list.addEventListener("change", update);
    return () => list.removeEventListener("change", update);
  }, []);

  return reduced;
}

/** Whether an element can be seen at all: on screen and in a window that is not hidden. */
function useSeen(ref: RefObject<HTMLElement | null>) {
  const [onScreen, setOnScreen] = useState(true);
  const [pageShown, setPageShown] = useState(() => document.visibilityState !== "hidden");

  useEffect(() => {
    const update = () => setPageShown(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver !== "function" || !ref.current) return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [ref]);

  return onScreen && pageShown;
}

/** What the map needs to mark the next passive: the build's plan and how far the player is. */
export interface NextPassiveInput {
  pob: PobData;
  plan: PassivePlan;
  progress?: PlanProgress;
  /** How many steps per track to mark, 1 to 5. */
  count: number;
  /** Pulse the next passive; off, a still ring marks it. */
  pulse: boolean;
  /** Shows the "Pulse" switch when given. */
  onPulseChange?: (pulse: boolean) => void;
}

interface PassiveTreeProps {
  spec: PobTreeSpec;
  previous?: PobTreeSpec;
  next?: NextPassiveInput;
  /** Overlay: a small, fixed section around the next passive. It cannot be moved; the tooltip stays. */
  compact?: boolean;
}

export function PassiveTree({ spec, previous, next, compact = false }: PassiveTreeProps) {
  const { t } = useI18n();
  const mapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const marksRef = useRef<HTMLCanvasElement>(null);
  const dragRef = useRef<{ x: number; y: number } | null>(null);
  const [size, setSize] = useState<Size>({ width: 0, height: 0 });
  /** Unset as long as the user has not moved the map: it then follows the loadout. */
  const [moved, setMoved] = useState<View>();
  const [hover, setHover] = useState<{ node: TreeNode; x: number; y: number }>();
  const reducedMotion = useReducedMotion();
  const seen = useSeen(mapRef);

  const tree = useMemo(() => allocateTree(spec), [spec]);
  const paths = useMemo(() => buildPaths(tree, spec), [tree, spec]);
  const { pob, plan, progress, count } = next ?? {};
  const marks = useMemo(
    () => markTree(spec, tree, previous, pob && plan ? { pob, plan, progress, count: count ?? 1 } : undefined),
    [pob, plan, progress, count, spec, tree, previous],
  );
  const motion = markMotion(next?.pulse ?? true, reducedMotion);
  const target = marks.next[0];

  const buildBounds = useMemo(
    () => boundsOf([...tree.allocated.keys()].map((id) => TREE_NODES.get(id)!)) ?? TREE_BOUNDS,
    [tree],
  );
  const minScale = fit(TREE_BOUNDS, size).scale;
  const focus = (step: NextOnMap, scale: number) => {
    const view = focusOn(step.step.nodeId, scale)!;
    return { ...view, scale: Math.min(MAX_SCALE, Math.max(minScale, view.scale)) };
  };
  const view = compact
    ? target
      ? focus(target, MINI_SCALE)
      : fit(buildBounds, size)
    : (moved ?? fit(buildBounds, size));

  useEffect(() => {
    const map = mapRef.current!;
    const observer = new ResizeObserver(() => setSize({ width: map.clientWidth, height: map.clientHeight }));
    observer.observe(map);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!size.width || !size.height) return;
    const initials = { str: t("attribute.str")[0], dex: t("attribute.dex")[0], int: t("attribute.int")[0] };
    paint(canvasRef.current!, size, view, { spec, tree, paths, hovered: hover?.node, initials, todo: marks.marks });
    paintMarks(marksRef.current!, size, view, marks, motion, performance.now());
  });

  // The pulse only runs while it can be seen: a next passive on the map, the map on screen.
  const pulsing =
    motion === "pulse" &&
    seen &&
    marks.next.some(({ step }) => isOnMap(step.nodeId, view, size, 40));
  const latest = useRef({ size, view, marks });
  latest.current = { size, view, marks };

  // A layout effect, because its cleanup runs before the canvas is gone; a passive one can leave a frame behind.
  useLayoutEffect(() => {
    if (!pulsing) return;
    let frame = requestAnimationFrame(function draw(time) {
      const { size: now, view: at, marks: current } = latest.current;
      paintMarks(marksRef.current!, now, at, current, "pulse", time);
      frame = requestAnimationFrame(draw);
    });
    return () => cancelAnimationFrame(frame);
  }, [pulsing]);

  /** Several events can arrive before the next render, so each builds on the one before. */
  const change = (next: (view: View) => View) => {
    if (compact) return;
    setMoved((current) => next(current ?? fit(buildBounds, size)));
    setHover(undefined);
  };

  /** Keeps the tree point under (x, y), measured from the middle of the canvas, where it is. */
  const zoom = (factor: number, x = 0, y = 0) =>
    change((from) => {
      const scale = Math.min(MAX_SCALE, Math.max(minScale, from.scale * factor));
      return { x: from.x + x / from.scale - x / scale, y: from.y + y / from.scale - y / scale, scale };
    });

  /** Moves the map by CSS pixels, but never out of sight. */
  const pan = (dx: number, dy: number) =>
    change(({ x, y, scale }) => {
      const [minX, minY, maxX, maxY] = TREE_BOUNDS;
      return {
        x: Math.min(maxX, Math.max(minX, x - dx / scale)),
        y: Math.min(maxY, Math.max(minY, y - dy / scale)),
        scale,
      };
    });

  // React attaches wheel listeners as passive, and those cannot keep the page from scrolling.
  const wheelRef = useRef<(event: WheelEvent) => void>(undefined);
  wheelRef.current = (event) => {
    // Fully zoomed out, the wheel scrolls the page on to the list below. The small section never zooms.
    if (compact || (event.deltaY > 0 && view.scale <= minScale * 1.001)) return;
    event.preventDefault();
    const box = canvasRef.current!.getBoundingClientRect();
    const pixels = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? event.deltaY * 33 : event.deltaY;
    zoom(Math.exp(-pixels * 0.002), event.clientX - box.left - box.width / 2, event.clientY - box.top - box.height / 2);
  };
  useEffect(() => {
    const canvas = canvasRef.current!;
    const listener = (event: WheelEvent) => wheelRef.current?.(event);
    canvas.addEventListener("wheel", listener, { passive: false });
    return () => canvas.removeEventListener("wheel", listener);
  }, []);

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (dragRef.current) {
      pan(event.clientX - dragRef.current.x, event.clientY - dragRef.current.y);
      dragRef.current = { x: event.clientX, y: event.clientY };
      return;
    }

    const box = event.currentTarget.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left, event.clientY - box.top];
    const node = nodeAt(
      tree.visible,
      view.x + (x - size.width / 2) / view.scale,
      view.y + (y - size.height / 2) / view.scale,
      8 / view.scale,
    );
    if (node?.id !== hover?.node.id) setHover(node && { node, x, y });
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const actions: Record<string, () => void> = {
      ArrowLeft: () => pan(60, 0),
      ArrowRight: () => pan(-60, 0),
      ArrowUp: () => pan(0, 60),
      ArrowDown: () => pan(0, -60),
      "+": () => zoom(1.4),
      "-": () => zoom(1 / 1.4),
      "0": () => setMoved(undefined),
    };
    const action = actions[event.key];

    if (action && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      action();
    }
  };

  const hasUpcoming = [...marks.marks.values()].includes("upcoming");
  const hasNew = [...marks.marks.values()].includes("new");
  const showLegend = tree.weaponSets.length > 0 || marks.next.length > 0 || hasUpcoming || hasNew;

  const canvases = (
    // Hidden, not removed, when the small section has nothing to show: the effects keep their canvases.
    <div className="eb-tree-map" hidden={compact && !target} ref={mapRef}>
      <canvas
        aria-label={compact ? t("tree.miniLabel") : t("tree.label")}
        onKeyDown={compact ? undefined : onKeyDown}
        onPointerDown={(event) => {
          if (compact || event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          dragRef.current = { x: event.clientX, y: event.clientY };
          setHover(undefined);
        }}
        onLostPointerCapture={() => (dragRef.current = null)}
        onPointerLeave={() => setHover(undefined)}
        onPointerMove={onPointerMove}
        ref={canvasRef}
        role={compact ? "img" : "application"}
        tabIndex={compact ? undefined : 0}
      />
      <canvas aria-hidden="true" className="eb-tree-marks" ref={marksRef} />
      {hover && (
        <NodeTip
          hover={hover}
          planned={marks.steps.get(hover.node.id)}
          mark={marks.marks.get(hover.node.id)}
          previous={previous}
          size={size}
          spec={spec}
          tree={tree}
        />
      )}
    </div>
  );

  const laterHints = marks.later.map(({ step, title }) => (
    <p className="eb-hint" key={step.track}>
      {t("tree.nextLater", { track: trackName(step, t), title: sanitizePobInlineText(title) })}
    </p>
  ));

  if (compact) {
    return (
      <div className="eb-tree eb-tree--mini">
        {target && (
          <p className="eb-meta">
            <strong className="eb-name">{describePassive(target.step.nodeId, spec)?.name}</strong>{" "}
            {trackName(target.step, t)} · {t("tree.planStep", { step: target.step.step, total: target.total })}
          </p>
        )}
        {laterHints}
        {marks.done && <p className="eb-meta">{t("tree.planDone")}</p>}
        {canvases}
      </div>
    );
  }

  return (
    <div className="eb-tree">
      <div className="eb-tree-bar">
        <button className="eb-button" onClick={() => setMoved(undefined)} type="button">
          {t("tree.build")}
        </button>
        <button className="eb-button" onClick={() => setMoved(fit(TREE_BOUNDS, size))} type="button">
          {t("tree.all")}
        </button>
        <button aria-label={t("tree.zoomOut")} className="eb-button" onClick={() => zoom(1 / 1.6)} type="button">
          −
        </button>
        <button aria-label={t("tree.zoomIn")} className="eb-button" onClick={() => zoom(1.6)} type="button">
          +
        </button>
        {target && (
          <button
            className="eb-button"
            onClick={() => setMoved(focus(target, Math.max(view.scale, FOCUS_SCALE)))}
            type="button"
          >
            {t("tree.toNext")}
          </button>
        )}
        {next?.onPulseChange && marks.next.length > 0 && (
          <label className="eb-tree-switch">
            <input
              checked={next.pulse}
              onChange={(event) => next.onPulseChange!(event.target.checked)}
              type="checkbox"
            />
            {t("tree.pulse")}
          </label>
        )}
        {showLegend && (
          <ul className="eb-tree-legend">
            {tree.weaponSets.length > 0 &&
              [0, ...tree.weaponSets].map((set) => (
                <li key={set}>
                  <svg aria-hidden="true" viewBox="0 0 30 4">
                    <line
                      stroke={`var(${SET_COLOURS[set] ?? SET_COLOURS[0]})`}
                      strokeDasharray={DASHES[set]?.map((length) => length * 3).join(" ")}
                      strokeWidth="3"
                      x2="30"
                      y1="2"
                      y2="2"
                    />
                  </svg>
                  {set ? t("weaponSet.only", { set: weaponSetName(set) }) : t("tree.always")}
                </li>
              ))}
            {marks.next.length > 0 && (
              <li>
                <MarkIcon mark="next" />
                {t("tree.markNext")}
              </li>
            )}
            {hasUpcoming && (
              <li>
                <MarkIcon mark="upcoming" />
                {t("tree.markUpcoming")}
              </li>
            )}
            {hasNew && (
              <li>
                <MarkIcon mark="new" />
                {t("tree.markNew")}
              </li>
            )}
          </ul>
        )}
      </div>
      {laterHints}
      {canvases}
    </div>
  );
}

/** Name of a plan's track as the player knows it. */
export function trackName({ track, weaponSet }: PlanStep, t: ReturnType<typeof useI18n>["t"]) {
  if (track === "asc") return t("passives.ascendancy");
  return weaponSet ? t("weaponSet.only", { set: weaponSetName(weaponSet) }) : t("tree.trackMain");
}

function MarkIcon({ mark }: { mark: PassiveMark }) {
  return (
    <svg aria-hidden="true" className="eb-tree-mark-icon" viewBox="0 0 16 16">
      {mark === "next" && <circle cx="8" cy="8" fill="none" r="5.5" stroke="var(--ember)" strokeWidth="2.2" />}
      {mark === "upcoming" && (
        <circle cx="8" cy="8" fill="none" r="5.5" stroke="var(--ember)" strokeDasharray="3 2" strokeOpacity="0.8" strokeWidth="1.6" />
      )}
      {mark === "new" && <circle cx="8" cy="8" fill="none" r="5.5" stroke="var(--bone-1)" strokeOpacity="0.7" strokeWidth="1.2" />}
    </svg>
  );
}

interface NodeTipProps {
  hover: { node: TreeNode; x: number; y: number };
  size: Size;
  spec: PobTreeSpec;
  previous?: PobTreeSpec;
  tree: AllocatedTree;
  mark?: PassiveMark;
  /** Its step in the plan, when it is the next passive or one after it. */
  planned?: NextOnMap;
}

function NodeTip({ hover: { node, x, y }, size, spec, previous, tree, mark, planned }: NodeTipProps) {
  const { t } = useI18n();
  const set = tree.allocated.get(node.id);
  const jewel = tree.jewels.get(node.id);
  const isStart = node.kind === "classStart" || node.kind === "ascStart";
  const passive = describePassive(node.id, spec);
  // Class start nodes have no name of their own in the data, and two classes share each.
  const name =
    node.kind === "classStart"
      ? POE2_CLASSES.filter(({ startNode }) => startNode === node.id).map((entry) => entry.name).join(" / ")
      : passive?.name;

  return (
    <div
      className="eb-tree-tip"
      role="tooltip"
      style={{
        [x < size.width / 2 ? "left" : "right"]: (x < size.width / 2 ? x : size.width - x) + 14,
        [y < size.height / 2 ? "top" : "bottom"]: (y < size.height / 2 ? y : size.height - y) + 14,
      }}
    >
      <strong className="eb-name">{name}</strong>
      {!isStart && (
        <div className="eb-tags">
          {planned && (
            <span className={`eb-tag ${mark === "next" ? "is-strong" : ""}`}>
              {t(mark === "next" ? "tree.markNext" : "tree.markUpcoming")} ·{" "}
              {t("tree.planStep", { step: planned.step.step, total: planned.total })}
            </span>
          )}
          {set === undefined && <span className="eb-tag">{t("tree.notAllocated")}</span>}
          {spec.allocationSteps?.[node.id] && (
            <span className="eb-tag">{t("tree.step", { step: spec.allocationSteps[node.id] })}</span>
          )}
          {Boolean(set) && <span className="eb-tag">{t("weaponSet.only", { set: weaponSetName(set!) })}</span>}
          {set !== undefined && previous && !previous.nodes?.includes(node.id) && (
            <span className="eb-tag is-strong">{t("passives.new")}</span>
          )}
        </div>
      )}
      {passive?.stats.map((line, index) => <p key={index}>{line}</p>)}
      {jewel && (
        <div className="eb-tree-jewel">
          <strong className={`eb-name ${jewel.jewelRarity?.toUpperCase() === "UNIQUE" ? "is-unique" : ""}`}>
            {jewel.jewelName ?? jewel.jewelBaseType}
          </strong>
          {jewel.jewelMods?.map((line, index) => <p key={index}>{line}</p>)}
        </div>
      )}
    </div>
  );
}
