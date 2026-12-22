/**
 * P11: layout data of campaign zones. One file per act (`src/data/poe2/zones/actN.json`, own content,
 * GPL) or per source (`data/community/zones/*.json`, content under its own licence).
 * Nothing in here is invented: a zone without variants shows "no data yet".
 */

export const DIRECTIONS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;
export type Direction = (typeof DIRECTIONS)[number];

export const SHAPES = ["straight", "u", "l", "unknown"] as const;
export type ZoneShape = (typeof SHAPES)[number];

export const CONFIDENCE = ["high", "average", "low"] as const;
export type ZoneConfidence = (typeof CONFIDENCE)[number];

/** `license` of data without a named licence that its author allowed the app to use. */
export const BY_PERMISSION = "used with permission";

/** Whether the card has to name the source; own data, permitted data and MIT-0 need no credit. */
export const needsCredit = (license: string) => ![BY_PERMISSION, "MIT-0", "GPL-3.0-only"].includes(license);

export const ZONE_SOURCES = ["own", "community"] as const;

export interface ZoneText {
  text_de: string;
  text_en: string;
}

/** Size of the grid a zone map is drawn on. Coarse on purpose: it shows the way, not the walls. */
export const MAP_COLUMNS = 10;
export const MAP_ROWS = 7;

/** `exit` leads on in the campaign, `side` elsewhere; `boss` is the goal of a zone that is a dead end. */
export const MAP_POINTS = ["entry", "exit", "side", "boss", "waypoint", "checkpoint", "landmark"] as const;
export type ZoneMapPointType = (typeof MAP_POINTS)[number];

export interface ZoneMapPoint {
  type: ZoneMapPointType;
  /** In grid cells from the top left corner; north is up. */
  x: number;
  y: number;
  /** Name as the game shows it. */
  label?: string;
  /** One of several places where this can be. */
  maybe?: boolean;
}

export interface ZoneMap {
  /** Width and height in cells, if not the ones of the grid. */
  size?: [number, number];
  /** One text per row, `#` for a cell the zone covers and `.` for one outside. Empty with an `outline`. */
  area: string[];
  /** Closed lines instead of cells; a line inside another one is a hole. */
  outline?: Array<Array<[number, number]>>;
  points: ZoneMapPoint[];
  /** The main way and the ways to side goals. */
  paths: Array<{ main?: boolean; points: Array<[number, number]> }>;
}

export interface ZoneVariant {
  id: string;
  entry: Direction;
  /** Where to go: the exit, or the boss of a dead end. */
  exit: Direction;
  shape: ZoneShape;
  note_de?: string;
  note_en?: string;
  map?: ZoneMap;
  /** Set when zones are merged and this layout comes from another source than the rest of the zone. */
  credit?: { author: string; license: string };
  /** How many recorded runs showed this layout. */
  sightings?: number;
}

export interface ZoneRule extends ZoneText {
  type: string;
}

export interface ZonePoi {
  type: string;
  hint_de: string;
  hint_en: string;
}

export interface ZoneData {
  /** The id from `Generating level N area "<id>"` in Client.txt, e.g. `G1_2`. */
  areaId: string;
  name: string;
  act: number;
  /** Monster level of the zone, from the log. */
  level?: number;
  gameVersion: string;
  confidence: ZoneConfidence;
  variants: ZoneVariant[];
  rules: ZoneRule[];
  tells: ZoneText[];
  pois: ZonePoi[];
  source: (typeof ZONE_SOURCES)[number];
  license: string;
  /** Community data: where it comes from. */
  sourceUrl?: string;
  author?: string;
  verified: { by: string; date: string; inGame: boolean };
}

export interface ZoneFile {
  zones: ZoneData[];
}

const isString = (value: unknown): value is string => typeof value === "string";
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const MAX_MAP_LABEL = 40;
const MAX_MAP_POINTS = 24;

const MAX_MAP_SIZE = 12;
const MAX_CORNERS = 1500;

export const mapSizeOf = (map: ZoneMap): [number, number] => map.size ?? [MAP_COLUMNS, MAP_ROWS];

