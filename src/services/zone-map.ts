import {
  type Direction,
  MAP_COLUMNS,
  MAP_ROWS,
  validateZoneMap,
  type ZoneMap,
  type ZoneMapPoint,
  type ZoneVariant,
} from "@/domain/zones";

/**
 * P11: geometry of the drawn zone maps, without React. Map coordinates are grid cells (x to the right,
 * y down, north is up); screen coordinates are `CELL` units per cell.
 */

export const CELL = 10;

export type XY = [number, number];

/** How the player turned the map: quarter turns clockwise, after mirroring left and right. */
export interface Turn {
  turns: number;
  mirrored: boolean;
}

export const UPRIGHT: Turn = { turns: 0, mirrored: false };

export function mapSize({ turns }: Turn): { width: number; height: number } {
  return turns % 2 ? { width: MAP_ROWS, height: MAP_COLUMNS } : { width: MAP_COLUMNS, height: MAP_ROWS };
}

export function turnPoint([x, y]: XY, { turns, mirrored }: Turn): XY {
  let point: XY = [mirrored ? MAP_COLUMNS - x : x, y];
  let [width, height] = [MAP_COLUMNS, MAP_ROWS];
  for (let step = 0; step < ((turns % 4) + 4) % 4; step += 1) {
    point = [height - point[1], point[0]];
    [width, height] = [height, width];
  }
  return point;
}

/** The turned map in screen units. */
export function layoutMap(map: ZoneMap, turn: Turn) {
  const toScreen = (point: XY): XY => {
    const [x, y] = turnPoint(point, turn);
    return [Math.round(x * CELL * 100) / 100, Math.round(y * CELL * 100) / 100];
  };
  const { width, height } = mapSize(turn);

  return {
    width: width * CELL,
    height: height * CELL,
    area: areaPath(map.area, toScreen),
    paths: map.paths.map((path) => ({ main: !!path.main, points: path.points.map(toScreen) })),
    points: map.points.map((point) => ({ ...point, at: toScreen([point.x, point.y]) })),
  };
}

/** Lines between the centres of neighbouring cells; a thick round stroke turns them into one shape. */
export function areaPath(area: string[], toScreen: (point: XY) => XY): string {
  const isOn = (column: number, row: number) => area[row]?.[column] === "#";
  const parts: string[] = [];

  area.forEach((line, row) =>
    [...line].forEach((_, column) => {
      if (!isOn(column, row)) return;
      const [x, y] = toScreen([column + 0.5, row + 0.5]);
      parts.push(`M${x} ${y}h0`);
      for (const [right, down] of [[1, 0], [0, 1], [1, 1], [-1, 1]]) {
        if (!isOn(column + right, row + down)) continue;
        const [toX, toY] = toScreen([column + right + 0.5, row + down + 0.5]);
        parts.push(`M${x} ${y}L${toX} ${toY}`);
      }
    }),
  );
  return parts.join("");
}

export interface LabelBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

const LABEL_HEIGHT = 5;
const LETTER_WIDTH = 2.55;
/** Half the size of a point symbol. */
const SYMBOL = 3;

const overlapArea = (a: LabelBox, b: LabelBox) =>
  Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
  Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

/** Small squares along the lines, to see how much of a path a label would cover. */
function pathBoxes(paths: XY[][]): LabelBox[] {
  return paths.flatMap((points) =>
    points.slice(1).flatMap(([toX, toY], index) => {
      const [fromX, fromY] = points[index];
      const steps = Math.max(1, Math.ceil(Math.hypot(toX - fromX, toY - fromY) / 2));
      return Array.from({ length: steps + 1 }, (_, step) => ({
        x: fromX + ((toX - fromX) * step) / steps - 1,
        y: fromY + ((toY - fromY) * step) / steps - 1,
        width: 2,
        height: 2,
      }));
    }),
  );
}

/**
 * A place for every label: beside, above or below its point, where it covers the least of the
 * symbols, the paths and the labels before it, and stays inside the picture.
 */
export function placeLabels(labels: Array<{ text: string; at: XY }>, symbols: XY[], paths: XY[][], frame: LabelBox): LabelBox[] {
  const symbolBoxes = symbols.map(([x, y]) => ({ x: x - SYMBOL, y: y - SYMBOL, width: SYMBOL * 2, height: SYMBOL * 2 }));
  const lines = pathBoxes(paths);
  const placed: LabelBox[] = [];

  for (const { text, at: [x, y] } of labels) {
    const width = Math.min(frame.width, text.length * LETTER_WIDTH);
    const gap = SYMBOL + 1;
    const rows = [y - gap - LABEL_HEIGHT, y + gap, y - LABEL_HEIGHT / 2, y - gap - LABEL_HEIGHT * 2, y + gap + LABEL_HEIGHT];
    const candidates = rows.flatMap((top, row) =>
      (row === 2 ? [x + gap, x - gap - width] : [x - width / 2, x - SYMBOL, x + SYMBOL - width]).map((left) => ({
        x: Math.max(frame.x, Math.min(frame.x + frame.width - width, left)),
        y: Math.max(frame.y, Math.min(frame.y + frame.height - LABEL_HEIGHT, top)),
        width,
        height: LABEL_HEIGHT,
      })),
    );
    const cost = (box: LabelBox) =>
      placed.reduce((sum, other) => sum + overlapArea(box, other) * 6, 0) +
      symbolBoxes.reduce((sum, other) => sum + overlapArea(box, other) * 4, 0) +
      lines.reduce((sum, other) => sum + overlapArea(box, other), 0);
    // The first of equally good places wins, so the order above is the order of preference.
    placed.push(candidates.reduce((best, box) => (cost(box) < cost(best) - 0.01 ? box : best)));
  }
  return placed;
}

const COMPASS: Direction[] = ["E", "SE", "S", "SW", "W", "NW", "N", "NE"];

/** The side of the map a point is on, seen from the middle. */
export function directionOf([x, y]: XY): Direction {
  const angle = Math.atan2((y - MAP_ROWS / 2) / MAP_ROWS, (x - MAP_COLUMNS / 2) / MAP_COLUMNS);
  return COMPASS[(Math.round(angle / (Math.PI / 4)) + 8) % 8];
}

/** Where the way through the zone leads: its exit, or the boss of a dead end. */
export function goalOf(map: ZoneMap): ZoneMapPoint | undefined {
  return map.points.find((point) => point.type === "exit") ?? map.points.find((point) => point.type === "boss");
}

export function entryOf(map: ZoneMap): ZoneMapPoint | undefined {
  return map.points.find((point) => point.type === "entry");
}

/** A variant around a drawn map; undefined while entry or goal is missing. */
export function variantFromMap(id: string, map: ZoneMap): ZoneVariant | undefined {
  const entry = entryOf(map);
  const goal = goalOf(map);
  if (!entry || !goal) return undefined;
  return { id, entry: directionOf([entry.x, entry.y]), exit: directionOf([goal.x, goal.y]), shape: "unknown", map };
}

/* ── The player's own maps ── */

export type ZoneNotes = Record<string, ZoneVariant[]>;

export const MAX_NOTES_PER_ZONE = 6;

/** Stored text can be anything; only maps that can be drawn stay. */
export function normalizeZoneNotes(candidate: unknown): ZoneNotes {
  if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) return {};

  return Object.fromEntries(
    Object.entries(candidate).flatMap(([areaId, list]) => {
      if (!Array.isArray(list)) return [];
      const seen = new Set<string>();
      const variants = list.flatMap((stored) => {
        const { id, map } = (stored ?? {}) as Partial<ZoneVariant>;
        if (typeof id !== "string" || !id || seen.has(id) || validateZoneMap(map).length) return [];
        const variant = variantFromMap(id, map!);
        if (!variant) return [];
        seen.add(id);
        return [variant];
      });
      return variants.length ? [[areaId, variants.slice(0, MAX_NOTES_PER_ZONE)]] : [];
    }),
  );
}

/** The first free one of 1, 2, 3 …; the shipped variants use letters. */
export function nextNoteId(variants: ZoneVariant[]): string {
  let number = 1;
  while (variants.some((variant) => variant.id === String(number))) number += 1;
  return String(number);
}