/** Every problem of a drawn map, empty when it can be drawn. */
export function validateZoneMap(value: unknown, where = "map"): string[] {
  if (!isObject(value)) return [`${where} is not an object`];
  const problems: string[] = [];
  const { size, area, outline, points, paths } = value;

  const hasSize = Array.isArray(size) && size.length === 2 && size.every((side) => Number.isFinite(side) && side > 0 && side <= MAX_MAP_SIZE);
  if (size !== undefined && !hasSize) problems.push(`${where}.size needs a width and a height up to ${MAX_MAP_SIZE}`);
  const [width, height] = hasSize ? (size as [number, number]) : [MAP_COLUMNS, MAP_ROWS];
  const isInMap = (x: unknown, y: unknown) =>
    Number.isFinite(x) && Number.isFinite(y) && (x as number) >= 0 && (x as number) <= width && (y as number) >= 0 && (y as number) <= height;
  const isPlace = (point: unknown) => Array.isArray(point) && point.length === 2 && isInMap(point[0], point[1]);

  if (outline !== undefined) {
    const isValid =
      Array.isArray(outline) &&
      outline.length > 0 &&
      outline.every((line) => Array.isArray(line) && line.length >= 3 && line.every(isPlace)) &&
      outline.reduce((sum, line) => sum + line.length, 0) <= MAX_CORNERS;
    if (!isValid) problems.push(`${where}.outline needs closed lines on the map`);
    if (!Array.isArray(area) || area.length > 0) problems.push(`${where}.area must be empty beside an outline`);
  } else if (!Array.isArray(area) || area.length !== MAP_ROWS || !area.every((row) => isString(row) && row.length === MAP_COLUMNS && /^[#.]+$/.test(row))) {
    problems.push(`${where}.area needs ${MAP_ROWS} rows of ${MAP_COLUMNS} cells (# or .)`);
  }

  if (!Array.isArray(points) || points.length > MAX_MAP_POINTS) problems.push(`${where}.points must be a short array`);
  else {
    points.forEach((point, index) => {
      const isValid =
        isObject(point) &&
        MAP_POINTS.includes(point.type as ZoneMapPointType) &&
        isInMap(point.x, point.y) &&
        (point.maybe === undefined || typeof point.maybe === "boolean") &&
        (point.label === undefined || (isString(point.label) && point.label.length > 0 && point.label.length <= MAX_MAP_LABEL));
      if (!isValid) problems.push(`${where}.points[${index}] needs a type and a place on the map`);
    });
    const all = (type: ZoneMapPointType) => points.filter((point) => isObject(point) && point.type === type);
    const sure = (type: ZoneMapPointType) => all(type).filter((point) => !point.maybe);
    if (all("entry").length === 0 || sure("entry").length > 1) problems.push(`${where} needs one entry`);
    // Several ways on are fine when each says where it leads.
    if (sure("exit").length > 1 && sure("exit").some((point) => !point.label)) problems.push(`${where} has more than one main exit without a name`);
    if (all("exit").length + all("boss").length === 0 && (!outline || all("landmark").length === 0)) problems.push(`${where} needs an exit or a boss`);
  }

  if (!Array.isArray(paths) || paths.length > MAX_MAP_POINTS) problems.push(`${where}.paths must be a short array`);
  else {
    paths.forEach((path, index) => {
      const isValid =
        isObject(path) &&
        Array.isArray(path.points) &&
        path.points.length >= 2 &&
        path.points.length <= 60 &&
        path.points.every(isPlace);
      if (!isValid) problems.push(`${where}.paths[${index}] needs two or more places on the map`);
    });
  }
  return problems;
}

/** Every problem of a zone file, empty when it is fine. Used by the schema test and by the loader. */
export function validateZone(value: unknown, where = "zone"): string[] {
  const problems: string[] = [];
  const fail = (message: string) => problems.push(`${where}: ${message}`);

  if (!isObject(value)) return [`${where}: not an object`];
  const zone = value;

  for (const key of ["areaId", "name", "gameVersion", "license"] as const) {
    if (!isString(zone[key]) || !zone[key]) fail(`${key} must be a non-empty string`);
  }
  if (!Number.isInteger(zone.act) || (zone.act as number) < 1) fail("act must be a positive integer");
  if (zone.level !== undefined && !Number.isInteger(zone.level)) fail("level must be an integer");
  if (!CONFIDENCE.includes(zone.confidence as ZoneConfidence)) fail("confidence must be high, average or low");
  if (!ZONE_SOURCES.includes(zone.source as (typeof ZONE_SOURCES)[number])) fail("source must be own or community");

  if (zone.source === "community") {
    if (!isString(zone.sourceUrl) || !zone.sourceUrl) fail("community data needs sourceUrl");
    if (!isString(zone.author) || !zone.author) fail("community data needs author");
    if (zone.license === "GPL-3.0-only") fail("community data must not claim the code licence");
  }
  if (zone.source === "own" && zone.license !== "GPL-3.0-only") fail("own data is GPL-3.0-only");

  const verified = zone.verified;
  if (!isObject(verified) || !isString(verified.by) || !isString(verified.date) || typeof verified.inGame !== "boolean") {
    fail("verified needs by, date and inGame");
  }

  if (!Array.isArray(zone.variants)) fail("variants must be an array");
  else {
    const ids = new Set<string>();
    zone.variants.forEach((variant, index) => {
      const label = `variants[${index}]`;
      if (!isObject(variant)) return fail(`${label} is not an object`);
      if (!isString(variant.id) || !variant.id) fail(`${label}.id missing`);
      else if (ids.has(variant.id)) fail(`${label}.id "${variant.id}" is used twice`);
      else ids.add(variant.id);
      if (!DIRECTIONS.includes(variant.entry as Direction)) fail(`${label}.entry is not a direction`);
      if (!DIRECTIONS.includes(variant.exit as Direction)) fail(`${label}.exit is not a direction`);
      // Both can be on the same side of a drawn map, which shows where they are.
      if (variant.entry === variant.exit && variant.map === undefined) fail(`${label} has the same entry and exit`);
      if (!SHAPES.includes(variant.shape as ZoneShape)) fail(`${label}.shape is not valid`);
      if (variant.map !== undefined) validateZoneMap(variant.map, `${label}.map`).forEach(fail);
      if (variant.sightings !== undefined && (!Number.isInteger(variant.sightings) || (variant.sightings as number) < 1)) {
        fail(`${label}.sightings must be a positive integer`);
      }
    });
  }

  const texts = (key: "rules" | "tells", fields: string[]) => {
    const list = zone[key];
    if (!Array.isArray(list)) return fail(`${key} must be an array`);
    list.forEach((entry, index) => {
      if (!isObject(entry) || fields.some((field) => !isString(entry[field]) || !entry[field])) {
        fail(`${key}[${index}] needs ${fields.join(" and ")}`);
      }
    });
  };
  texts("rules", ["type", "text_de", "text_en"]);
  texts("tells", ["text_de", "text_en"]);

  if (!Array.isArray(zone.pois)) fail("pois must be an array");
  else {
    zone.pois.forEach((poi, index) => {
      if (!isObject(poi) || !isString(poi.type) || !isString(poi.hint_de) || !isString(poi.hint_en) || !poi.type) {
        fail(`pois[${index}] needs type, hint_de and hint_en`);
      }
    });
  }

  return problems;
}

/** True when the zone has anything to say about its layout. */
export function hasLayoutData(zone: ZoneData | undefined) {
  return !!zone && (zone.variants.length > 0 || zone.rules.length > 0 || zone.tells.length > 0 || zone.pois.length > 0);
}

/** Problems of a whole file, including an areaId used twice inside it. */
export function validateZoneFile(value: unknown, where = "file"): string[] {
  if (!isObject(value) || !Array.isArray(value.zones)) return [`${where}: needs a "zones" array`];
  const problems: string[] = [];
  const seen = new Set<string>();
  value.zones.forEach((zone, index) => {
    problems.push(...validateZone(zone, `${where} zones[${index}]`));
    const id = isObject(zone) ? zone.areaId : undefined;
    if (isString(id)) {
      if (seen.has(id)) problems.push(`${where}: areaId "${id}" is used twice`);
      seen.add(id);
    }
  });
  return problems;
}
